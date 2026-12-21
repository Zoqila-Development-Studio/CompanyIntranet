const { z } = require("zod");
const { DateTime } = require("luxon");
class RoomFieldError extends Error {
  constructor(status, message, issues) {
    super(message);
    this.status = status;
    this.issues = issues;
  }
}
const forbidden = new Set(["__proto__", "prototype", "constructor"]);
const scalar = z.union([
  z.string(),
  z.number().finite(),
  z.boolean(),
  z.null(),
]);
const definition = z
  .object({
    key: z
      .string()
      .regex(/^[A-Za-z][A-Za-z0-9_]{0,63}$/)
      .refine((key) => !forbidden.has(key)),
    label: z.string().trim().min(1).max(120),
    type: z.enum([
      "text",
      "textarea",
      "boolean",
      "integer",
      "decimal",
      "date",
      "time",
      "datetime",
    ]),
    nullable: z.boolean().default(true),
    active: z.boolean().default(true),
    maxLength: z.number().int().min(1).max(65535).optional(),
    min: z
      .string()
      .regex(/^[+-]?\d{1,65}$/)
      .optional(),
    max: z
      .string()
      .regex(/^[+-]?\d{1,65}$/)
      .optional(),
    precision: z.number().int().min(1).max(65).optional(),
    scale: z.number().int().min(0).max(38).optional(),
    default: scalar.optional(),
    source_column: z
      .string()
      .min(1)
      .max(64)
      .regex(/^[^\x00-\x1f\x7f]+$/)
      .optional(),
  })
  .strict()
  .superRefine((field, context) => {
    const issue = (message) =>
      context.addIssue({ code: z.ZodIssueCode.custom, message });
    if (
      field.maxLength !== undefined &&
      !["text", "textarea"].includes(field.type)
    )
      issue("Maximum length applies to text fields");
    if (
      (field.min !== undefined || field.max !== undefined) &&
      field.type !== "integer"
    )
      issue("Integer bounds apply to whole-number fields");
    if (
      (field.precision !== undefined || field.scale !== undefined) &&
      field.type !== "decimal"
    )
      issue("Precision and scale apply to decimal fields");
    if (
      field.type === "decimal" &&
      (field.scale ?? 2) > (field.precision ?? 20)
    )
      issue("Scale cannot exceed precision");
    if (
      /^[+-]?\d{1,65}$/.test(field.min || "") &&
      /^[+-]?\d{1,65}$/.test(field.max || "") &&
      BigInt(field.min) > BigInt(field.max)
    )
      issue("Minimum cannot exceed maximum");
  });
const own = (object, key) => Object.hasOwn(object, key);
const object = (value) =>
  value && typeof value === "object" && !Array.isArray(value);
