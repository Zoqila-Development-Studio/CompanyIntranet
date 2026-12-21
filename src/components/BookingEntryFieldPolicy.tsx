import { useId } from "react";
import type { BookingEntryField } from "@/lib/booking-api";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";

const types = ["text", "textarea", "select", "datalist"] as const;
const fieldKeys = new Set([
  "key",
  "label",
  "required",
  "hidden",
  "type",
  "options",
  "default",
  "help",
]);
function editableFields(value: unknown): value is BookingEntryField[] {
  return (
    Array.isArray(value) &&
    value.length <= 20 &&
    value.every(
      (field) =>
        field &&
        typeof field === "object" &&
        !Array.isArray(field) &&
        Object.keys(field).every((key) => fieldKeys.has(key)) &&
        typeof field.key === "string" &&
        typeof field.label === "string" &&
        typeof field.required === "boolean" &&
        (field.hidden === undefined || typeof field.hidden === "boolean") &&
        (field.type === undefined || types.includes(field.type)) &&
        (field.default === undefined || typeof field.default === "string") &&
        (field.help === undefined || typeof field.help === "string") &&
        (field.options === undefined ||
          (Array.isArray(field.options) &&
            field.options.length <= 200 &&
            field.options.every(
              (option: unknown) =>
                option &&
                typeof option === "object" &&
                !Array.isArray(option) &&
                Object.keys(option).every(
                  (key) => key === "value" || key === "label",
                ) &&
                typeof (option as { value?: unknown }).value === "string" &&
                typeof (option as { label?: unknown }).label === "string",
            ))),
    )
  );
}
function identity(prefix: string) {
  const bytes = new Uint32Array(3);
  crypto.getRandomValues(bytes);
  return (
    prefix +
    Array.from(bytes, (value) => value.toString(16).padStart(8, "0")).join("")
  );
}

