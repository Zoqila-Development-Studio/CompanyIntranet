const { z } = require("zod");

// Values are always stored independently of their current display labels. Import
// adapters must normalize PHP's string/integer key semantics before using this
// explicit ordered format; a JSON object's keys cannot express that distinction.
const definitionSchema = z.object({
  key: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/),
  label: z.string().trim().min(1).max(80),
  required: z.boolean(),
  hidden: z.boolean().optional(),
  type: z.enum(["text", "textarea", "select", "datalist"]).optional(),
  options: z.array(z.object({
    value: z.string().max(2000),
    label: z.string().min(1).max(2000),
  }).strict()).max(200).optional(),
  default: z.string().max(2000).optional(),
  help: z.string().max(1000).optional(),
}).strict().superRefine((field, ctx) => {
  const issue = (path, message) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });
  const choices = field.options || [];
  if (new Set(choices.map((option) => option.value)).size !== choices.length)
    issue("options", "Choice values must be unique");
  if (field.type === "select" && !choices.length)
    issue("options", "A select field needs at least one choice");
  if (choices.length && !["select", "datalist"].includes(field.type))
    issue("options", "Only select and suggestion fields accept choices");
  if (field.type === "select" && field.default !== undefined &&
      !choices.some((option) => option.value === field.default))
    issue("default", "The default must be a configured choice value");
});
const definitionsSchema = z.array(definitionSchema).max(20).superRefine((fields, ctx) => {
  if (new Set(fields.map((field) => field.key.toLowerCase())).size !== fields.length)
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Custom field keys must be unique" });
  const reserved = new Set(["type", "periods", "private", "allow_registration", "registrant_limit", "registrant_limit_enabled", "registration_opens", "registration_opens_enabled", "registration_closes", "registration_closes_enabled", "registrant"]);
  if (fields.some((field) => reserved.has(field.key.toLowerCase())))
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "A custom field key conflicts with a standard calendar property" });
  if (Buffer.byteLength(JSON.stringify(fields), "utf8") > 100000)
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Custom field definitions exceed 100000 bytes" });
});
function display(field, value, { report = false } = {}) {
  if (value === undefined || value === null) return "";
  const raw = String(value);
  if (field?.type !== "select" || (report && raw === "")) return raw;
  return field.options?.find((option) => option.value === raw)?.label ?? raw;
}
function searchable(field, value) {
  if (field?.type !== "select") return String(value ?? "");
  // Empty placeholders and retired values do not match configured label search.
  if (!value) return "";
  return field.options?.find((option) => option.value === value)?.label ?? "";
}
function present(definitions, values, options) {
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [
    key, display(definitions.find((field) => field.key === key), value, options),
  ]));
}
function searchValues(definitions, values) {
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [
    key, searchable(definitions.find((field) => field.key === key), value),
  ]));
}
function defaults(definitions, values) {
  const result = { ...values };
  for (const field of definitions)
    if (!Object.hasOwn(result, field.key) && field.default !== undefined)
      result[field.key] = field.default;
  return result;
}
function validate(definitions, values, historical = {}) {
  for (const field of definitions) {
    const value = Object.hasOwn(values, field.key) ? values[field.key] : "";
    if (typeof value !== "string") return `Use a text value for ${field.label}`;
    if (field.required && !value.trim()) return `${field.label} is required`;
    if (field.type === "select" && value !== "" &&
        !field.options.some((option) => option.value === value) &&
        (!Object.hasOwn(historical, field.key) || historical[field.key] !== value))
      return `Choose a configured value for ${field.label}`;
  }
  return null;
}
function sourceOptions(options) {
  if (!Array.isArray(options) || options.length > 200)
    throw Error("Source choices must be an ordered list of key/label pairs");
  const normalized = options.map((option) => {
    if (!option || Object.keys(option).some((key) => !["key", "label"].includes(key)) ||
        !["string", "number"].includes(typeof option.key) || typeof option.label !== "string")
      throw Error("Each source choice needs an explicit key and label");
    if (String(option.key).length > 2000 || option.label.length > 2000)
      throw Error("Source choice keys and labels must not exceed 2000 characters");
    let key = option.key;
    if (typeof key === "number" && !Number.isSafeInteger(key))
      throw Error("Numeric source keys must be safe integers; encode larger keys as strings");
    if (typeof key === "string" && /^(0|-?[1-9]\d*)$/.test(key)) {
      const integer = BigInt(key);
      if (integer >= -9223372036854775808n && integer <= 9223372036854775807n)
        key = integer;
    }
    return { key, label: option.label };
  });
  const associative = normalized.every((option) => typeof option.key === "string");
  const values = normalized.map((option) => ({
    value: associative ? option.key : option.label,
    label: option.label,
  }));
  return { associative, options: values };
}
function importedDefinitions(input) {
  if (!Array.isArray(input)) throw Error("Custom entry definitions must be an array");
  const normalized = input.map((field) => {
    if (!field || typeof field !== "object" || Array.isArray(field))
      throw Error("Invalid custom entry definition");
    const { source_options, ...definition } = field;
    if (source_options === undefined) return definition;
    if (definition.options !== undefined)
      throw Error("Use either normalized options or source_options, not both");
    const mapped = sourceOptions(source_options);
    return { ...definition, type: definition.type || "select", options: mapped.options };
  });
  return definitionsSchema.parse(normalized);
}
module.exports = { definitionSchema, definitionsSchema, display, searchable, present, searchValues, defaults, validate, sourceOptions, importedDefinitions };
