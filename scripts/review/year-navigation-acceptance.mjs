import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";
assert.equal(process.env.DB_NAME, "company_intranet_year_review");
assert.equal(process.env.DB_HOST, "127.0.0.1");
assert.equal(process.env.DB_PORT, "3317");
const testedCommit = execFileSync(
  "git",
  ["-C", "../year-settings", "rev-parse", "HEAD"],
  { encoding: "utf8" },
).trim();
execFileSync("git", [
  "-C",
  "../year-settings",
  "merge-base",
  "--is-ancestor",
  "83d84db2d62d6f9fdc8f0292b5ee6e343e85601a",
  "HEAD",
]);
execFileSync("git", [
  "-C",
  "../year-settings",
  "diff",
  "--exit-code",
  "83d84db",
  "HEAD",
  "--",
  "src",
]);
const require = createRequire(
  new URL("../../backend/package.json", import.meta.url),
);
const { query, pool } = require("./src/database/connection"),
  bcrypt = require("bcryptjs");
const base = "http://127.0.0.1:5199",
  apiRoot = "http://127.0.0.1:3197/api",
  dir = path.resolve("tmp/year-navigation-acceptance");
fs.mkdirSync(dir + "/browser-temp", { recursive: true });
process.env.TEMP = process.env.TMP = dir + "/browser-temp";
const checks = [],
  errors = [],
  requests = [],
  actors = [],
  areas = [],
  rooms = [];
let admin,
  original,
  browser,
  page,
  cleanup = false;
