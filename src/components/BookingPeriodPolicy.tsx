import { Button } from "./ui/button";
import { Input } from "./ui/input";
type Definition = { name: string; start?: string; end?: string };
export default function BookingPeriodPolicy({
  periods = [],
  onChange,
}: {
  periods: Definition[];
  onChange: (periods: Definition[]) => void;
}) {
  const timed = periods.some(
    (p) => p.start !== undefined || p.end !== undefined,
  );
  const clock = (index: number) =>
    `${String(8 + Math.floor(index / 4)).padStart(2, "0")}:${String((index % 4) * 15).padStart(2, "0")}`;
  const change = (index: number, key: string, value: string) =>
    onChange(periods.map((p, i) => (i === index ? { ...p, [key]: value } : p)));
  return (
    <fieldset className="space-y-3 rounded border p-3">
      <legend className="px-1 text-sm font-medium">Schedule units</legend>
      <label className="block text-sm">
        Scheduling mode
        <select
          aria-label="Scheduling mode"
          className="mt-1 h-10 w-full rounded-md border bg-card px-3 text-sm"
          value={!periods.length ? "time" : timed ? "timed" : "named"}
          onChange={(event) => {
            if (event.target.value === "time") return onChange([]);
            const units = periods.length
              ? periods
              : [{ name: "Period 1" }, { name: "Period 2" }];
            onChange(
              units.map((p, i) =>
                event.target.value === "named"
                  ? { name: p.name }
                  : {
                      name: p.name,
                      start: p.start || clock(i),
                      end: p.end || clock(i + 1),
                    },
              ),
            );
          }}
        >
          <option value="time">Clock times</option>
          <option value="named">Named periods without clock times</option>
          <option value="timed">Named periods with clock times</option>
        </select>
      </label>
      {!!periods.length && (
        <>
          <p className="text-xs text-muted-foreground">
            Periods are shown as equal named units in chronological order. Clock
            slots and opening/closing hours are ignored.{" "}
            {timed
              ? "Clock mappings support timed exports and wall displays."
              : "Without clock mappings, calendar exports and live wall status cannot represent actual times."}
          </p>
          {periods.map((p, i) => (
            <div
              key={i}
              className="grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto]"
            >
              <div className={timed ? "grid gap-2 sm:grid-cols-3" : ""}>
                <label className="block text-xs">
                  Period {i + 1} name
                  <Input
                    value={p.name}
                    maxLength={80}
                    required
                    onChange={(e) => change(i, "name", e.target.value)}
                  />
                </label>
                {timed && (
                  <>
                    <label className="block text-xs">
                      Period {i + 1} start
                      <Input
                        className="[color-scheme:light] dark:[color-scheme:dark]"
                        type="time"
                        step="1"
                        required
                        value={p.start || ""}
                        onChange={(e) => change(i, "start", e.target.value)}
                      />
                    </label>
                    <label className="block text-xs">
                      Period {i + 1} end
                      <Input
                        className="[color-scheme:light] dark:[color-scheme:dark]"
                        type="time"
                        step="1"
                        required
                        value={p.end === "24:00" ? "00:00" : p.end || ""}
                        onChange={(e) =>
                          change(
                            i,
                            "end",
                            e.target.value === "00:00"
                              ? "24:00"
                              : e.target.value,
                          )
                        }
                      />
                    </label>
                  </>
                )}
              </div>
              <Button
                type="button"
                variant="outline"
                disabled={periods.length === 1}
                aria-label={`Remove period ${i + 1}`}
                onClick={() => onChange(periods.filter((_, j) => j !== i))}
              >
                Remove
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            disabled={periods.length >= 60}
            onClick={() =>
              onChange([
                ...periods,
                {
                  name: `Period ${periods.length + 1}`,
                  ...(timed
                    ? {
                        start: clock(periods.length),
                        end: clock(periods.length + 1),
                      }
                    : {}),
                },
              ])
            }
          >
            Add period
          </Button>
        </>
      )}
    </fieldset>
  );
}
