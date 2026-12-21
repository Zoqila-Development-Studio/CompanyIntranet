import { DateTime } from "luxon";
import type { BookingRoom } from "@/lib/booking-api";
import {
  bookingDay,
  wholeDayRange,
  type BookingRange,
} from "@/lib/booking-defaults";
import { Input } from "./ui/input";

export default function BookingAllDayDates({
  room,
  start,
  end,
  disabled,
  onChange,
}: {
  room: BookingRoom;
  start: string;
  end: string;
  disabled: boolean;
  onChange: (value: BookingRange) => void;
}) {
  const value = { start, end };
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {(["start", "end"] as const).map((edge) => {
        const label =
          edge === "start" ? "First booking day" : "Last booking day";
        return (
          <label key={edge} className="block text-sm font-medium">
            {label}
            <Input
              aria-label={label}
              className="[color-scheme:light] dark:[color-scheme:dark]"
              type="date"
              required
              disabled={disabled}
              value={bookingDay(room, value[edge], edge === "end")}
              onChange={(event) => {
                if (!DateTime.fromISO(event.target.value).isValid) return;
                onChange(
                  wholeDayRange(
                    room,
                    edge === "start"
                      ? event.target.value
                      : bookingDay(room, start),
                    edge === "end"
                      ? event.target.value
                      : bookingDay(room, end, true),
                  ),
                );
              }}
            />
            <span className="text-xs text-muted-foreground">
              {DateTime.fromISO(value[edge], {
                zone: room.timezone,
              }).toLocaleString(DateTime.DATETIME_MED)}{" "}
              · {room.timezone}
            </span>
          </label>
        );
      })}
    </div>
  );
}
