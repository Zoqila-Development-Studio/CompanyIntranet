import { useEffect, useState } from "react";
import BookingPeriodPolicy from "./BookingPeriodPolicy";
import BookingSlotPolicy from "./BookingSlotPolicy";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";

export default function BookingNewAreaDefaults({
  policy,
  onChange,
  onValidityChange,
}: {
  policy: Record<string, any>;
  onChange: (policy: Record<string, any>) => void;
  onValidityChange: (valid: boolean) => void;
}) {
  const [raw, setRaw] = useState(JSON.stringify(policy, null, 2)),
    [dirty, setDirty] = useState(false),
    [error, setError] = useState("");
  const key = JSON.stringify(policy);
  useEffect(() => {
    setRaw(JSON.stringify(policy, null, 2));
    setDirty(false);
    setError("");
    onValidityChange(true);
  }, [key, onValidityChange]);
  const change = (key: string, value: unknown) =>
    onChange({ ...policy, [key]: value });
  return (
    <fieldset
      className="mt-4 space-y-3 rounded-lg border p-3"
      aria-label="New area booking defaults"
    >
      <legend className="px-1 font-medium">
        Defaults for new sites / areas
      </legend>
      <p className="text-sm text-muted-foreground">
        These values are copied when an area is created. Existing areas and
        their rooms keep their saved policies. Room settings can override their
        area.
      </p>
      <fieldset disabled={dirty} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          {(
            [
              ["open", "Opens", "time", "07:00"],
              ["close", "Closes", "time", "19:00"],
              ["slotMinutes", "Slot length (minutes)", "number", 30],
              [
                "defaultDurationMinutes",
                "Default clock duration (minutes)",
                "number",
                60,
              ],
            ] as const
          ).map(([key, label, type, fallback]) => (
            <label key={key} className="block text-sm">
              {label}
              <Input
                className="[color-scheme:light] dark:[color-scheme:dark]"
                type={type}
                step={type === "time" ? 1 : "any"}
                value={
                  key === "close" && policy.close === "24:00"
                    ? "00:00"
                    : (policy[key] ?? fallback)
                }
                onChange={(e) =>
                  change(
                    key,
                    type === "number" ? Number(e.target.value) : e.target.value,
                  )
                }
              />
            </label>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={!!policy.defaultAllDay}
            onChange={(e) => change("defaultAllDay", e.target.checked)}
          />
          Default new bookings to All day when room policy allows
        </label>
        <BookingSlotPolicy policy={policy} onChange={onChange} />
        <BookingPeriodPolicy
          periods={policy.periods || []}
          onChange={(value) => change("periods", value)}
        />
      </fieldset>
      <details className="rounded border p-3">
        <summary className="cursor-pointer text-sm font-medium">
          Advanced new-area defaults
        </summary>
        <p className="my-2 text-xs text-muted-foreground">
          Use the same policy fields as area settings for limits, weekdays,
          types and other defaults. Apply the JSON before saving calendar
          settings. Use the separate orientation setting for times along the
          top.
        </p>
        <Textarea
          aria-label="Advanced new-area policy defaults"
          rows={8}
          value={raw}
          onChange={(e) => {
            setRaw(e.target.value);
            setDirty(true);
            onValidityChange(false);
          }}
        />
        <Button
          type="button"
          variant="outline"
          className="mt-2"
          disabled={!dirty}
          onClick={() => {
            try {
              const value = JSON.parse(raw);
              if (!value || Array.isArray(value) || typeof value !== "object")
                throw Error("Use a policy object");
              if (
                value.periods !== undefined &&
                (!Array.isArray(value.periods) ||
                  value.periods.length > 60 ||
                  value.periods.some(
                    (period) =>
                      !period ||
                      typeof period !== "object" ||
                      typeof period.name !== "string" ||
                      [period.start, period.end].some(
                        (clock) =>
                          clock !== undefined && typeof clock !== "string",
                      ),
                  ))
              )
                throw Error(
                  "Periods must be a list of named definitions with optional clock strings",
                );
              for (const key of ["open", "close"])
                if (value[key] !== undefined && typeof value[key] !== "string")
                  throw Error("Use text for " + key);
              for (const key of ["slotMinutes", "defaultDurationMinutes"])
                if (
                  value[key] !== undefined &&
                  (typeof value[key] !== "number" ||
                    !Number.isFinite(value[key]))
                )
                  throw Error("Use a number for " + key);
              if (
                value.defaultAllDay !== undefined &&
                typeof value.defaultAllDay !== "boolean"
              )
                throw Error("Use true or false for defaultAllDay");
              onChange(value);
              setDirty(false);
              setError("");
              onValidityChange(true);
            } catch (e) {
              setError(e.message);
              onValidityChange(false);
            }
          }}
        >
          Apply policy JSON
        </Button>
        {dirty && (
          <Button
            type="button"
            variant="outline"
            className="ml-2 mt-2"
            onClick={() => {
              setRaw(JSON.stringify(policy, null, 2));
              setDirty(false);
              setError("");
              onValidityChange(true);
            }}
          >
            Discard JSON edits
          </Button>
        )}
        {dirty && (
          <p role="status" className="mt-2 text-sm">
            Apply the policy JSON before saving settings.
          </p>
        )}
        {error && (
          <p role="alert" className="mt-2 text-sm text-destructive">
            {error}
          </p>
        )}
      </details>
    </fieldset>
  );
}
