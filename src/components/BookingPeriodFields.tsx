import { DateTime } from "luxon";
import type { BookingRoom } from "@/lib/booking-api";
import { periodDate, periodWindows } from "@/lib/booking-periods";
import { Input } from "./ui/input";

export default function BookingPeriodFields({
  room,
  start,
  end,
  disabled,
  allDay = false,
  onChange,
}: {
  room: BookingRoom;
  start: string;
  end: string;
  disabled: boolean;
  allDay?: boolean;
  onChange: (value: { start: string; end: string }) => void;
}) {
  const value = { start, end };
  const local = (ms: number) =>
    DateTime.fromMillis(ms, { zone: room.timezone }).toFormat(
      "yyyy-MM-dd'T'HH:mm:ss",
    );
  return (
    <fieldset className="grid gap-3 sm:grid-cols-2" disabled={disabled}>
      <legend className="mb-2 text-sm text-muted-foreground">
        Choose the first and last periods included in this booking.
        {!room.policy.periods[0].start &&
          " These are named units without clock times."}
      </legend>
      {(["start", "end"] as const).map((edge) => {
        const date = periodDate(room, value[edge], edge);
        const units = periodWindows(room, date);
        const index = units.findIndex(
          (p) =>
            p[edge] ===
            DateTime.fromISO(value[edge], { zone: room.timezone }).toMillis(),
        );
        const change = (day: string, at: number) => {
          if (!DateTime.fromISO(day).isValid) return;
          const next = periodWindows(room, day)[at];
          if (next) onChange({ ...value, [edge]: local(next[edge]) });
        };
        return (
          <div key={edge} className="space-y-2">
            <label className="block text-sm font-medium">
              {edge === "start" ? "Start date" : "End date"}
              <Input
                className="[color-scheme:light] dark:[color-scheme:dark]"
                type="date"
                required
                value={date}
                onChange={(e) => change(e.target.value, index >= 0 ? index : 0)}
              />
            </label>
            <label className="block text-sm font-medium">
              {edge === "start" ? "Start period" : "End period (included)"}
              <select
                disabled={allDay}
                aria-label={
                  edge === "start" ? "Start period" : "End period (included)"
                }
                className="mt-1 h-10 w-full rounded-md border bg-card px-3 text-sm text-foreground"
                required
                value={index >= 0 ? String(index) : ""}
                onChange={(e) => change(date, Number(e.target.value))}
              >
                {index < 0 && (
                  <option value="">
                    Choose a period for the stored boundary
                  </option>
                )}
                {units.map((unit, i) => (
                  <option key={i} value={i}>
                    {unit.name}
                    {room.policy.periods[i].start
                      ? ` · ${room.policy.periods[i].start}–${room.policy.periods[i].end}`
                      : ""}
                  </option>
                ))}
              </select>
            </label>
          </div>
        );
      })}
    </fieldset>
  );
}
