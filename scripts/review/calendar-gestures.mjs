import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { DateTime } from "luxon";
const root = process.env.REVIEW_API || "http://127.0.0.1:3188/api",
  base = process.env.REVIEW_URL || "http://127.0.0.1:5188";
if (
  ![root, base].every((u) =>
    ["localhost", "127.0.0.1"].includes(new URL(u).hostname),
  )
)
  throw Error("Use isolated loopback services");
const dir = path.resolve(process.env.REVIEW_OUTPUT || "tmp/calendar-gestures");
if (!dir.startsWith(path.resolve("tmp") + path.sep))
  throw Error("Keep artifacts in tmp");
fs.mkdirSync(dir, { recursive: true });
fs.mkdirSync(dir + "/browser-temp", { recursive: true });
process.env.TEMP = dir + "/browser-temp";
process.env.TMP = process.env.TEMP;
const checks = [],
  errors = [];
const log = (s) => {
  checks.push(s);
  console.log("PASS", s);
};
async function login(email, password) {
  const r = await fetch(root + "/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(r.status, 200);
  return (await r.json()).data;
}
const admin = await login("admin@company.com", "admin123"),
  user = await login("user@company.com", "user123");
async function call(url, actor = admin, method = "GET", body) {
  const r = await fetch(root + url, {
    method,
    headers: {
      Authorization: "Bearer " + actor.token,
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const x = await r.json();
  assert.equal(
    x.success,
    true,
    JSON.stringify({ status: r.status, message: x.message }),
  );
  return x.data;
}
const tag = Date.now(),
  date = DateTime.now()
    .setZone("Africa/Johannesburg")
    .plus({ weeks: 7 })
    .startOf("week")
    .toISODate();
const area = await call("/booking/areas", admin, "POST", {
    name: "Gesture review " + tag,
    site: "Local pointer review",
    policy: {
      open: "07:00",
      close: "18:00",
      slotMinutes: 30,
      forceSlots: true,
      maxAdvanceDays: 3660,
    },
  }),
  rooms = [];
area.name = "Gesture review " + tag;
for (const name of ["First room", "Second room", "Single-room policy"])
  rooms.push({
    ...(await call("/booking/rooms", admin, "POST", {
      name: name + " " + tag,
      area_id: area.id,
      policy: name.startsWith("Single")
        ? { allowMultiRoom: false, allowRepeats: false }
        : {},
    })),
    name: name + " " + tag,
  });
async function create(title, start, end, actor = user, extra = {}) {
  return call("/booking/reservations", actor, "POST", {
    room_id: rooms[0].id,
    title,
    start: date + "T" + start,
    end: date + "T" + end,
    type: "Internal",
    notes: "Preserve these details",
    fields: { asset: "Retained" },
    ...extra,
  });
}
await create("Stretchable " + tag, "09:00", "10:00");
await create("Neighbour " + tag, "11:00", "12:00");
await create("Hidden private title " + tag, "10:00", "11:00", admin, {
  room_id: rooms[2].id,
  private: true,
});
const records = async () =>
  (
    await call(
      "/booking/reservations?area=" +
        area.id +
        "&start_date=" +
        date +
        "&end_date=" +
        DateTime.fromISO(date).plus({ days: 7 }).toISODate(),
    )
  ).filter((r) => ["approved", "pending"].includes(r.status));
const find = async (title) => (await records()).find((r) => r.title === title);
const until = async (predicate) => {
  for (let i = 0; i < 100; i++) {
    const rows = await records();
    if (predicate(rows)) return rows;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw Error("Calendar write was not confirmed");
};
const b = await chromium.launch();
let p;
try {
  p = await b.newPage({ viewport: { width: 1440, height: 1250 } });
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(base);
  await p.evaluate((t) => localStorage.setItem("auth_token", t), user.token);
  await p.goto(base + "/boardrooms");
  async function choose(room = "", view = "day") {
    await p
      .getByLabel("Site / area")
      .locator(`option[value="${area.id}"]`)
      .waitFor({ state: "attached" });
    await p.getByLabel("Site / area").selectOption(area.id);
    await p.getByLabel("Room", { exact: true }).selectOption(room);
    await p.getByLabel("View", { exact: true }).selectOption(view);
    await p.getByLabel("Calendar date", { exact: true }).fill(date);
    await p
      .getByRole("table", { name: "Room availability by time", exact: true })
      .waitFor();
  }
  await choose();
  async function pos(column, hour, minute = 1) {
    const r = await p
      .locator("[data-calendar-column]")
      .nth(column)
      .boundingBox();
    assert.ok(r);
    return {
      x: r.x + r.width / 2,
      y: r.y + (((hour - 7) * 60 + minute) / 30) * 27,
    };
  }
  async function drag(a, z, release = true) {
    await p.mouse.move(a.x, a.y);
    await p.mouse.down();
    await p.mouse.move(z.x, z.y, { steps: 12 });
    if (release) await p.mouse.up();
  }
  const dialog = p.getByRole("dialog");
  await drag(await pos(0, 13), await pos(0, 14));
  await dialog.waitFor();
  assert.match(
    await dialog.getByLabel("start", { exact: true }).inputValue(),
    /T13:00/,
  );
  assert.match(
    await dialog.getByLabel("end", { exact: true }).inputValue(),
    /T14:30/,
  );
  await p.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  log(
    "Pointer range selects complete configured slots without shifting the grid",
  );
  await drag(await pos(0, 13), await pos(1, 14));
  await dialog.waitFor();
  await dialog.getByLabel("Title", { exact: true }).fill("Two rooms " + tag);
  await dialog
    .getByRole("button", { name: "Save booking", exact: true })
    .click();
  await dialog.waitFor({ state: "hidden" });
  assert.equal(
    (
      await until(
        (rows) =>
          rows.filter((r) => r.title === "Two rooms " + tag).length === 2,
      )
    ).filter((r) => r.title === "Two rooms " + tag).length,
    2,
  );
  log("Day drag creates both selected rooms through the existing atomic batch");
  await drag(await pos(0, 16), await pos(2, 16));
  await dialog.waitFor();
  assert.equal(
    await dialog.getByLabel(rooms[1].name, { exact: true }).isChecked(),
    false,
  );
  await p.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  log(
    "A room that forbids multi-room booking visibly confines the drag to one column",
  );
  await drag(await pos(0, 16), { x: 5, y: 5 });
  assert.equal(await dialog.count(), 0);
  log("Releasing outside the timetable cancels selection");
  await drag(await pos(0, 16), await pos(1, 16), false);
  await p.keyboard.press("Escape");
  await p.mouse.up();
  assert.equal(await dialog.count(), 0);
  log("Escape cancels an active range without opening a form");
  assert.equal(
    await p.getByRole("button", { name: /Adjust .*Busy/ }).count(),
    0,
  );
  assert.equal(
    await p.getByText("Hidden private title " + tag, { exact: true }).count(),
    0,
  );
  log("Private Busy entries expose no writable handles or private titles");
  async function resize(row, edge, hour, minute = 0, column = 0) {
    const h = p.locator(
      `[data-booking-id="${row.id}"][data-calendar-resize="${edge}"]`,
    );
    await h.hover();
    const box = await h.boundingBox();
    await drag(
      { x: box.x + box.width / 2, y: box.y + box.height / 2 },
      await pos(column, hour, minute),
    );
  }
  let row = await find("Stretchable " + tag);
  await resize(row, "end", 10, 30);
  await until((rows) =>
    rows.some(
      (r) =>
        r.title === row.title &&
        DateTime.fromISO(r.end)
          .setZone("Africa/Johannesburg")
          .toFormat("HH:mm") === "10:30",
    ),
  );
  row = await find(row.title);
  const detail = await call("/booking/reservations/" + row.id);
  assert.equal(detail.notes, "Preserve these details");
  assert.equal(detail.fields.asset, "Retained");
  log(
    "Lower-edge resize saves only after acknowledgement and retains booking details",
  );
  await resize(row, "end", 11, 30);
  await until((rows) =>
    rows.some(
      (r) =>
        r.title === row.title &&
        DateTime.fromISO(r.end)
          .setZone("Africa/Johannesburg")
          .toFormat("HH:mm") === "11:00",
    ),
  );
  row = await find(row.title);
  log("Resize clamps to the next reservation and permits adjacent endpoints");
  const oldStart = row.start;
  const handle = p.locator(
    `[data-booking-id="${row.id}"][data-calendar-resize="start"]`,
  );
  await handle.focus();
  await handle.press("ArrowUp");
  await until((rows) =>
    rows.some(
      (r) =>
        r.title === row.title &&
        Date.parse(r.start) === Date.parse(oldStart) - 1800000,
    ),
  );
  row = await find(row.title);
  log("Keyboard edge controls adjust one slot through the same guarded write");
  const failed = row;
  await p.route("**/booking/reservations/" + row.id, (route) =>
    route.request().method() === "PUT"
      ? route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({
            success: false,
            message: "Synthetic resize failure",
          }),
        })
      : route.continue(),
  );
  await resize(row, "start", 8, 0);
  await p
    .getByRole("alert")
    .filter({ hasText: "Synthetic resize failure" })
    .first()
    .waitFor();
  assert.equal((await find(row.title)).start, failed.start);
  await p.unroute("**/booking/reservations/" + row.id);
  log(
    "Failed resize restores authoritative data and reports an error without a silent overwrite",
  );

  let releaseWrite;
  let seenWrite;
  const intercepted = new Promise((resolve) => {
    seenWrite = resolve;
  });
  row = await find("Stretchable " + tag);
  const beforePending = row.start;
  await p.route("**/booking/reservations/" + row.id, async (route) => {
    if (route.request().method() !== "PUT") return route.continue();
    seenWrite();
    await new Promise((resolve) => {
      releaseWrite = resolve;
    });
    return route.continue();
  });
  await resize(row, "start", 8, 0);
  await intercepted;
  await p
    .getByRole("status")
    .filter({ hasText: "Saving booking time" })
    .waitFor();
  assert.equal((await find(row.title)).start, beforePending);
  assert.equal(
    await p.locator(".mrbs-resize-handle:not([disabled])").count(),
    0,
  );
  releaseWrite();
  await until((rows) =>
    rows.some(
      (r) =>
        r.title === row.title &&
        DateTime.fromISO(r.start)
          .setZone("Africa/Johannesburg")
          .toFormat("HH:mm") === "08:00",
    ),
  );
  await p.unroute("**/booking/reservations/" + row.id);
  log(
    "Delayed writes retain the confirmed schedule and disable duplicate adjustments until acknowledgement",
  );
  row = await find(row.title);
  const competing = await call("/booking/reservations/" + row.id);
  const competingTitle = "Concurrent update " + tag;
  await p.route("**/booking/reservations/" + row.id, async (route) => {
    if (route.request().method() !== "PUT") return route.continue();
    await call("/booking/reservations/" + row.id, admin, "PUT", {
      room_id: competing.room_id,
      title: competingTitle,
      notes: "Concurrent note",
      start: competing.start,
      end: competing.end,
      type: competing.type,
      fields: competing.fields,
      private: competing.private,
      confirmed: competing.confirmed,
      kind: competing.kind,
      revision: competing.revision,
      scope: "occurrence",
    });
    return route.continue();
  });
  await resize(row, "start", 7, 30);
  await p
    .getByRole("alert")
    .filter({ hasText: /Booking .*active|Booking changed/ })
    .first()
    .waitFor();
  const preserved = await find(competingTitle);
  assert.equal(preserved.start, competing.start);
  assert.equal(preserved.end, competing.end);
  assert.equal(
    (await call("/booking/reservations/" + preserved.id)).notes,
    "Concurrent note",
  );
  await p.unroute("**/booking/reservations/" + row.id);
  log(
    "A concurrent writer wins its revision and a stale gesture cannot overwrite its time or details",
  );
  await choose(rooms[0].id, "week");
  await drag(await pos(1, 15), await pos(3, 16));
  await dialog.waitFor();
  assert.equal(
    await dialog.getByLabel("Repeat booking", { exact: true }).isChecked(),
    true,
  );
  assert.equal(
    await dialog.getByLabel("Frequency", { exact: true }).inputValue(),
    "daily",
  );
  assert.equal(
    await dialog.getByLabel("Occurrences", { exact: true }).inputValue(),
    "3",
  );
  await dialog.getByLabel("Title", { exact: true }).fill("Daily range " + tag);
  await dialog
    .getByRole("button", { name: "Save booking", exact: true })
    .click();
  await dialog.waitFor({ state: "hidden" });
  let series = (
    await until(
      (rows) =>
        rows.filter((r) => r.title === "Daily range " + tag).length === 3,
    )
  ).filter((r) => r.title === "Daily range " + tag);
  assert.equal(new Set(series.map((r) => r.series_id)).size, 1);
  log("Week range creates three daily occurrences at the selected wall times");
  const first = series.sort((a, z) => a.start.localeCompare(z.start))[0],
    otherTimes = series.slice(1).map((r) => [r.id, r.start, r.end]);
  await resize(first, "end", 17, 0, 1);
  const after = (
    await until((rows) =>
      rows.some(
        (r) =>
          r.title === first.title &&
          Date.parse(r.start) === Date.parse(first.start) &&
          DateTime.fromISO(r.end).setZone("Africa/Johannesburg").hour === 17,
      ),
    )
  ).filter((r) => r.title === first.title);
  for (const [id, start, end] of otherTimes) {
    const same = after.find((r) => r.id === id);
    assert.equal(same.start, start);
    assert.equal(same.end, end);
  }
  log(
    "Resizing a recurring occurrence preserves the other dates and exceptions",
  );
  await choose(rooms[2].id, "week");
  await drag(await pos(1, 13), await pos(3, 14));
  await dialog.waitFor();
  assert.equal(
    await dialog.getByLabel("Repeat booking", { exact: true }).isChecked(),
    false,
  );
  assert.equal(
    await dialog.getByLabel("Repeat booking", { exact: true }).isDisabled(),
    true,
  );
  await p.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  log(
    "Repeat-restricted staff selection stays in one day and the form cannot enable repeats",
  );

  const group = await call("/groups", admin, "POST", {
    name: "Gesture grant " + tag,
    color: "#2563eb",
  });
  await call("/groups/" + group.id + "/members", admin, "POST", {
    userId: user.user.id,
  });
  const restricted = await call("/booking/rooms", admin, "POST", {
    name: "Revocable room " + tag,
    area_id: area.id,
    restricted: true,
  });
  await call("/booking/rooms/" + restricted.id + "/grants", admin, "PUT", {
    grants: ["availability", "book"].map((permission) => ({
      subject_type: "group",
      subject_id: group.id,
      permission,
    })),
  });
  await create("Revocable resize " + tag, "09:00", "10:00", user, {
    room_id: restricted.id,
  });
  await p.reload();
  await choose(restricted.id);
  const owned = await find("Revocable resize " + tag),
    h = p.locator(
      `[data-booking-id="${owned.id}"][data-calendar-resize="start"]`,
    );
  await h.hover();
  const hb = await h.boundingBox();
  await drag(
    { x: hb.x + hb.width / 2, y: hb.y + hb.height / 2 },
    await pos(0, 9, 30),
    false,
  );
  await call(
    "/groups/" + group.id + "/members/" + user.user.id,
    admin,
    "DELETE",
  );
  await p.mouse.up();
  await p
    .getByRole("alert")
    .filter({ hasText: /access|permission/i })
    .first()
    .waitFor();
  assert.equal((await find(owned.title)).start, owned.start);
  log(
    "Removing the current group during a drag denies the write and preserves the authoritative reservation",
  );
  await choose();
  await p.screenshot({ path: dir + "/day-gestures-desktop.png" });
  await p.setViewportSize({ width: 820, height: 1180 });
  await p.screenshot({ path: dir + "/day-gestures-tablet.png" });
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    false,
  );
  await p.setViewportSize({ width: 390, height: 844 });
  await p.screenshot({ path: dir + "/agenda-mobile.png" });
  assert.equal(await p.locator(".mrbs-desktop-calendar").isVisible(), false);
  log("Tablet timetable and mobile agenda retain layout containment");
  assert.deepEqual(errors, []);
  log("No uncaught browser errors");
  fs.writeFileSync(
    dir + "/results.json",
    JSON.stringify(
      {
        checks,
        errors,
        fixture: { area: area.id, rooms: rooms.map((r) => r.id), date },
        productionRequests: 0,
      },
      null,
      2,
    ),
  );
} finally {
  if (p) await p.screenshot({ path: dir + "/final-state.png" });
  await b.close();
  if (process.env.REVIEW_KEEP_GESTURE_FIXTURE !== "1") {
    const future = await call("/booking/areas/" + area.id + "/future");
    await call("/booking/areas/" + area.id, admin, "PUT", {
      name: area.name,
      restricted: true,
      ack_future: future.map((row) => row.id),
    });
  }
}
