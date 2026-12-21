import { useEffect, useState } from "react";
import { DateTime } from "luxon";
import { bookingRequest as api, type BookingRoom } from "@/lib/booking-api";
import type { CalendarSettings } from "@/lib/booking-calendar-settings";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import BookingNewAreaDefaults from "./BookingNewAreaDefaults";
const select =
  "h-10 w-full min-w-0 max-w-full rounded-md border bg-card px-3 text-sm text-foreground";
const weekdays = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
export default function BookingCalendarSettings({
  rooms,
  onChange,
}: {
  rooms: BookingRoom[];
  onChange: () => void;
}) {
  const [draft, setDraft] = useState<CalendarSettings | null>(null),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [saving, setSaving] = useState(false);
  const [newAreaValid, setNewAreaValid] = useState(true);
  const load = () => {
    setDraft(null);
    setNewAreaValid(true);
    return api<CalendarSettings>("/calendar/configuration")
      .then((x) => {
        setDraft(x);
        setError("");
        setMessage("Current calendar settings loaded.");
      })
      .catch((e) => setError(e.message));
  };
  useEffect(() => {
    void load();
  }, []);
  const set = (key: keyof CalendarSettings, value: unknown) => {
    setDraft((d) => (d ? { ...d, [key]: value } : d));
    setMessage("");
  };
  const areas = [
    ...new Map(
      rooms.map((r) => [
        r.area_id,
        { id: r.area_id, name: r.area_name, site: r.site },
      ]),
    ).values(),
  ];
  return (
    <section
      aria-label="Calendar display settings"
      className="rounded-lg border bg-card p-4"
    >
      <h2 className="font-semibold">Calendar display</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Choose the starting view and calendar layout. People see only areas and
        rooms they can currently access.
      </p>
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive-foreground">
          {error}
        </p>
      )}
      {!draft ? (
        <Button className="mt-3" variant="outline" onClick={() => void load()}>
          Load calendar settings
        </Button>
      ) : (
        <>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 [&>label]:min-w-0">
            <label className="grid gap-1 text-sm">
              Default view
              <select
                aria-label="Default calendar view"
                className={select}
                value={draft.defaultView}
                onChange={(e) => set("defaultView", e.target.value)}
              >
                {["day", "week", "month", "year"].map((v) => (
                  <option key={v} value={v}>
                    {v[0].toUpperCase() + v.slice(1)}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              Year navigation slot limit
              <Input
                aria-label="Year navigation slot limit"
                type="number"
                min={0}
                max={172800}
                step={1}
                value={draft.maxSlotsForYearView}
                onChange={(e) =>
                  set("maxSlotsForYearView", Number(e.target.value))
                }
              />
              <span className="text-xs text-muted-foreground">
                Show Year navigation when each room has at most this many daily
                slots. Zero hides the shortcut; saved Year views remain
                available.
              </span>
            </label>
            <label className="grid gap-1 text-sm">
              Default site / area
              <select
                aria-label="Default calendar area"
                className={select}
                value={draft.defaultAreaId}
                onChange={(e) => {
                  set("defaultAreaId", e.target.value);
                  set("defaultRoomId", "");
                }}
              >
                <option value="">First permitted area</option>
                {areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.site} · {a.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              Default room
              <select
                aria-label="Default calendar room"
                className={select}
                value={draft.defaultRoomId}
                onChange={(e) => set("defaultRoomId", e.target.value)}
              >
                <option value="">First permitted room</option>
                {rooms
                  .filter(
                    (r) =>
                      !draft.defaultAreaId || r.area_id === draft.defaultAreaId,
                  )
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                      {!r.active || !r.area_active ? " (inactive)" : ""}
                    </option>
                  ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              Week starts on
              <select
                aria-label="Week starts on"
                className={select}
                value={draft.weekStartsOn}
                onChange={(e) => set("weekStartsOn", Number(e.target.value))}
              >
                {weekdays.map((v, i) => (
                  <option key={v} value={i}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              Year starts in
              <select
                aria-label="Calendar year starts in"
                className={select}
                value={draft.yearStartMonth}
                onChange={(e) => set("yearStartMonth", Number(e.target.value))}
              >
                <option value={0}>Current selected month</option>
                {Array.from({ length: 12 }, (_, i) => (
                  <option key={i} value={i + 1}>
                    {DateTime.local(2027, i + 1, 1).toFormat("MMMM")}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              Refresh every (seconds; 0 is off)
              <Input
                aria-label="Calendar refresh seconds"
                type="number"
                min={0}
                max={2147483}
                value={draft.refreshSeconds}
                onChange={(e) => set("refreshSeconds", Number(e.target.value))}
              />
              <span className="text-xs text-muted-foreground">
                Zero disables automatic refresh.
              </span>
            </label>
          </div>
          <fieldset className="mt-4">
            <legend className="text-sm font-medium">Hidden days</legend>
            <p className="mt-1 text-xs text-muted-foreground">
              Hide these days in week/month calendars. A selected hidden date
              advances to the next visible day; this does not change booking
              policy.
            </p>
            <div className="mt-2 flex flex-wrap gap-4">
              {weekdays.map((v, i) => (
                <label key={v} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={draft.hiddenDays.includes(i)}
                    onChange={(e) =>
                      set(
                        "hiddenDays",
                        e.target.checked
                          ? [...draft.hiddenDays, i]
                          : draft.hiddenDays.filter((d) => d !== i),
                      )
                    }
                  />
                  {v}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {(
              [
                ["defaultViewAll", "Start with all permitted rooms"],
                [
                  "viewAllAlwaysGoToDayView",
                  "Always open Day from all-room week/month dates, even with one slot per day",
                ],
                [
                  "rememberSelection",
                  "Remember each person’s view, room and date",
                ],
                ["showMiniCalendars", "Show mini calendars"],
                [
                  "miniCalendarsAbove",
                  "Show mini calendars above on smaller screens",
                ],
                ["showWeekNumbers", "Show week numbers in the main calendar"],
                [
                  "miniCalendarWeekNumbers",
                  "Show week numbers in mini calendars",
                ],
                ["showTimezone", "Show the area timezone"],
                ["showTimeline", "Show the current time line"],
                [
                  "defaultTimesAlongTop",
                  "Default new areas to times across the top",
                ],
                ["showSlotEndTime", "Show slot end times"],
                ["rowLabelsBothSides", "Repeat row labels on the right"],
                ["columnLabelsBothEnds", "Repeat column labels at the bottom"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={draft[key]}
                  onChange={(e) => set(key, e.target.checked)}
                />
                {label}
              </label>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Week numbers follow the browser’s locale and appear only when the
            configured first day agrees with that locale.
          </p>
          <label className="mt-4 block text-sm">
            Default booking length (periods)
            <Input
              aria-label="Default booking length (periods)"
              type="number"
              min={1}
              max={21900}
              step={1}
              value={draft.defaultDurationPeriods}
              onChange={(e) =>
                set("defaultDurationPeriods", Number(e.target.value))
              }
            />
            <span className="text-xs text-muted-foreground">
              Applies to existing and new period areas. Booking limits and the
              final unit of the day cap the initial range.
            </span>
          </label>
          <fieldset className="mt-4 rounded-md border p-3 text-sm">
            <legend className="px-1 font-medium">Shared clock slots</legend>
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                checked={draft.forceResolution ?? false}
                onChange={(event) =>
                  set("forceResolution", event.target.checked)
                }
              />
              Use the new-area slot length in all existing clock-based rooms
            </label>
            <p className="mt-2 text-xs text-muted-foreground">
              Uses {draft.newAreaPolicy.slotMinutes ?? 30}-minute slots from the
              defaults below. Named periods keep their units. Saved area and
              room settings are retained and return when this is switched off.
              Complete slots determine the final closing boundary; existing
              reservations keep their confirmed times.
            </p>
          </fieldset>
          <BookingNewAreaDefaults
            key={draft.revision}
            policy={draft.newAreaPolicy}
            onChange={(policy) => set("newAreaPolicy", policy)}
            onValidityChange={setNewAreaValid}
          />
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              disabled={saving || !newAreaValid}
              onClick={async () => {
                setSaving(true);
                setError("");
                setMessage("");
                const { revision, ...options } = draft;
                try {
                  const saved = await api<CalendarSettings>(
                    "/calendar/configuration",
                    "PUT",
                    { revision, options },
                  );
                  setDraft(saved);
                  setMessage("Calendar settings saved.");
                  onChange();
                } catch (e) {
                  setError(e.message);
                } finally {
                  setSaving(false);
                }
              }}
            >
              {saving ? "Saving…" : "Save calendar settings"}
            </Button>
            <Button
              variant="outline"
              disabled={saving}
              onClick={() => {
                if (
                  window.confirm(
                    "Reload saved calendar settings? Unsaved display changes will be discarded.",
                  )
                )
                  void load();
              }}
            >
              Reload calendar settings
            </Button>
          </div>
        </>
      )}
      {message && (
        <p role="status" className="mt-3 text-sm">
          {message}
        </p>
      )}
    </section>
  );
}
