import { useId } from "react";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import type { BookingEntryField } from "@/lib/booking-api";

const control =
  "mt-1 min-h-10 w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
export function entryFieldDefaults(definitions: BookingEntryField[] = []) {
  return Object.fromEntries(
    definitions
      .filter((field) => field.default !== undefined)
      .map((field) => [field.key, field.default!]),
  );
}
export function EntryFieldsDisplay({
  definitions = [],
  values = {},
  labels = {},
}: {
  definitions?: BookingEntryField[];
  values?: Record<string, string>;
  labels?: Record<string, string>;
}) {
  return (
    <dl className="space-y-2 text-sm">
      {Object.entries(values)
        .filter(([key]) => !key.startsWith("__"))
        .map(([key, value]) => {
          const field = definitions.find((item) => item.key === key);
          const display =
            (Object.prototype.hasOwnProperty.call(labels, key)
              ? labels[key]
              : undefined) ??
            (field?.type === "select"
              ? field.options?.find((option) => option.value === value)?.label
              : undefined) ??
            value;
          return (
            <div key={key} className="min-w-0">
              <dt className="font-medium">{field?.label || key}</dt>
              <dd className="whitespace-pre-wrap break-words text-muted-foreground">
                {display || "—"}
              </dd>
            </div>
          );
        })}
    </dl>
  );
}
export default function BookingEntryFields({
  definitions = [],
  values,
  onChange,
  disabled = false,
  labels = {},
}: {
  definitions?: BookingEntryField[];
  values: Record<string, string>;
  onChange: (values: Record<string, string>) => void;
  disabled?: boolean;
  labels?: Record<string, string>;
}) {
  const prefix = useId();
  if (disabled)
    return (
      <EntryFieldsDisplay
        definitions={definitions}
        values={values}
        labels={labels}
      />
    );
  return (
    <div className="min-w-0 space-y-3">
      {definitions.map((field) => {
        const value = Object.prototype.hasOwnProperty.call(values, field.key)
          ? values[field.key]
          : "";
        const options = field.options || [];
        const historical =
          value !== "" &&
          field.type === "select" &&
          !options.some((option) => option.value === value);
        const id = `${prefix}-${field.key}`;
        const change = (next: string) =>
          onChange({ ...values, [field.key]: next });
        return (
          <div key={field.key} className="min-w-0 text-sm">
            <label htmlFor={id} className="font-medium">
              {field.label}
              {field.required ? " *" : ""}
            </label>
            {field.type === "select" ? (
              <select
                id={id}
                className={control}
                required={field.required}
                value={value}
                onChange={(event) => change(event.target.value)}
                aria-describedby={
                  field.help || historical ? id + "-help" : undefined
                }
              >
                {!options.some((option) => option.value === "") && (
                  <option value="">Choose an option</option>
                )}
                {historical && (
                  <option value={value}>{value} (historical value)</option>
                )}
                {options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            ) : field.type === "textarea" ? (
              <Textarea
                id={id}
                className={control}
                required={field.required}
                maxLength={2000}
                value={value}
                onChange={(event) => change(event.target.value)}
                aria-describedby={field.help ? id + "-help" : undefined}
              />
            ) : (
              <>
                <Input
                  id={id}
                  className={control}
                  required={field.required}
                  maxLength={2000}
                  value={value}
                  list={field.type === "datalist" ? id + "-options" : undefined}
                  onChange={(event) => change(event.target.value)}
                  aria-describedby={field.help ? id + "-help" : undefined}
                />
                {field.type === "datalist" && (
                  <datalist id={id + "-options"}>
                    {options.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </datalist>
                )}
              </>
            )}
            {(field.help || historical) && (
              <p
                id={id + "-help"}
                className="mt-1 text-xs text-muted-foreground"
              >
                {field.help}
                {historical &&
                  " This saved value is no longer offered. It will be retained unless you choose another value."}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