function fail(field, message) {
  throw new RoomFieldError(400, `${field.label}: ${message}`);
}
function integer(value, field) {
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value))
      fail(field, "supply an exact whole-number string for large integers");
    value = String(value);
  }
  if (typeof value !== "string" || !/^[+-]?\d{1,65}$/.test(value))
    fail(field, "enter a whole number of at most 65 digits");
  const number = BigInt(value);
  if (field.min !== undefined && number < BigInt(field.min))
    fail(field, `minimum is ${field.min}`);
  if (field.max !== undefined && number > BigInt(field.max))
    fail(field, `maximum is ${field.max}`);
  return String(number);
}
function decimal(value, field) {
  // Decimal values never pass through binary floating point. JSON numbers are
  // accepted only when they are safe integers; the form/importer uses strings.
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value))
      fail(field, "supply an exact decimal string");
    value = String(value);
  }
  if (typeof value !== "string" || value.length > 150)
    fail(field, "enter a decimal value");
  value = value.replace(/^([+-]?)\./, (_, sign) => sign + "0.");
  const match = /^([+-]?)(\d+)(?:\.(\d*))?(?:[eE]([+-]?\d{1,2}))?$/.exec(value);
  if (!match) fail(field, "enter a decimal value");
  let digits = match[2] + (match[3] || "");
  const scale = field.scale ?? 2,
    precision = field.precision ?? 20;
  const shift = scale + Number(match[4] || 0) - (match[3] || "").length;
  if (shift >= 0) digits += "0".repeat(shift);
  else {
    const remove = -shift;
    if (remove > digits.length) {
      if (/[1-9]/.test(digits))
        fail(field, `more than ${scale} decimal places`);
      digits = "0";
    } else {
      if (/[1-9]/.test(digits.slice(-remove)))
        fail(field, `more than ${scale} decimal places`);
      digits = digits.slice(0, -remove) || "0";
    }
  }
  digits = digits.replace(/^0+(?=\d)/, "");
  if (digits.length > precision)
    fail(field, `exceeds ${precision}-digit precision`);
  const padded = digits.padStart(scale + 1, "0");
  return (
    (match[1] === "-" && /[1-9]/.test(digits) ? "-" : "") +
    (scale ? padded.slice(0, -scale) + "." + padded.slice(-scale) : padded)
  );
}
const validDate = (value) =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  DateTime.fromISO(value, { zone: "UTC" }).toISODate() === value;
function time(value, field, clock = false) {
  const match =
    typeof value === "string" &&
    /^(-?)(\d{1,3}):([0-5]\d)(?::([0-5]\d)(\.\d{1,6})?)?$/.exec(value);
  if (!match || Number(match[2]) > (clock ? 23 : 838) || (clock && match[1]))
    fail(
      field,
      clock ? "enter a valid clock time" : "enter a time up to 838:59:59",
    );
  return (
    match[1] +
    match[2].padStart(2, "0") +
    ":" +
    match[3] +
    ":" +
    (match[4] || "00") +
    (match[5] || "")
  );
}
function valueFor(field, value) {
  if (value === null) {
    if (!field.nullable) fail(field, "cannot be empty");
    return null;
  }
  switch (field.type) {
    case "boolean":
      if (typeof value !== "boolean")
        fail(field, "choose Yes, No or an allowed empty value");
      return value;
    case "integer":
      return integer(value, field);
    case "decimal":
      return decimal(value, field);
    case "text":
    case "textarea":
      if (typeof value !== "string") fail(field, "enter text");
      if (
        Array.from(value).length >
        (field.maxLength ?? (field.type === "textarea" ? 2000 : 255))
      )
        fail(field, "text exceeds the configured length");
      if (Buffer.byteLength(value, "utf8") > 262140)
        fail(field, "text exceeds the storage limit");
      return value;
    case "date":
      if (!validDate(value)) fail(field, "enter a valid date");
      return value;
    case "time":
      return time(value, field);
    case "datetime": {
      const parts =
        typeof value === "string" &&
        /^(\d{4}-\d{2}-\d{2})[ T](.+)$/.exec(value);
      if (!parts || !validDate(parts[1]))
        fail(field, "enter a valid date and time");
      return parts[1] + "T" + time(parts[2], field, true);
    }
  }
}
function defaultFor(field) {
  if (own(field, "default")) return valueFor(field, field.default);
  if (field.nullable) return null;
  return valueFor(
    field,
    field.type === "boolean"
      ? false
      : ["integer", "decimal"].includes(field.type)
        ? "0"
        : "",
  );
}
function definitions(raw) {
  const parsed = z.array(definition).max(50).safeParse(raw);
  if (!parsed.success)
    throw new RoomFieldError(
      400,
      "Invalid room field definitions",
      parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    );
  const seen = new Set(),
    sources = new Set();
  for (const field of parsed.data) {
    if (seen.has(field.key.toLowerCase()))
      throw new RoomFieldError(
        400,
        "Room field keys must be unique, ignoring case",
      );
    seen.add(field.key.toLowerCase());
    const source = (field.source_column || field.key).toLowerCase();
    if (sources.has(source))
      throw new RoomFieldError(
        400,
        "Each MRBS source column must map to one room field only",
      );
    sources.add(source);
    if (own(field, "default")) field.default = valueFor(field, field.default);
  }
  return parsed.data;
}
function values(
  fields,
  supplied = {},
  previous = {},
  { allowRetired = false } = {},
) {
  if (!object(supplied) || !object(previous))
    throw new RoomFieldError(400, "Room fields must be a flat object");
  const known = new Map(fields.map((field) => [field.key, field]));
  for (const key of Object.keys(supplied)) {
    if (forbidden.has(key) || !known.has(key))
      throw new RoomFieldError(400, "Unknown or reserved room field: " + key);
    if (
      !known.get(key).active &&
      !allowRetired &&
      supplied[key] !== previous[key]
    )
      throw new RoomFieldError(400, "Retired room fields are read-only");
  }
  const result = Object.fromEntries(Object.entries(previous));
  for (const field of fields) {
    if (!field.active && !own(supplied, field.key) && !own(previous, field.key))
      continue;
    result[field.key] = own(supplied, field.key)
      ? valueFor(field, supplied[field.key])
      : own(previous, field.key)
        ? valueFor(field, previous[field.key])
        : defaultFor(field);
  }
  if (Buffer.byteLength(JSON.stringify(result), "utf8") > 4 * 1024 * 1024)
    throw new RoomFieldError(400, "Room metadata exceeds 4 MB");
  return result;
}
async function configuration(conn, lock = false) {
  const rows = await conn.query(
    "SELECT revision,definitions FROM booking_room_fields WHERE id=1" +
      (lock ? " FOR UPDATE" : ""),
  );
  if (!rows.length)
    throw new RoomFieldError(
      503,
      "Room field configuration is not initialised",
    );
  return {
    revision: rows[0].revision,
    definitions: definitions(
      typeof rows[0].definitions === "string"
        ? JSON.parse(rows[0].definitions)
        : rows[0].definitions,
    ),
  };
}
function view(room, config, manage) {
  const fields = config.definitions.filter((field) => field.active || manage),
    stored = values(config.definitions, {}, room.custom_fields || {}, {
      allowRetired: true,
    });
  return {
    ...room,
    room_fields_revision: config.revision,
    room_field_definitions: fields,
    custom_fields: Object.fromEntries(
      fields
        .filter((field) => own(stored, field.key))
        .map((field) => [field.key, stored[field.key]]),
    ),
  };
}
function update(config, supplied, previous, revision) {
  if (supplied !== undefined && revision !== config.revision)
    throw new RoomFieldError(
      409,
      "Room fields changed; reload their definitions before saving",
    );
  return values(config.definitions, supplied ?? {}, previous);
}
module.exports = {
  RoomFieldError,
  definitions,
  values,
  configuration,
  view,
  update,
};
