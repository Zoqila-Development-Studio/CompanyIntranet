import { useEffect, useRef, useState } from "react";
import { DateTime } from "luxon";
import { bookingRequest as api } from "@/lib/booking-api";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

type Boundaries = { start: string; end: string };
export type PeriodRemapApproval = {
  rooms: {
    room_id: string;
    revision: string;
    choices: Record<string, Boundaries>;
  }[];
};
type Target = { policy: any; timezone?: string; area_id?: string };
type Item = {
  key: string;
  title: string;
  status: string;
  old_range: string;
  start_date: string;
  end_date: string;
  proposed: Boundaries;
  issue: string;
  next_range: string;
  exceptions?: string[];
  until?: string;
};
type Plan = {
  room_id: string;
  room_name: string;
  revision: string;
  timezone: string;
  from_timezone: string;
  policy: any;
  count: number;
  series_count: number;
  choices: Record<string, Boundaries>;
  items: Item[];
  issues: { key: string; message: string }[];
  conflicts: { date: string; message: string }[];
};

export default function BookingPeriodRemap({
  kind,
  id,
  target,
  disabled,
  stale,
  onChange,
}: {
  kind: string;
  id: string;
  target: Target | null;
  disabled: boolean;
  stale: number;
  onChange: (value: PeriodRemapApproval | null) => void;
}) {
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [choices, setChoices] = useState<
    Record<string, Record<string, Boundaries>>
  >({});
  const [pages, setPages] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [reviewed, setReviewed] = useState(false),
    [ack, setAck] = useState(false);
  const sequence = useRef(0),
    key = JSON.stringify([kind, id, target]);
  useEffect(() => {
    sequence.current++;
    setPlans(null);
    setChoices({});
    setPages({});
    setReviewed(false);
    setAck(false);
    setBusy(false);
    setError("");
    onChange(null);
  }, [key, onChange]);
  useEffect(() => {
    sequence.current++;
    setReviewed(false);
    setAck(false);
    setBusy(false);
    onChange(null);
  }, [stale, onChange]);
  const preview = async () => {
    const request = ++sequence.current;
    setBusy(true);
    setError("");
    setAck(false);
    onChange(null);
    try {
      const result = await api<{ rooms: Plan[] }>(
        `/${kind}/${id}/period-remap-preview`,
        "POST",
        { target, choices },
      );
      if (request !== sequence.current) return;
      setPlans(result.rooms);
      setChoices(
        Object.fromEntries(
          result.rooms.map((plan) => [plan.room_id, plan.choices]),
        ),
      );
      setReviewed(true);
    } catch (e) {
      if (request === sequence.current) {
        setError(e.message);
        setReviewed(false);
      }
    } finally {
      if (request === sequence.current) setBusy(false);
    }
  };
  const change = (room: string, item: string, value: Boundaries) => {
    sequence.current++;
    setAck(false);
    setReviewed(false);
    onChange(null);
    setChoices((current) => ({
      ...current,
      [room]: { ...current[room], [item]: value },
    }));
  };
  const valid =
    reviewed &&
    plans &&
    plans.every((plan) => !plan.issues.length && !plan.conflicts.length);
  return (
    <section
      className="space-y-3 rounded-lg border p-3"
      aria-label="Period change review"
    >
      <h3 className="font-medium">Review period changes</h3>
      <p className="text-sm text-muted-foreground">
        Changing period order, scheduling mode or timezone can move existing
        reservations. Preview all affected history and repeat anchors before
        saving. Matching names are suggested; choose boundaries for renamed or
        removed periods. Original local start dates, skipped dates, owners and
        booking identities are retained.
      </p>
      <Button
        type="button"
        variant="outline"
        disabled={disabled || busy || !target}
        onClick={preview}
      >
        {busy ? "Reviewing period changes…" : "Preview period remap"}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {plans?.length === 0 && (
        <p role="status" className="text-sm">
          No indexed booking history needs remapping for these settings.
        </p>
      )}
      {plans?.map((plan) => {
        const page = pages[plan.room_id] || 0,
          count = Math.ceil(plan.items.length / 10);
        return (
          <div key={plan.room_id} className="space-y-3 rounded-md border p-3">
            <h4 className="font-medium">{plan.room_name}</h4>
            <p className="text-sm">
              {plan.count} reservations, including cancelled history ·{" "}
              {plan.series_count} repeat anchors
            </p>
            <p className="text-sm text-muted-foreground">
              {plan.from_timezone} → {plan.timezone}. Changes save together with
              the room or area settings.
            </p>
            {!!plan.conflicts.length && (
              <div role="alert" className="text-sm text-destructive">
                Conflicting dates:{" "}
                {[
                  ...new Set(plan.conflicts.map((conflict) => conflict.date)),
                ].join(", ")}
                . Resolve overlapping ranges and preview again.
              </div>
            )}
            {plan.items.slice(page * 10, (page + 1) * 10).map((item) => {
              const value = choices[plan.room_id]?.[item.key] || item.proposed;
              return (
                <fieldset
                  key={item.key}
                  disabled={disabled || busy}
                  className="space-y-2 border-t pt-3"
                  aria-label={`${item.title} · ${item.start_date} · ${item.status}`}
                >
                  <legend className="text-sm font-medium">
                    {item.title} · {item.status}
                  </legend>
                  <p className="text-sm text-muted-foreground">
                    Before: {item.start_date} {item.old_range}
                    {item.end_date !== item.start_date
                      ? ` · ends ${item.end_date}`
                      : ""}
                  </p>
                  {item.exceptions && (
                    <p className="text-sm">
                      Skipped dates: {item.exceptions.join(", ") || "None"}
                      {item.until ? ` · repeat ends ${item.until}` : ""}
                    </p>
                  )}
                  <div className="grid gap-3 sm:grid-cols-2">
                    {(["start", "end"] as const).map((edge) => {
                      const fallback =
                        edge === "start" ? item.start_date : item.end_date;
                      const date = DateTime.fromISO(value[edge], {
                        zone: plan.timezone,
                      });
                      const day = date.isValid ? date.toISODate() : fallback;
                      const unit = date.isValid
                        ? (date.hour - 12) * 60 +
                          date.minute -
                          (edge === "end" ? 1 : 0)
                        : -1;
                      const updatePeriod = (at: string, index: number) => {
                        if (index < 0 || !DateTime.fromISO(at).isValid) return;
                        const next = DateTime.fromISO(at)
                          .set({ hour: 12, minute: 0 })
                          .plus({ minutes: index + (edge === "end" ? 1 : 0) });
                        change(plan.room_id, item.key, {
                          ...value,
                          [edge]: next.toFormat("yyyy-MM-dd'T'HH:mm:ss"),
                        });
                      };
                      return (
                        <div key={edge} className="space-y-2">
                          {plan.policy.periods?.length ? (
                            <>
                              <label className="block text-sm">
                                {edge === "start"
                                  ? "New start date"
                                  : "New end date"}
                                <Input
                                className="[color-scheme:light] dark:[color-scheme:dark]"
                                  type="date"
                                  value={day}
                                  onChange={(e) =>
                                    updatePeriod(e.target.value, unit)
                                  }
                                />
                              </label>
                              <label className="block text-sm">
                                {edge === "start"
                                  ? "New start period"
                                  : "New end period (included)"}
                                <select
                                  aria-label={
                                    edge === "start"
                                      ? "New start period"
                                      : "New end period (included)"
                                  }
                                  className="mt-1 h-10 w-full rounded-md border bg-card px-3 text-sm"
                                  value={
                                    unit >= 0 &&
                                    unit < plan.policy.periods.length
                                      ? unit
                                      : ""
                                  }
                                  onChange={(e) =>
                                    updatePeriod(day, Number(e.target.value))
                                  }
                                >
                                  <option value="" disabled>
                                    Choose a period
                                  </option>
                                  {plan.policy.periods.map((period, index) => (
                                    <option key={index} value={index}>
                                      {period.name}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            </>
                          ) : (
                            <label className="block text-sm">
                              {edge === "start"
                                ? "New start time"
                                : "New end time"}
                              <Input
                              className="[color-scheme:light] dark:[color-scheme:dark]"
                                type="datetime-local"
                                step="1"
                                value={value[edge]}
                                onChange={(e) =>
                                  change(plan.room_id, item.key, {
                                    ...value,
                                    [edge]: e.target.value,
                                  })
                                }
                              />
                            </label>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {reviewed && item.issue && (
                    <p role="alert" className="text-sm text-destructive">
                      {item.issue}
                    </p>
                  )}
                  {reviewed && !item.issue && (
                    <p className="text-sm">After: {item.next_range}</p>
                  )}
                </fieldset>
              );
            })}
            {count > 1 && (
              <nav
                aria-label={`${plan.room_name} remap pages`}
                className="flex items-center gap-3"
              >
                <Button
                  type="button"
                  variant="outline"
                  disabled={!page}
                  onClick={() =>
                    setPages((current) => ({
                      ...current,
                      [plan.room_id]: page - 1,
                    }))
                  }
                >
                  Previous
                </Button>
                <span className="text-sm">
                  Page {page + 1} of {count}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  disabled={page + 1 >= count}
                  onClick={() =>
                    setPages((current) => ({
                      ...current,
                      [plan.room_id]: page + 1,
                    }))
                  }
                >
                  Next
                </Button>
              </nav>
            )}
          </div>
        );
      })}
      {plans && !reviewed && (
        <p role="status" className="text-sm">
          Choices changed. Preview again to check conflicts and refresh the
          review.
        </p>
      )}
      {!!plans?.length && (
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={ack}
            disabled={!valid || disabled || busy}
            onChange={(e) => {
              setAck(e.target.checked);
              onChange(
                e.target.checked
                  ? {
                      rooms: plans.map(({ room_id, revision, choices }) => ({
                        room_id,
                        revision,
                        choices,
                      })),
                    }
                  : null,
              );
            }}
          />
          I have reviewed all affected history and repeat anchors. Apply this
          period remap when saving settings.
        </label>
      )}
    </section>
  );
}
