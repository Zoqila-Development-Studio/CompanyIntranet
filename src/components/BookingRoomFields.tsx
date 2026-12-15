import { useState } from "react";
import {
  bookingRequest as api,
  type RoomFieldDefinition,
  type RoomFieldValue,
  type RoomFieldConfiguration,
} from "@/lib/booking-api";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "./ui/dialog";

const select = "h-10 w-full rounded-md border bg-card px-3 text-sm";
export function RoomFieldControl({
  field,
  value,
  onChange,
  disabled = false,
  label = field.label,
}: {
  field: RoomFieldDefinition;
  value: RoomFieldValue | undefined;
  onChange: (value: RoomFieldValue) => void;
  disabled?: boolean;
  label?: string;
}) {
  const empty = value === null || value === undefined;
  return (
    <div className="min-w-0 space-y-2">
      <label className="block text-sm font-medium">
        {label}
        {!field.active && " (retired)"}
        {field.type === "boolean" ? (
          <select
            aria-label={label}
            className={select}
            disabled={disabled}
            value={empty ? "empty" : String(value)}
            onChange={(e) =>
              onChange(
                e.target.value === "empty" ? null : e.target.value === "true",
              )
            }
          >
            {field.nullable && <option value="empty">No value</option>}
            <option value="true">Yes</option>
            <option value="false">No</option>
          </select>
        ) : field.type === "textarea" ? (
          <Textarea
            aria-label={label}
            rows={3}
            disabled={disabled || empty}
            value={String(value ?? "")}
            onChange={(e) => onChange(e.target.value)}
          />
        ) : (
          <Input
            aria-label={label}
            type={field.type === "date" ? "date" : "text"}
            inputMode={
              ["integer", "decimal"].includes(field.type)
                ? "decimal"
                : undefined
            }
            disabled={disabled || empty}
            value={String(value ?? "")}
            placeholder={
              field.type === "datetime"
                ? "YYYY-MM-DD HH:mm:ss"
                : field.type === "time"
                  ? "HH:mm:ss"
                  : undefined
            }
            onChange={(e) => onChange(e.target.value)}
          />
        )}
      </label>
      {field.nullable && field.type !== "boolean" && (
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input
            type="checkbox"
            disabled={disabled}
            checked={empty}
            onChange={(e) => onChange(e.target.checked ? null : "")}
          />
          No value for {label}
        </label>
      )}
      {field.type === "integer" && (
        <p className="text-xs text-muted-foreground">
          Whole number{field.min !== undefined ? ` · Minimum ${field.min}` : ""}
          {field.max !== undefined ? ` · Maximum ${field.max}` : ""}
        </p>
      )}
      {field.type === "decimal" && (
        <p className="text-xs text-muted-foreground">
          Up to {field.precision ?? 20} digits, {field.scale ?? 2} decimal
          places
        </p>
      )}
    </div>
  );
}

export function RoomFieldsForm({
  definitions,
  values,
  onChange,
}: {
  definitions: RoomFieldDefinition[];
  values: Record<string, RoomFieldValue>;
  onChange: (values: Record<string, RoomFieldValue>) => void;
}) {
  return definitions.length ? (
    <fieldset className="space-y-3 rounded-lg border p-3">
      <legend className="px-1 text-sm font-semibold">
        Additional room information
      </legend>
      <div className="grid gap-4 sm:grid-cols-2">
        {definitions.map((field) => (
          <RoomFieldControl
            key={field.key}
            field={field}
            value={
              Object.prototype.hasOwnProperty.call(values, field.key)
                ? values[field.key]
                : field.default !== undefined
                  ? field.default
                  : field.nullable
                    ? null
                    : field.type === "boolean"
                      ? false
                      : ["integer", "decimal"].includes(field.type)
                        ? "0"
                        : ""
            }
            disabled={!field.active}
            onChange={(value) => onChange({ ...values, [field.key]: value })}
          />
        ))}
      </div>
    </fieldset>
  ) : null;
}