const pass = (message) => {
  checks.push(message);
  console.log("PASS", message);
};
async function api(route, method = "GET", body) {
  const response = await fetch(apiRoot + route, {
    method,
    headers: {
      Authorization: "Bearer " + admin.token,
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const value = await response.json();
  assert.ok(
    response.ok && value.success,
    JSON.stringify({ route, status: response.status, message: value.message }),
  );
  return value.data;
}
async function settings(patch) {
  const { revision, ...options } = await api("/booking/calendar/configuration");
  const { revision: ignored, ...changes } = patch;
  return api("/booking/calendar/configuration", "PUT", {
    revision,
    options: { ...options, ...changes },
  });
}
async function area(name, policy = {}) {
  const value = await api("/booking/areas", "POST", {
    name: "Navigation " + name,
    site: "Local Year navigation",
    policy: {
      open: "08:00",
      close: "17:00",
      slotMinutes: 30,
      weekdays: [0, 1, 2, 3, 4, 5, 6],
      minAdvanceMinutes: null,
      maxAdvanceDays: null,
      minCancelMinutes: null,
      maxCancelDays: null,
      maxDurationMinutes: null,
      ...policy,
    },
  });
  areas.push(value);
  return value;
}
async function room(area, name, policy = {}) {
  const value = await api("/booking/rooms", "POST", {
    area_id: area.id,
    name,
    policy,
  });
  rooms.push(value);
  return value;
}
async function ready() {
  await page.waitForFunction(
    () =>
      document.querySelector("[data-calendar-view]") &&
      !document.querySelector('[aria-busy="true"]'),
  );
}
const view = () => page.getByLabel("View", { exact: true });
const year = () =>
  page.locator('select[aria-label="View"] option[value="year"]');
async function refresh() {
  await page
    .getByRole("button", { name: "Refresh availability", exact: true })
    .click();
  await ready();
}
async function location(areaId, roomId, date = "2030-01-15") {
  await page.getByLabel("Site / area", { exact: true }).selectOption(areaId);
  await page.getByLabel("Room", { exact: true }).selectOption(roomId);
  await page.getByLabel("Calendar date", { exact: true }).fill(date);
  await ready();
}
try {
  const id = randomUUID(),
    email = id + "@example.invalid",
    password = "synthetic-local-navigation-review";
  await query(
    "INSERT INTO users(id,email,name,password,role,status)VALUES(?,?,?,?,?,?)",
    [
      id,
      email,
      "Navigation review admin",
      await bcrypt.hash(password, 4),
      "admin",
      "active",
    ],
  );
  actors.push(id);
  const login = await fetch(apiRoot + "/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  }).then((value) => value.json());
  assert.ok(login.success);
  admin = { id, token: login.data.token };
  original = await api("/booking/calendar/configuration");
  const mixed = await area("Mixed"),
    other = await area("Other"),
    nightArea = await area("Night", {
      open: "21:00",
      close: "01:40",
      slotMinutes: 20,
    });
  const low = await room(mixed, "Navigation Four periods", {
      periods: [
        { name: "Assembly" },
        { name: "Workshop" },
        { name: "Review" },
        { name: "Wrap-up" },
      ],
    }),
    high = await room(mixed, "Navigation Eighteen slots"),
    otherHigh = await room(other, "Navigation Other high"),
    night = await room(nightArea, "Navigation Overnight");
  await api("/booking/reservations", "POST", {
    room_id: low.id,
    title: "Navigation saved Year",
    start: "2030-01-15T12:01",
    end: "2030-01-15T12:02",
  });
  await settings({
    defaultView: "day",
    defaultAreaId: mixed.id,
    defaultRoomId: low.id,
    defaultViewAll: false,
    rememberSelection: false,
    hiddenDays: [],
    maxSlotsForYearView: 4,
    showMiniCalendars: false,
    refreshSeconds: 0,
    forceResolution: false,
    yearStartMonth: 1,
  });
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (response) => {
    const url = new URL(response.url());
    if (url.pathname === "/api/booking/reservations")
      requests.push({
        start: url.searchParams.get("start_date"),
        end: url.searchParams.get("end_date"),
        room: url.searchParams.get("room"),
        mine: url.searchParams.get("mine"),
        filterStatus: url.searchParams.get("status"),
        status: response.status(),
      });
  });
  await page.goto(base + "/vite.svg");
  await page.evaluate(
    (token) => localStorage.setItem("auth_token", token),
    admin.token,
  );
  await page.goto(base + "/boardrooms");
  await ready();
  assert.equal(await view().inputValue(), "day");
  assert.equal(await year().count(), 1);
  assert.equal(await page.locator(".mrbs-year-nav").count(), 1);
  assert.equal(
    await page
      .getByLabel("Room", { exact: true })
      .locator(`option[value="${high.id}"]`)
      .count(),
    1,
  );
  pass(
    "Selected four-period room offers Year despite high-slot rooms in its area and another area",
  );
  await location(mixed.id, high.id);
  assert.equal(await year().count(), 0);
  assert.equal(await page.locator(".mrbs-year-nav").count(), 0);
  pass(
    "Above-threshold selected room hides optional Year in outer selector and calendar navigation",
  );
  await location(mixed.id, "");
  assert.equal(await year().count(), 0);
  pass(
    "All rooms in a mixed-slot area do not offer Year when one room exceeds the threshold",
  );
  await location(mixed.id, low.id);
  await settings({ maxSlotsForYearView: 0 });
  await refresh();
  assert.equal(await year().count(), 0);
  assert.equal(await page.locator(".mrbs-year-nav").count(), 0);
  pass(
    "Zero threshold hides optional Year even for an eligible four-period room",
  );
  await settings({ maxSlotsForYearView: 4 });
  await refresh();
  await view().selectOption("year");
  await ready();
  await settings({ maxSlotsForYearView: 0 });
  await refresh();
  assert.equal(await view().inputValue(), "year");
  assert.equal(await year().count(), 1);
  assert.equal(await page.locator(".mrbs-year-nav").count(), 0);
  assert.equal(await page.locator('[data-year-layout="single"]').count(), 1);
  pass(
    "Current Year selection remains visible and renders after its optional navigation is disabled",
  );
  await settings({
    defaultView: "year",
    defaultRoomId: high.id,
    rememberSelection: false,
  });
  await page.reload();
  await ready();
  assert.equal(await view().inputValue(), "year");
  assert.equal(
    await page.getByLabel("Room", { exact: true }).inputValue(),
    high.id,
  );
  assert.equal(await page.locator(".mrbs-year-nav").count(), 0);
  pass(
    "Configured Year above the threshold survives reload while its shortcut stays hidden",
  );
  await settings({
    defaultView: "day",
    defaultRoomId: high.id,
    rememberSelection: true,
  });
  await api("/booking/calendar/selection", "PUT", {
    areaId: mixed.id,
    roomId: low.id,
    view: "year",
    date: "2030-01-15",
  });
  await page.reload();
  await ready();
  assert.equal(await view().inputValue(), "year");
  assert.equal(
    await page.getByLabel("Room", { exact: true }).inputValue(),
    low.id,
  );
  assert.equal(
    await page.getByLabel("Calendar date", { exact: true }).inputValue(),
    "2030-01-15",
  );
  pass(
    "Owner-persisted Year/date/room override defaults after reload despite zero threshold",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await view().inputValue(), "year");
  assert.equal(await page.locator(".mrbs-year-nav:visible").count(), 0);
  assert.equal(await page.locator(".mrbs-agenda:visible").count(), 1);
  assert.ok(
    (await page.locator(".mrbs-agenda:visible").innerText()).includes(
      "Navigation saved Year",
    ),
  );
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth + 1,
    ),
    false,
  );
  await page.screenshot({
    path: dir + "/saved-year-phone.png",
    fullPage: true,
  });
  pass(
    "Phone retains saved Year in its compact agenda without offering a Year shortcut or page overflow",
  );
  await settings({ maxSlotsForYearView: 4 });
  await refresh();
  await view().selectOption("day");
  await ready();
  assert.equal(await year().count(), 1);
  assert.equal(
    await year().evaluate((value) => getComputedStyle(value).display),
    "none",
  );
  pass(
    "Phone hides optional Year in the outer native select when a different timescale is active",
  );
  await settings({ maxSlotsForYearView: 0 });
  await refresh();
  await page.getByRole("button", { name: "My Bookings", exact: true }).click();
  await page.getByLabel("Status", { exact: true }).waitFor();
  assert.deepEqual(
    await view()
      .locator("option")
      .evaluateAll((options) => options.map((option) => option.value)),
    ["day", "week", "month", "year"],
  );
  assert.notEqual(
    await year().evaluate((value) => getComputedStyle(value).display),
    "none",
  );
  await view().selectOption("year");
  await page.getByLabel("Status", { exact: true }).selectOption("approved");
  await page.getByRole("button", { name: "Next dates", exact: true }).click();
  assert.equal(
    await page.getByLabel("Calendar date", { exact: true }).inputValue(),
    "2031-01-01",
  );
  await page.waitForFunction(
    () => !document.querySelector('[aria-busy="true"]'),
  );
  assert.ok(
    requests.some(
      (value) =>
        value.mine === "true" &&
        value.filterStatus === "approved" &&
        value.start === "2031-01-01" &&
        value.status === 200,
    ),
  );
  pass(
    "My Bookings retains all timescales, status filtering and date navigation independently of Year availability limits",
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await settings({
    rememberSelection: false,
    forceResolution: true,
    newAreaPolicy: { slotMinutes: 20 },
    defaultView: "year",
    defaultAreaId: nightArea.id,
    defaultRoomId: night.id,
  });
  const effective = (await api("/booking/rooms")).find(
    (value) => value.id === night.id,
  );
  assert.equal(effective.policy._closingDayOffset, 1);
  const tail = await api("/booking/reservations", "POST", {
    room_id: night.id,
    title: "Year final operating tail",
    start: "2031-01-01T01:00",
    end: "2031-01-01T01:20",
  });
  await page.goto(base + "/boardrooms");
  await ready();
  await location(nightArea.id, night.id, "2030-12-31");
  const final = page.locator('[data-year-day="2030-12-31"]');
  assert.ok(
    (await final.getAttribute("aria-label")).includes(
      "Year final operating tail",
    ),
  );
  assert.ok(
    requests.some(
      (value) =>
        value.room === night.id &&
        value.start === "2030-01-01" &&
        value.end === "2031-01-02" &&
        value.status === 200,
    ),
  );
  const unextended = await api(
    "/booking/reservations?" +
      new URLSearchParams({
        room: night.id,
        start_date: "2030-01-01",
        end_date: "2031-01-01",
      }),
  );
  assert.ok(!unextended.some((value) => value.id === tail.id));
  await page.screenshot({
    path: dir + "/overnight-year-tail.png",
    fullPage: true,
  });
  pass(
    "Effective next-day closing extends the Year query through January2 and includes the final December31 operating tail",
  );
  assert.deepEqual(errors, []);
  pass("No uncaught exceptions in the integrated workspace");
} catch (error) {
  if (page) {
    await page
      .screenshot({ path: dir + "/failure.png", fullPage: true })
      .catch(() => {});
    fs.writeFileSync(
      dir + "/failure-visible.txt",
      await page
        .locator("body")
        .innerText()
        .catch(() => "Page unavailable"),
    );
  }
  errors.push(error.message);
  throw error;
} finally {
  if (browser) await browser.close();
  try {
    if (original && admin) await settings(original);
    for (const id of actors)
      await query("UPDATE users SET status='inactive' WHERE id=?", [id]);
    for (const room of rooms)
      await query("UPDATE booking_rooms SET restricted=1 WHERE id=?", [
        room.id,
      ]);
    for (const area of areas)
      await query("UPDATE booking_areas SET restricted=1 WHERE id=?", [
        area.id,
      ]);
    cleanup = true;
  } finally {
    await pool.end();
    fs.writeFileSync(
      dir + "/results.json",
      JSON.stringify(
        {
          testedCommit,
          api: "Unchanged local API3197 from isolated Year review",
          checks,
          errors,
          cleanup,
          requests,
          scope:
            "Actual SPA with current/configured/owner-saved Year selections; incoming calendar URLs remain unqualified.",
        },
        null,
        2,
      ) + "\n",
    );
  }
}
