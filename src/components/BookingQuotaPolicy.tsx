import { useId } from "react";
import { Input } from "./ui/input";

type Limit = { count?: number; minutes?: number };
type Policy = {
  quotas?: Record<string, Limit>;
  types?: string[];
  exemptTypes?: string[];
  quotaCountExemptTypes?: string[];
  quotaDurationExemptTypes?: string[];
};
export default function BookingQuotaPolicy({
  policy,
  onChange,
}: {
  policy: Policy;
  onChange: (key: string, value: unknown) => void;
}) {
  const id = useId();
  const changeLimit = (interval: string, key: keyof Limit, value?: number) => {
    const quotas = { ...policy.quotas };
    const limit = { ...quotas[interval], [key]: value };
    if (limit.count === undefined && limit.minutes === undefined)
      delete quotas[interval];
    else quotas[interval] = limit;
    onChange("quotas", quotas);
  };
  return (
    <details className="rounded border p-3">
      <summary className="cursor-pointer text-sm font-medium">
        Booking quotas
      </summary>
      <p className="my-3 text-xs text-muted-foreground">
        Enable count and time limits independently. Zero prevents additional
        use. Calendar intervals use the booking area's timezone and the
        configured first day of the week. Future means time remaining from now.
        Named periods count as bookings and do not consume clock time.
      </p>
      <div className="space-y-4">
        {(["day", "week", "month", "year", "future"] as const).map(
          (interval) => (
            <fieldset key={interval} className="rounded border p-3">
              <legend className="px-1 text-sm font-medium capitalize">
                {interval === "future"
                  ? "All future bookings"
                  : "Per " + interval}
              </legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {(["count", "minutes"] as const).map((key) => {
                  const value = policy.quotas?.[interval]?.[key];
                  const label =
                    key === "count" ? "Booking count" : "Clock time (seconds)";
                  const fieldId = `${id}-${interval}-${key}`;
                  return (
                    <div key={key} className="space-y-2">
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={value !== undefined}
                          aria-label={`Enable ${interval} ${key === "count" ? "count" : "duration"} quota`}
                          onChange={(event) =>
                            changeLimit(
                              interval,
                              key,
                              event.target.checked ? 0 : undefined,
                            )
                          }
                        />
                        {label}
                      </label>
                      <label htmlFor={fieldId} className="sr-only">
                        {interval} {label}
                      </label>
                      <Input
                        id={fieldId}
                        type="number"
                        min="0"
                        max="2147483647"
                        step="1"
                        disabled={value === undefined}
                        value={
                          value === undefined
                            ? ""
                            : Math.round(value * (key === "minutes" ? 60 : 1))
                        }
                        onChange={(event) =>
                          changeLimit(
                            interval,
                            key,
                            Number(event.target.value) /
                              (key === "minutes" ? 60 : 1),
                          )
                        }
                      />
                    </div>
                  );
                })}
              </div>
            </fieldset>
          ),
        )}
        {(["quotaCountExemptTypes", "quotaDurationExemptTypes"] as const).map(
          (key) => {
            const explicit = policy[key];
            const selected = explicit ?? policy.exemptTypes ?? [];
            const types = [
              ...new Set([
                ...(policy.types || ["Internal", "External"]),
                ...selected,
              ]),
            ];
            return (
              <fieldset
                key={key}
                className="space-y-2 rounded border p-3 text-sm"
              >
                <legend className="px-1 font-medium">
                  {key === "quotaCountExemptTypes"
                    ? "Count exemptions"
                    : "Clock-time exemptions"}
                </legend>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={explicit === undefined}
                    onChange={(event) =>
                      onChange(
                        key,
                        event.target.checked ? undefined : [...selected],
                      )
                    }
                  />
                  Use shared policy type exemptions
                </label>
                {types.map((type) => (
                  <label key={type} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={selected.includes(type)}
                      disabled={explicit === undefined}
                      onChange={(event) =>
                        onChange(
                          key,
                          event.target.checked
                            ? [...selected, type]
                            : selected.filter((value) => value !== type),
                        )
                      }
                    />
                    {type}
                  </label>
                ))}
              </fieldset>
            );
          },
        )}
      </div>
    </details>
  );
}
