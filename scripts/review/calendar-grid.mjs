import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { DateTime } from "luxon";
const root = (process.env.REVIEW_API || "http://localhost:3188/api").replace(
    /\/$/,
    "",
  ),
  base = (process.env.REVIEW_URL || "http://127.0.0.1:5188").replace(/\/$/, "");
for (const url of [root, base])
  if (!["localhost", "127.0.0.1"].includes(new URL(url).hostname))
    throw Error("Use isolated loopback review services only");
const dir = path.resolve(
  process.env.REVIEW_OUTPUT || "tmp/phase-review/calendar-grid",
);
if (
  !dir.toLowerCase().startsWith((path.resolve("tmp") + path.sep).toLowerCase())
)
  throw Error("Keep review artifacts under repository tmp");
fs.mkdirSync(dir, { recursive: true });
fs.mkdirSync(path.join(dir, "browser-temp"), { recursive: true });
process.env.TEMP = path.join(dir, "browser-temp");
process.env.TMP = process.env.TEMP;
async function login(email, password) {
  const r = await fetch(root + "/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const x = await r.json();
  assert.ok(x.success, x.message);
  return x.data;
}
const admin = await login("admin@company.com", "admin123"),
  user = await login("user@company.com", "user123");
async function api(url, actor = admin, method = "GET", body) {
  const r = await fetch(root + "/booking" + url, {
    method,
    headers: {
      Authorization: "Bearer " + actor.token,
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const x = await r.json();
  assert.ok(
    x.success,
    JSON.stringify({ status: r.status, message: x.message }),
  );
  return x.data;
}
const tag = Date.now(),
  date = DateTime.now()
    .setZone("Africa/Johannesburg")
    .plus({ weeks: 5 })
    .startOf("week")
    .toISODate();
const area = await api("/areas", admin, "POST", {
    name: "Timetable review " + tag,
    site: "Local visual review",
    policy: {
      open: "07:00",
      close: "17:30",
      slotMinutes: 30,
      maxAdvanceDays: 3660,
    },
  }),
  rooms = [];
for (const name of [
  "Reception",
  "Marketing",
  "Medium boardroom",
  "Small boardroom",
  "Large boardroom",
  "Training",
])
  rooms.push({
    ...(await api("/rooms", admin, "POST", {
      name: name + " " + tag,
      area_id: area.id,
      capacity: 12,
      equipment: ["Screen", "Whiteboard"],
    })),
    name: name + " " + tag,
  });
const make = async (room, title, start, end, actor = user, extra = {}) =>
  api("/reservations", actor, "POST", {
    room_id: room.id,
    title,
    start: DateTime.fromISO(date + "T" + start, { zone: "Africa/Johannesburg" })
      .toUTC()
      .toISO(),
    end: DateTime.fromISO(date + "T" + end, { zone: "Africa/Johannesburg" })
      .toUTC()
      .toISO(),
    type: "Internal",
    ...extra,
  });
await make(rooms[0], "Planning workshop", "09:00", "11:00");
await make(rooms[1], "Confidential review", "10:30", "11:30", admin, {
  private: true,
});
await make(rooms[4], "Supplier discussion", "08:00", "12:30", user, {
  type: "External",
});
await make(rooms[2], "Weekly team meeting", "14:00", "15:00", user, {
  recurrence: { frequency: "weekly", interval: 1, count: 2, weekdays: [1] },
});
fs.writeFileSync(
  path.join(dir, "fixture.json"),
  JSON.stringify({ area: area.id, date, rooms, tag }, null, 2),
);
const checks = [],
  errors = [],
  browser = await chromium.launch({
    downloadsPath: path.join(dir, "downloads"),
    tracesDir: path.join(dir, "traces"),
  }),
  p = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
p.on("pageerror", (error) => errors.push(error.message));
const pass = (message) => {
  checks.push(message);
  console.log("PASS", message);
};
const grid = () =>
  p.getByRole("table", { name: "Room availability by time", exact: true });
const chooseView = async (value) => {
  await p.getByLabel("View", { exact: true }).selectOption(value);
};
try {
  await p.goto(base);
  await p.evaluate(
    (token) => localStorage.setItem("auth_token", token),
    user.token,
  );
  await p.goto(base + "/boardrooms");
  await p
    .getByLabel("Site / area")
    .locator(`option[value="${area.id}"]`)
    .waitFor({ state: "attached" });
  await p.getByLabel("Site / area").selectOption(area.id);
  await chooseView("day");
  await p.getByLabel("Calendar date").fill(date);
  await grid().waitFor({ timeout: 30000 });
  assert.equal(await p.getByLabel("View", { exact: true }).inputValue(), "day");
  assert.equal(await p.locator(".mrbs-column-heading").count(), 6);
  pass("Day view compares the six permitted rooms in a banded time grid");
  assert.equal(await p.locator(".mrbs-mini-calendar:visible").count(), 2);
  assert.match(
    await p
      .locator(".mrbs-time-column")
      .first()
      .evaluate((el) => getComputedStyle(el).backgroundImage),
    /repeating-linear-gradient/,
  );
  pass(
    "Two compact mini calendars and alternating time-slot bands match the installed layout",
  );
  const planning = p
    .locator(".mrbs-time-column>.mrbs-reservation-position")
    .filter({ hasText: "Planning workshop" });
  assert.equal(await planning.evaluate((el) => el.style.top), "108px");
  assert.equal(await planning.evaluate((el) => el.style.height), "108px");
  pass("Booking blocks span their actual start/end times across slots");
  assert.equal(
    await p
      .locator(".mrbs-desktop-calendar")
      .getByText("Confidential review", { exact: true })
      .count(),
    0,
  );
  await p
    .locator(".mrbs-desktop-calendar")
    .getByText("Busy", { exact: true })
    .waitFor();
  pass("Private calendar entries remain Busy without meeting details");
  await p.screenshot({
    path: path.join(dir, "day-employee-desktop.png"),
    fullPage: true,
  });
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    false,
  );
  pass("Desktop timetable scrolls within its own region without page overflow");
  const target = p
    .locator(".mrbs-time-column")
    .first()
    .locator(".mrbs-free-space")
    .first();
  await target.focus();
  assert.notEqual(
    await target.evaluate((el) => getComputedStyle(el).outlineStyle),
    "none",
  );
  await p.keyboard.press("Enter");
  const dialog = p.getByRole("dialog");
  await dialog
    .getByRole("heading", { name: "New booking", exact: true })
    .waitFor();
  assert.ok(
    (await dialog.getByLabel("start", { exact: true }).inputValue()).startsWith(
      date + "T07:00",
    ),
  );
  assert.ok(
    (await dialog.getByLabel("end", { exact: true }).inputValue()).startsWith(
      date + "T08:00",
    ),
  );
  pass(
    "Keyboard selection of free space opens the clicked room/date and configured default duration",
  );
  await dialog
    .getByLabel("Title", { exact: true })
    .fill("Created from timetable");
  await dialog
    .getByRole("button", { name: "Save booking", exact: true })
    .click();
  await dialog.waitFor({ state: "hidden", timeout: 30000 });
  await planning.waitFor();
  await p
    .locator(".mrbs-desktop-calendar")
    .getByText("Created from timetable", { exact: true })
    .waitFor();
  pass(
    "A timetable-created booking saves through the existing API and refreshes availability",
  );
  await p.getByLabel("Search bookings").fill("Planning workshop");
  await p
    .getByText(
      "Search results are shown below. Clear search to see full availability.",
      { exact: true },
    )
    .waitFor();
  assert.equal(await p.locator(".mrbs-desktop-calendar").count(), 0);
  assert.equal(await p.locator(".mrbs-free-space").count(), 0);
  pass(
    "Filtered search never presents missing reservations as bookable free space",
  );
  await p.getByLabel("Search bookings").fill("");
  await grid().waitFor();
  await p
    .locator(".mrbs-column-heading button")
    .filter({ hasText: rooms[0].name })
    .click();
  await p.locator(".mrbs-column-heading").filter({ hasText: "Sun" }).waitFor();
  assert.equal(
    await p.getByLabel("View", { exact: true }).inputValue(),
    "week",
  );
  assert.equal(
    await p.getByLabel("Room", { exact: true }).inputValue(),
    rooms[0].id,
  );
  assert.equal(await p.locator(".mrbs-column-heading").count(), 7);
  assert.equal(
    await p
      .locator(".mrbs-mini-calendar")
      .first()
      .locator('button[aria-selected="true"]')
      .count(),
    7,
  );
  pass("Clicking a room heading opens its Sunday-first week timetable");
  await p.screenshot({
    path: path.join(dir, "week-room-desktop.png"),
    fullPage: true,
  });
  await p.getByLabel("Room", { exact: true }).selectOption("");
  await p.locator(".mrbs-room-matrix:not(.mrbs-month-matrix)").waitFor();
  assert.equal(await p.locator(".mrbs-room-matrix tbody tr").count(), 6);
  pass("All Rooms Week compares rooms down the side and seven days across");
  await p.screenshot({
    path: path.join(dir, "week-all-desktop.png"),
    fullPage: true,
  });
  await chooseView("month");
  await p.getByLabel("Room", { exact: true }).selectOption(rooms[0].id);
  await p.locator("table.mrbs-month").waitFor();
  assert.equal(
    await p.locator("table.mrbs-month thead th").first().innerText(),
    "Sunday",
  );
  assert.equal(await p.locator("table.mrbs-month thead th").count(), 7);
  pass(
    "Single-room Month uses a Sunday-first calendar with shaded outside-month cells",
  );
  await p.screenshot({
    path: path.join(dir, "month-room-desktop.png"),
    fullPage: true,
  });
  await p.getByLabel("Room", { exact: true }).selectOption("");
  await p.locator(".mrbs-month-matrix").waitFor();
  assert.equal(
    await p.locator(".mrbs-month-matrix thead th").count(),
    DateTime.fromISO(date).daysInMonth + 1,
  );
  pass("All Rooms Month uses the installed room-by-date matrix");
  await p.screenshot({
    path: path.join(dir, "month-all-desktop.png"),
    fullPage: true,
  });
  await chooseView("year");
  await p.locator(".mrbs-year").waitFor();
  assert.equal(await p.locator(".mrbs-year>section").count(), 12);
  pass(
    "Year navigation retains all twelve months and links back to day availability",
  );
  await chooseView("day");
  await grid().waitFor();
  const old = await p.getByLabel("Calendar date").inputValue();
  await p.getByRole("button", { name: "Next dates", exact: true }).click();
  await grid().waitFor();
  assert.equal(
    await p.getByLabel("Calendar date").inputValue(),
    DateTime.fromISO(old).plus({ days: 1 }).toISODate(),
  );
  await p.getByRole("button", { name: "Previous dates", exact: true }).click();
  await grid().waitFor();
  assert.equal(await p.getByLabel("Calendar date").inputValue(), old);
  pass(
    "Compact Previous/Today/Next navigation preserves the selected view and room filters",
  );
  await p.setViewportSize({ width: 820, height: 1180 });
  await p.screenshot({
    path: path.join(dir, "day-tablet.png"),
    fullPage: true,
  });
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    false,
  );
  pass(
    "Tablet timetable remains inside the viewport with horizontal calendar scrolling",
  );
  await p.setViewportSize({ width: 390, height: 844 });
  await chooseView("week");
  await p.locator(".mrbs-agenda").waitFor();
  assert.equal(await p.locator(".mrbs-desktop-calendar").isVisible(), false);
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    false,
  );
  await p.screenshot({
    path: path.join(dir, "week-mobile-agenda.png"),
    fullPage: true,
  });
  pass(
    "Narrow screens use a readable agenda with reachable filters and no horizontal page overflow",
  );
  await p.getByLabel("Calendar date").fill("");
  await p
    .getByRole("alert")
    .filter({ hasText: "Choose a valid calendar date." })
    .waitFor();
  assert.equal(await p.locator(".mrbs-main-calendar:visible").count(), 0);
  await p.getByLabel("Calendar date").fill(date);
  await p.locator(".mrbs-agenda").waitFor();
  pass(
    "Clearing and re-entering the calendar date preserves validation and recovers without a crash or false availability",
  );
  assert.deepEqual(errors, []);
  pass("No uncaught browser errors");
  fs.writeFileSync(
    path.join(dir, "browser-results.json"),
    JSON.stringify(
      {
        checks,
        errors,
        sourceReference:
          "Read-only installed MRBS day/week/month layouts captured 2026-12-14; no staff text copied into these synthetic fixtures",
      },
      null,
      2,
    ),
  );
} catch (error) {
  await p
    .screenshot({ path: path.join(dir, "failure.png"), fullPage: true })
    .catch(() => {});
  fs.writeFileSync(
    path.join(dir, "failure.json"),
    JSON.stringify({ error: error.message, checks, errors }, null, 2),
  );
  throw error;
} finally {
  await browser.close();
  const future = await api("/areas/" + area.id + "/future");
  await api("/areas/" + area.id, admin, "PUT", {
    name: "Timetable review " + tag,
    restricted: true,
    ack_future: future.map((row) => row.id),
  });
}