export function RoomFieldsDisplay({
  definitions = [],
  values = {},
}: {
  definitions?: RoomFieldDefinition[];
  values?: Record<string, RoomFieldValue>;
}) {
  const visible = definitions.filter(
    (field) =>
      field.active &&
      values[field.key] !== undefined &&
      values[field.key] !== null,
  );
  return visible.length ? (
    <dl className="grid min-w-0 basis-full gap-3 rounded-lg border bg-card p-3 text-foreground sm:grid-cols-2">
      {visible.map((field) => (
        <div key={field.key} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{field.label}</dt>
          <dd className="whitespace-pre-wrap break-words">
            {typeof values[field.key] === "boolean"
              ? values[field.key]
                ? "Yes"
                : "No"
              : String(values[field.key])}
          </dd>
        </div>
      ))}
    </dl>
  ) : null;
}

export default function BookingRoomFieldSettings({
  onChange,
}: {
  onChange: () => void;
}) {
  const [open, setOpen] = useState(false),
    [config, setConfig] = useState<RoomFieldConfiguration | null>(null),
    [original, setOriginal] = useState<string[]>([]),
    [error, setError] = useState(""),
    [saving, setSaving] = useState(false);
  const load = async () => {
    setSaving(true);
    setError("");
    try {
      const data = await api<RoomFieldConfiguration>("/room-fields");
      setConfig(data);
      setOriginal(data.definitions.map((field) => field.key));
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };
  const change = (index: number, value: Partial<RoomFieldDefinition>) =>
    setConfig(
      (current) =>
        current && {
          ...current,
          definitions: current.definitions.map((field, i) =>
            i === index ? { ...field, ...value } : field,
          ),
        },
    );
  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setOpen(true);
          setConfig(null);
          load();
        }}
      >
        Configure room fields
      </Button>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!saving) setOpen(value);
        }}
      >
        <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Additional room fields</DialogTitle>
            <DialogDescription>
              Define typed information for every room. Retire fields to keep
              their historical values. Changes are checked against all existing
              rooms before saving.
            </DialogDescription>
          </DialogHeader>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {config ? (
            <div className="space-y-4">
              {config.definitions.map((field, index) => (
                <fieldset
                  key={index}
                  className="space-y-3 rounded-lg border p-4"
                >
                  <legend className="px-1 text-sm font-semibold">
                    Field {index + 1}
                    {!field.active && " · Retired"}
                  </legend>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-sm">
                      Label
                      <Input
                        aria-label={`Field ${index + 1} label`}
                        disabled={saving}
                        value={field.label}
                        maxLength={120}
                        onChange={(e) =>
                          change(index, { label: e.target.value })
                        }
                      />
                    </label>
                    <label className="text-sm">
                      Field key
                      <Input
                        aria-label={`Field ${index + 1} key`}
                        disabled={saving || original.includes(field.key)}
                        value={field.key}
                        onChange={(e) => change(index, { key: e.target.value })}
                      />
                    </label>
                    <label className="text-sm">
                      Type
                      <select
                        aria-label={`Field ${index + 1} type`}
                        className={select}
                        disabled={saving}
                        value={field.type}
                        onChange={(e) => {
                          const {
                            maxLength,
                            min,
                            max,
                            precision,
                            scale,
                            default: ignored,
                            ...base
                          } = field;
                          setConfig({
                            ...config,
                            definitions: config.definitions.map((f, i) =>
                              i === index
                                ? {
                                    ...base,
                                    type: e.target
                                      .value as RoomFieldDefinition["type"],
                                  }
                                : f,
                            ),
                          });
                        }}
                      >
                        {[
                          "text",
                          "textarea",
                          "boolean",
                          "integer",
                          "decimal",
                          "date",
                          "time",
                          "datetime",
                        ].map((type) => (
                          <option key={type}>{type}</option>
                        ))}
                      </select>
                    </label>
                    <label className="text-sm">
                      MRBS source column (optional)
                      <Input
                        aria-label={`Field ${index + 1} source column`}
                        disabled={saving}
                        value={field.source_column || ""}
                        onChange={(e) =>
                          change(index, {
                            source_column: e.target.value || undefined,
                          })
                        }
                      />
                    </label>
                    {["text", "textarea"].includes(field.type) && (
                      <label className="text-sm">
                        Maximum characters
                        <Input
                          aria-label={`Field ${index + 1} maximum characters`}
                          type="number"
                          min={1}
                          max={65535}
                          value={field.maxLength ?? ""}
                          disabled={saving}
                          onChange={(e) =>
                            change(index, {
                              maxLength: e.target.value
                                ? Number(e.target.value)
                                : undefined,
                            })
                          }
                        />
                      </label>
                    )}
                    {field.type === "integer" &&
                      ["min", "max"].map((bound) => (
                        <label key={bound} className="text-sm">
                          {bound === "min" ? "Minimum" : "Maximum"}
                          <Input
                            aria-label={`Field ${index + 1} ${bound}`}
                            disabled={saving}
                            value={field[bound] ?? ""}
                            onChange={(e) =>
                              change(index, {
                                [bound]: e.target.value || undefined,
                              })
                            }
                          />
                        </label>
                      ))}
                    {field.type === "decimal" &&
                      ["precision", "scale"].map((option) => (
                        <label key={option} className="text-sm">
                          {option === "precision"
                            ? "Total digits"
                            : "Decimal places"}
                          <Input
                            aria-label={`Field ${index + 1} ${option}`}
                            disabled={saving}
                            type="number"
                            min={option === "scale" ? 0 : 1}
                            max={option === "scale" ? 38 : 65}
                            value={
                              field[option] ?? (option === "scale" ? 2 : 20)
                            }
                            onChange={(e) =>
                              change(index, {
                                [option]: Number(e.target.value),
                              })
                            }
                          />
                        </label>
                      ))}
                  </div>
                  <div className="flex flex-wrap gap-4 text-sm">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        disabled={saving}
                        checked={field.nullable}
                        onChange={(e) =>
                          change(index, { nullable: e.target.checked })
                        }
                      />
                      Allow no value
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        disabled={saving}
                        checked={field.active}
                        onChange={(e) =>
                          change(index, { active: e.target.checked })
                        }
                      />
                      Active
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        disabled={saving}
                        checked={field.default !== undefined}
                        onChange={(e) =>
                          change(index, {
                            default: e.target.checked
                              ? field.nullable
                                ? null
                                : field.type === "boolean"
                                  ? false
                                  : ["integer", "decimal"].includes(field.type)
                                    ? "0"
                                    : ""
                              : undefined,
                          })
                        }
                      />
                      Set default for new rooms
                    </label>
                  </div>
                  {field.default !== undefined && (
                    <RoomFieldControl
                      field={{ ...field, active: true }}
                      label={`Field ${index + 1} default`}
                      value={field.default}
                      disabled={saving}
                      onChange={(value) => change(index, { default: value })}
                    />
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={saving || index === 0}
                      onClick={() => {
                        const fields = [...config.definitions];
                        [fields[index - 1], fields[index]] = [
                          fields[index],
                          fields[index - 1],
                        ];
                        setConfig({ ...config, definitions: fields });
                      }}
                    >
                      Move up
                    </Button>
                    {!original.includes(field.key) && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={saving}
                        onClick={() =>
                          setConfig({
                            ...config,
                            definitions: config.definitions.filter(
                              (_, i) => i !== index,
                            ),
                          })
                        }
                      >
                        Remove new field
                      </Button>
                    )}
                  </div>
                </fieldset>
              ))}
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  disabled={saving || config.definitions.length >= 50}
                  onClick={() =>
                    setConfig({
                      ...config,
                      definitions: [
                        ...config.definitions,
                        {
                          key: "field_" + Date.now(),
                          label: "New room field",
                          type: "text",
                          nullable: true,
                          active: true,
                        },
                      ],
                    })
                  }
                >
                  Add field
                </Button>
                <Button
                  disabled={saving}
                  onClick={async () => {
                    setSaving(true);
                    setError("");
                    try {
                      const next = await api<RoomFieldConfiguration>(
                        "/room-fields",
                        "PUT",
                        config,
                      );
                      setConfig(next);
                      setOriginal(next.definitions.map((field) => field.key));
                      onChange();
                      setOpen(false);
                    } catch (e) {
                      setError(
                        e.message +
                          (e.body?.issues?.length
                            ? " · " +
                              e.body.issues
                                .map(
                                  (issue) =>
                                    `${issue.name || issue.path}: ${issue.message}`,
                                )
                                .join("; ")
                            : ""),
                      );
                    } finally {
                      setSaving(false);
                    }
                  }}
                >
                  Save room fields
                </Button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {saving
                ? "Loading room fields…"
                : "Room fields could not be loaded."}
            </p>
          )}
          <Button
            variant="outline"
            disabled={saving}
            onClick={() => {
              if (
                !config ||
                window.confirm(
                  "Reload the saved field definitions? Unsaved field changes will be discarded.",
                )
              )
                load();
            }}
          >
            Reload saved definitions
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
