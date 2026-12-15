import { test } from "node:test";
import assert from "node:assert/strict";
import { DateTime } from "luxon";
import type { BookingRoom } from "../../src/lib/booking-api.ts";
import {
  calendarDefaults,
  type CalendarSelection,
} from "../../src/lib/booking-calendar-settings.ts";
import { linkedCalendarSelection } from "../../src/lib/booking-calendar-links.ts";

const room = (id: string, area: string, extras = {}) =>
  ({
    id,
    area_id: area,
    active: true,
    area_active: true,
    timezone: "Africa/Johannesburg",
    permissions: { availability: true },
    ...extras,
  }) as BookingRoom;
const rooms = [room("alpha", "a"), room("beta", "b"), room("gamma", "b")];
const saved: CalendarSelection = {
  areaId: "a",
  roomId: "alpha",
  view: "week",
  date: "2030-01-14",
};
const config = {
  ...calendarDefaults,
  defaultAreaId: "a",
  defaultRoomId: "alpha",
};
const now = DateTime.fromISO("2030-01-01T23:30:00Z");
const pick = (
  search: string,
  settings = config,
  resources = rooms,
  remembered = saved,
) => linkedCalendarSelection(settings, remembered, resources, search, now);

test("an incoming room/date/view overrides asynchronous owner preferences coherently", () => {
  assert.deepEqual(pick("?area=a&room=beta&view=month&date=2030-02-16"), {
    areaId: "b",
    roomId: "beta",
    view: "month",
    date: "2030-02-16",
  });
  assert.deepEqual(pick(""), saved);
});
test("explicit all-room and all-area selections remain distinct from absent selection", () => {
  assert.equal(pick("?area=b&view_all=1").roomId, "");
  assert.equal(pick("?room=beta&view_all=1").areaId, "b");
  assert.equal(pick("?room=").roomId, "");
  assert.equal(pick("?area=").areaId, "");
  assert.equal(pick("?area=b&view_all=0").roomId, "beta");
  assert.equal(pick("?room=&view_all=0").roomId, "alpha");
});
test("area changes choose an allowed default or first room only when necessary", () => {
  const single = { ...config, defaultViewAll: false };
  assert.equal(pick("?area=b", single).roomId, "beta");
  assert.equal(
    pick("?area=b", { ...single, defaultRoomId: "gamma" }).roomId,
    "gamma",
  );
  assert.equal(pick("?area=a", single).roomId, "alpha");
});
test("private, revoked, inactive and unknown room IDs never become selected resources", () => {
  for (const denied of [
    room("secret", "hidden", { permissions: { availability: false } }),
    room("secret", "hidden", { active: false }),
    room("secret", "hidden", { area_active: false }),
  ])
    assert.deepEqual(
      pick("?area=hidden&room=secret", config, [...rooms, denied]),
      saved,
    );
  assert.deepEqual(pick("?area=unknown&room=unknown"), saved);
  assert.deepEqual(pick("?area=-1&room=-1"), saved);
  assert.deepEqual(pick("?room=alphaXYZ"), saved);
});
test("reopening a link after group removal or room relocation resolves current resources", () => {
  const search = "?area=a&room=alpha&view=day&date=2030-01-21";
  assert.equal(pick(search).roomId, "alpha");
  const afterRemoval = pick(
    search,
    { ...config, defaultViewAll: false },
    rooms.slice(1),
  );
  assert.equal(afterRemoval.areaId, "b");
  assert.equal(afterRemoval.roomId, "beta");
  const afterMove = pick(search, config, [room("alpha", "b"), rooms[1]]);
  assert.equal(afterMove.areaId, "b");
  assert.equal(afterMove.roomId, "alpha");
});
test("native date, source page_date and complete numeric date have explicit precedence", () => {
  const numeric = "year=2030&month=1&day=14";
  assert.equal(
    pick("?date=2030-03-01&page_date=2030-02-16&" + numeric).date,
    "2030-03-01",
  );
  assert.equal(pick("?page_date=2030-02-16&" + numeric).date, "2030-02-16");
  assert.equal(pick("?page_date=&" + numeric).date, "2030-01-14");
  assert.equal(
    pick("?page_date=invalid&year=2032&month=2&day=29").date,
    "2032-02-29",
  );
});
test("invalid real dates, partial components, extended years and ambiguous duplicates are ignored", () => {
  for (const query of [
    "date=2030-02-31",
    "page_date=2030-2-3",
    "year=2030&month=13&day=33",
    "year=2030&month=2",
    "day=2",
    "date=0000-01-01",
    "year=10000&month=1&day=1",
    "date=2030-03-01T10:00:00Z",
    "date=2030-03-01&date=2030-04-01",
    "year=2030&year=2031&month=1&day=1",
    "date=%3Cscript%3E",
  ])
    assert.equal(pick("?" + query).date, saved.date, query);
  assert.deepEqual(pick("?room=beta&room=gamma&view=day&view=month"), saved);
});
test("unknown or wrong-case views fall back while direct Year remains valid at a zero navigation threshold", () => {
  for (const view of ["fortnight", "Day", "", "<script>"])
    assert.equal(pick("?view=" + encodeURIComponent(view)).view, "week");
  assert.equal(
    pick("?view=year", { ...config, maxSlotsForYearView: 0 }).view,
    "year",
  );
});
test("hidden-day normalization applies to every incoming view and handles seven hidden days", () => {
  for (const view of ["day", "week", "month", "year"]) {
    assert.equal(
      pick(`?view=${view}&date=2030-01-20`, { ...config, hiddenDays: [0, 6] })
        .date,
      "2030-01-21",
    );
    assert.equal(
      pick(`?view=${view}&date=2030-01-20`, {
        ...config,
        hiddenDays: [0, 1, 2, 3, 4, 5, 6],
      }).date,
      "2030-01-20",
    );
  }
});
test("fresh linked locations derive today in the selected area timezone across UTC midnight", () => {
  const locations = [
    room("west", "w", { timezone: "America/Los_Angeles" }),
    room("east", "e", { timezone: "Pacific/Auckland" }),
  ];
  const fresh = { ...config, rememberSelection: false };
  assert.equal(pick("?room=west", fresh, locations).date, "2030-01-01");
  assert.equal(pick("?room=east", fresh, locations).date, "2030-01-02");
  assert.equal(pick("?room=east", config, locations).date, saved.date);
});
test("empty grants produce an empty selection and kiosk parameters cannot grant room access", () => {
  const result = pick("?area=a&room=alpha&kiosk=room&view=day", config, []);
  assert.equal(result.areaId, "");
  assert.equal(result.roomId, "");
  assert.deepEqual(pick("?kiosk=room&token=anything"), saved);
});