export default function BookingEntryFieldPolicy({
  value,
  inherited,
  canInherit,
  draftValid,
  onChange,
}: {
  value: unknown;
  inherited: boolean;
  canInherit: boolean;
  draftValid: boolean;
  onChange: (value: BookingEntryField[] | undefined) => void;
}) {
  const id = useId();
  const valid = editableFields(value);
  const fields = valid ? value : [];
  const update = (index: number, field: BookingEntryField) =>
    onChange(fields.map((current, i) => (i === index ? field : current)));
  const move = <T,>(items: T[], index: number, direction: number) => {
    const copy = [...items];
    [copy[index], copy[index + direction]] = [
      copy[index + direction],
      copy[index],
    ];
    return copy;
  };
  return (
    <details className="min-w-0 rounded border p-3">
      <summary className="cursor-pointer text-sm font-medium">
        Custom booking fields
      </summary>
      <p className="my-3 text-xs text-muted-foreground">
        Field keys and choice values are stable identifiers. Rename labels to
        change what people see. Retiring a field or choice removes it from
        future forms; historical booking values remain stored and readable.
        Changes take effect when you save these settings.
      </p>
      {!draftValid && (
        <p role="alert" className="mb-3 text-sm text-destructive">
          Fix the advanced policy JSON before editing custom fields. Your drafts
          have been kept.
        </p>
      )}
      {!valid && (
        <p role="alert" className="mb-3 text-sm text-destructive">
          Custom fields contain unsupported or malformed metadata. Review
          customFields in the advanced policy JSON; this editor will not replace
          it.
        </p>
      )}
      <fieldset
        disabled={!draftValid || !valid}
        className="min-w-0 space-y-4 disabled:opacity-60"
      >
        <legend className="sr-only">Custom booking field definitions</legend>
        {canInherit && (
          <div className="flex flex-wrap items-center gap-2">
            <p role="status" className="text-sm">
              {inherited
                ? "Using area field definitions. Editing creates a room override."
                : "Using room field definitions."}
            </p>
            {!inherited && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onChange(undefined)}
              >
                Use area field definitions
              </Button>
            )}
          </div>
        )}
        {fields.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No custom booking fields configured.
          </p>
        )}
        {fields.map((field, index) => {
          const fieldId = `${id}-${index}`;
          const choices = field.options || [];
          const choiceType =
            field.type === "select" || field.type === "datalist";
          const patch = (changes: Partial<BookingEntryField>) =>
            update(index, { ...field, ...changes });
          return (
            <fieldset
              key={field.key + index}
              className="min-w-0 space-y-3 rounded border p-3"
            >
              <legend className="max-w-full break-words px-1 text-sm font-medium">
                Field {index + 1}: {field.label || "Untitled field"}
              </legend>
              <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                <label
                  className="min-w-0 space-y-1 text-sm"
                  htmlFor={fieldId + "-key"}
                >
                  Stable field key
                  <Input
                    id={fieldId + "-key"}
                    readOnly
                    value={field.key}
                    className="font-mono text-xs"
                  />
                </label>
                <label
                  className="min-w-0 space-y-1 text-sm"
                  htmlFor={fieldId + "-label"}
                >
                  Field label
                  <Input
                    id={fieldId + "-label"}
                    maxLength={80}
                    value={field.label}
                    onChange={(event) => patch({ label: event.target.value })}
                  />
                </label>
                <label
                  className="min-w-0 space-y-1 text-sm"
                  htmlFor={fieldId + "-type"}
                >
                  Input type
                  <select
                    id={fieldId + "-type"}
                    aria-label="Input type"
                    className="h-10 w-full rounded-md border bg-card px-3 text-sm"
                    value={field.type || "text"}
                    onChange={(event) => {
                      const type = event.target
                        .value as BookingEntryField["type"];
                      const next = { ...field, type };
                      if (type === "select" || type === "datalist") {
                        next.options = choices.length
                          ? choices
                          : [
                              {
                                value: identity("option_"),
                                label: "New choice",
                              },
                            ];
                        if (
                          type === "select" &&
                          next.default !== undefined &&
                          !next.options.some(
                            (option) => option.value === next.default,
                          )
                        )
                          delete next.default;
                      } else delete next.options;
                      update(index, next);
                    }}
                  >
                    <option value="text">Single-line text</option>
                    <option value="textarea">Multiple-line text</option>
                    <option value="select">Choice list</option>
                    <option value="datalist">Text with suggestions</option>
                  </select>
                </label>
                <div className="flex flex-wrap items-center gap-4 text-sm">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={field.required}
                      onChange={(event) =>
                        patch({ required: event.target.checked })
                      }
                    />
                    Required
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={!!field.hidden}
                      onChange={(event) =>
                        patch({ hidden: event.target.checked })
                      }
                    />
                    Hidden
                  </label>
                </div>
              </div>
              {choiceType && (
                <fieldset className="min-w-0 space-y-3 rounded border p-3">
                  <legend className="px-1 text-sm">
                    Ordered choices ({choices.length}/200)
                  </legend>
                  {choices.map((option, optionIndex) => (
                    <div
                      key={option.value + optionIndex}
                      className="min-w-0 space-y-2 border-b pb-3 last:border-0"
                    >
                      <div className="grid min-w-0 gap-2 sm:grid-cols-2">
                        <label
                          className="min-w-0 space-y-1 text-xs"
                          htmlFor={`${fieldId}-value-${optionIndex}`}
                        >
                          Stored choice value
                          <Input
                            id={`${fieldId}-value-${optionIndex}`}
                            readOnly
                            value={option.value}
                            className="font-mono text-xs"
                          />
                        </label>
                        <label
                          className="min-w-0 space-y-1 text-xs"
                          htmlFor={`${fieldId}-choice-${optionIndex}`}
                        >
                          Choice label
                          <Input
                            id={`${fieldId}-choice-${optionIndex}`}
                            maxLength={2000}
                            value={option.label}
                            onChange={(event) =>
                              patch({
                                options: choices.map((current, i) =>
                                  i === optionIndex
                                    ? { ...current, label: event.target.value }
                                    : current,
                                ),
                              })
                            }
                          />
                        </label>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={optionIndex === 0}
                          aria-label={`Move choice ${optionIndex + 1} up in field ${index + 1}`}
                          onClick={() =>
                            patch({ options: move(choices, optionIndex, -1) })
                          }
                        >
                          Move up
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={optionIndex === choices.length - 1}
                          aria-label={`Move choice ${optionIndex + 1} down in field ${index + 1}`}
                          onClick={() =>
                            patch({ options: move(choices, optionIndex, 1) })
                          }
                        >
                          Move down
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={
                            field.type === "select" && choices.length === 1
                          }
                          aria-label={`Retire choice ${optionIndex + 1} in field ${index + 1}`}
                          onClick={() => {
                            const next = {
                              ...field,
                              options: choices.filter(
                                (_, i) => i !== optionIndex,
                              ),
                            };
                            if (next.default === option.value)
                              delete next.default;
                            update(index, next);
                          }}
                        >
                          Retire choice
                        </Button>
                      </div>
                    </div>
                  ))}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={choices.length >= 200}
                    onClick={() =>
                      patch({
                        options: [
                          ...choices,
                          { value: identity("option_"), label: "New choice" },
                        ],
                      })
                    }
                  >
                    Add choice
                  </Button>
                </fieldset>
              )}
              <label
                className="block min-w-0 space-y-1 text-sm"
                htmlFor={fieldId + "-default"}
              >
                Default value
                {field.type === "select" ? (
                  <select
                    id={fieldId + "-default"}
                    aria-label="Default value"
                    className="h-10 w-full rounded-md border bg-card px-3 text-sm"
                    value={
                      field.default === undefined
                        ? "none"
                        : String(
                            choices.findIndex(
                              (option) => option.value === field.default,
                            ),
                          )
                    }
                    onChange={(event) => {
                      const next = { ...field };
                      if (event.target.value === "none") delete next.default;
                      else
                        next.default =
                          choices[Number(event.target.value)].value;
                      update(index, next);
                    }}
                  >
                    <option value="none">No default</option>
                    {field.default !== undefined &&
                      !choices.some(
                        (option) => option.value === field.default,
                      ) && (
                        <option value="-1" disabled>
                          Retired default: {field.default || "(empty)"}
                        </option>
                      )}
                    {choices.map((option, i) => (
                      <option key={option.value} value={String(i)}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Input
                    id={fieldId + "-default"}
                    maxLength={2000}
                    value={field.default ?? ""}
                    onChange={(event) => patch({ default: event.target.value })}
                  />
                )}
              </label>
              {field.default !== undefined && field.type !== "select" && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const next = { ...field };
                    delete next.default;
                    update(index, next);
                  }}
                >
                  Clear default
                </Button>
              )}
              <label
                className="block min-w-0 space-y-1 text-sm"
                htmlFor={fieldId + "-help"}
              >
                Help text
                <Textarea
                  id={fieldId + "-help"}
                  aria-label="Help text"
                  rows={2}
                  maxLength={1000}
                  value={field.help || ""}
                  onChange={(event) => patch({ help: event.target.value })}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={index === 0}
                  aria-label={`Move field ${index + 1} up`}
                  onClick={() => onChange(move(fields, index, -1))}
                >
                  Move field up
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={index === fields.length - 1}
                  aria-label={`Move field ${index + 1} down`}
                  onClick={() => onChange(move(fields, index, 1))}
                >
                  Move field down
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label={`Retire field ${index + 1}`}
                  onClick={() => onChange(fields.filter((_, i) => i !== index))}
                >
                  Retire field
                </Button>
              </div>
            </fieldset>
          );
        })}
        <Button
          type="button"
          variant="outline"
          disabled={fields.length >= 20}
          onClick={() =>
            onChange([
              ...fields,
              {
                key: identity("field_"),
                label: "New field",
                required: false,
                type: "text",
              },
            ])
          }
        >
          Add booking field
        </Button>
        <p className="text-xs text-muted-foreground">
          {fields.length}/20 fields. Choice lists need at least one choice.
          Hidden or retired fields keep existing stored values. Switching to a
          text input retires its configured choices.
        </p>
      </fieldset>
    </details>
  );
}
