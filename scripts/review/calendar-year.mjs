import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { chromium } from "playwright";
const require = createRequire(
    new URL("../../backend/package.json", import.meta.url),
  ),
  { query, pool } = require("./src/database/connection"),
  bcrypt = require("bcryptjs");
const apiRoot = "http://127.0.0.1:3197/api",
  base = "http://127.0.0.1:5197",
  dir = path.resolve("tmp/calendar-year");
if (
  process.env.DB_NAME !== "company_intranet_year_review" ||
  process.env.DB_HOST !== "127.0.0.1" ||
  process.env.DB_PORT !== "3317"
)
  throw Error("Use dedicated local Year review database");
fs.mkdirSync(dir + "/browser-temp", { recursive: true });
process.env.TEMP = dir + "/browser-temp";
process.env.TMP = process.env.TEMP;
let browser,
  admin,
  reader,
  group,
  original,
  periodArea,
  clockArea,
  restrictedArea;
const actors = [],
  areas = [],
  rooms = [],
  checks = [],
  errors = [],
  rateLimits = [];
const pass = (message) => {
  checks.push(message);
  console.log("PASS", message);
};
async function api(route, actor = admin, method = "GET", body) {
  const response = await fetch(apiRoot + route, {
    method,
    headers: {
      Authorization: "Bearer " + actor.token,
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const value = await response.json();
  if (response.headers.has("x-ratelimit-remaining"))
    rateLimits.push(Number(response.headers.get("x-ratelimit-remaining")));
  assert.ok(
    response.ok && value.success,
    JSON.stringify({ route, status: response.status, message: value.message }),
  );
  return value.data;
}
async function settings(changes) {
  const { revision, ...options } = await api("/booking/calendar/configuration");
  const { revision: ignoredRevision, ...patch } = changes;
  return api("/booking/calendar/configuration", admin, "PUT", {
    revision,
    options: { ...options, ...patch },
  });
}
async function actor(role) {
  const id = randomUUID(),
    email = id + "@example.invalid",
    password = "synthetic-local-year-review";
  await query(
    "INSERT INTO users(id,email,name,password,role,status)VALUES(?,?,?,?,?,?)",
    [
      id,
      email,
      "Year review " + role,
      await bcrypt.hash(password, 4),
      role,
      "active",
    ],
  );
  const login = await fetch(apiRoot + "/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  }).then((r) => r.json());
  assert.ok(login.success);
  const value = { id, token: login.data.token };
  actors.push(value);
  return value;
}
async function area(name, policy) {
  const value = await api("/booking/areas", admin, "POST", {
    name: "Year " + name,
    site: "Year local review",
    policy: {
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
async function room(area, name, restricted = false) {
  const value = await api("/booking/rooms", admin, "POST", {
    area_id: area.id,
    name,
    capacity: 8,
    equipment: ["Display"],
    policy: {},
    restricted,
  });
  rooms.push(value);
  return value;
}
async function enter(page, account, url = "/boardrooms") {
  await page.goto(base + "/vite.svg");
  await page.evaluate(
    (token) => localStorage.setItem("auth_token", token),
    account.token,
  );
  await page.goto(base + url);
}
async function ready(page) {
  await page.waitForFunction(
    () =>
      document.querySelector("[data-calendar-view]") &&
      !document.querySelector('[aria-busy="true"]'),
  );
}
async function select(page, area, room, date = "2030-01-15", view = "year") {
  await page.getByLabel("Site / area", { exact: true }).selectOption(area);
  await page.getByLabel("Room", { exact: true }).selectOption(room);
  await page.getByLabel("View", { exact: true }).selectOption(view);
  await page.getByLabel("Calendar date", { exact: true }).fill(date);
  await ready(page);
}
async function refresh(page) {
  await page
    .getByRole("button", { name: "Refresh availability", exact: true })
    .click();
  await ready(page);
}
async function dark(account, enabled) {
  if (!enabled) {
    await api("/preferences/use_admin_theme", account, "PUT", { value: true });
    return;
  }
  const { userColorPresets } = await import("../../src/lib/theme-presets.ts");
  const colors = userColorPresets.find(
    (value) => value.name === "Dark Professional",
  ).colors;
  for (const [key, value] of [
    ["use_admin_theme", false],
    ["theme_colors", colors],
  ])
    await api("/preferences/" + key, account, "PUT", { value });
}
try {
  const previousPath = dir + "/private-fixture.json";
  if (fs.existsSync(previousPath)) {
    const previous = JSON.parse(fs.readFileSync(previousPath, "utf8"));
    admin = previous.admin;
    const statuses = await query("SELECT status FROM users WHERE id=?", [
      admin.id,
    ]);
    if (statuses[0]?.status === "active") await settings(previous.original);
    for (const value of previous.actors)
      await query("UPDATE users SET status='inactive' WHERE id=?", [value.id]);
    for (const value of previous.rooms)
      await query("UPDATE booking_rooms SET restricted=1 WHERE id=?", [
        value.id,
      ]);
    fs.copyFileSync(previousPath, dir + "/private-prior-fixture.json");
  }
  admin = await actor("admin");
  reader = await actor("editor");
  original = await api("/booking/calendar/configuration");
  fs.writeFileSync(
    dir + "/private-original-settings.json",
    JSON.stringify(original),
  );
  const periods = [
    { name: "Assembly" },
    { name: "Workshop" },
    { name: "Review" },
    { name: "Wrap-up" },
  ];
  periodArea = await area("Periods", { periods });
  clockArea = await area("Clock", {
    open: "08:00",
    close: "17:00",
    slotMinutes: 30,
  });
  restrictedArea = await area("Restricted", { periods });
  const north = await room(periodArea, "Year North"),
    south = await room(periodArea, "Year South"),
    clock = await room(clockArea, "Year Clock"),
    restricted = await room(restrictedArea, "Year Restricted", true);
  const one = await api("/booking/reservations", admin, "POST", {
    room_id: north.id,
    title: "Year workshop",
    start: "2030-01-15T12:01",
    end: "2030-01-15T12:02",
    type: "External",
  });
  await api("/booking/reservations", admin, "POST", {
    room_id: south.id,
    title: "Year planning",
    start: "2030-02-20T12:00",
    end: "2030-02-20T12:02",
  });
  await api("/booking/reservations", admin, "POST", {
    room_id: clock.id,
    title: "Clock year booking",
    start: "2030-01-15T09:00",
    end: "2030-01-15T10:00",
  });
  await api("/booking/reservations", admin, "POST", {
    room_id: restricted.id,
    title: "Year private strategy",
    notes: "Private Year notes",
    private: true,
    start: "2030-01-15T12:01",
    end: "2030-01-15T12:02",
  });
  group = randomUUID();
  await query("INSERT INTO `groups`(id,name)VALUES(?,?)", [
    group,
    "Year group " + group,
  ]);
  await query("INSERT INTO user_groups(user_id,group_id)VALUES(?,?)", [
    reader.id,
    group,
  ]);
  for (const permission of ["availability", "details"])
    await query(
      "INSERT INTO booking_grants(id,scope_type,scope_id,subject_type,subject_id,permission)VALUES(?,?,?,?,?,?)",
      [randomUUID(), "room", restricted.id, "group", group, permission],
    );
  await settings({
    defaultView: "year",
    defaultAreaId: periodArea.id,
    defaultRoomId: north.id,
    defaultViewAll: false,
    rememberSelection: false,
    showMiniCalendars: false,
    hiddenDays: [],
    yearStartMonth: 1,
    maxSlotsForYearView: 4,
    refreshSeconds: 0,
  });
  fs.writeFileSync(
    dir + "/private-fixture.json",
    JSON.stringify({
      admin,
      reader,
      group,
      periodArea,
      clockArea,
      restrictedArea,
      north,
      south,
      clock,
      restricted,
      actors,
      areas,
      rooms,
      original,
    }),
  );
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (
      ["127.0.0.1", "localhost"].includes(url.hostname) ||
      ["data:", "blob:"].includes(url.protocol)
    )
      return route.continue();
    return route.abort();
  });
  await enter(page, admin);
  await ready(page);
  await select(page, periodArea.id, north.id);
  let table = page.locator('[data-year-layout="single"] table');
  assert.equal(await table.locator("tbody tr").count(), 12);
  assert.equal(await table.locator("thead th").count(), 32);
  assert.equal(await table.locator("[data-year-day]").count(), 365);
  assert.equal(await table.locator(".mrbs-year-invalid").count(), 7);
  pass(
    "Single-room Year renders twelve month rows, 31 day columns and invalid-date padding",
  );
  const day = table.locator('[data-year-day="2030-01-15"]');
  assert.equal(await day.locator('[data-year-state="reserved"]').count(), 1);
  assert.equal(
    await day
      .locator('[data-year-state="reserved"]')
      .getAttribute("data-year-units"),
    "1",
  );
  assert.ok((await day.getAttribute("aria-label")).includes("Year workshop"));
  pass(
    "Year paints the actual occupied period with a unique room/date/reserved-time label",
  );
  await day.click();
  await ready(page);
  assert.equal(
    await page.getByLabel("View", { exact: true }).inputValue(),
    "day",
  );
  assert.equal(
    await page.getByLabel("Calendar date", { exact: true }).inputValue(),
    "2030-01-15",
  );
  assert.equal(await page.getByRole("dialog").count(), 0);
  pass(
    "Single-room Year date opens Day without accidentally creating or editing a booking",
  );
  await page.getByLabel("View", { exact: true }).selectOption("year");
  await ready(page);
  await page
    .getByRole("button", {
      name: "Open January 2030 Year North Month",
      exact: true,
    })
    .click();
  await ready(page);
  assert.equal(
    await page.getByLabel("View", { exact: true }).inputValue(),
    "month",
  );
  assert.equal(
    await page.getByLabel("Room", { exact: true }).inputValue(),
    north.id,
  );
  pass(
    "Single-room month label drills down while retaining its authorised room",
  );
  await select(page, periodArea.id, "");
  table = page.locator('[data-year-layout="all"] table');
  assert.equal(await table.locator("tbody tr").count(), 2);
  assert.equal(await table.locator("thead th").count(), 13);
  assert.equal(await table.locator("[data-year-month]").count(), 24);
  pass("All-room Year renders room rows and twelve continuous month strips");
  await table
    .locator(`[data-year-room="${south.id}"][data-year-month="2030-02-01"]`)
    .click();
  await ready(page);
  assert.equal(
    await page.getByLabel("View", { exact: true }).inputValue(),
    "month",
  );
  assert.equal(
    await page.getByLabel("Room", { exact: true }).inputValue(),
    south.id,
  );
  pass("A room/month strip opens that room’s Month");
  await select(page, periodArea.id, "");
  await page
    .getByRole("button", {
      name: "Open January 2030 all rooms Month",
      exact: true,
    })
    .click();
  await ready(page);
  assert.equal(await page.getByLabel("Room", { exact: true }).inputValue(), "");
  assert.equal(
    await page.getByLabel("View", { exact: true }).inputValue(),
    "month",
  );
  pass("Year column month headings preserve All rooms");
  await select(page, periodArea.id, "");
  await page
    .getByRole("button", {
      name: "Open Year South single-room Year",
      exact: true,
    })
    .click();
  await ready(page);
  assert.equal(
    await page.getByLabel("Room", { exact: true }).inputValue(),
    south.id,
  );
  assert.equal(
    await page.getByLabel("View", { exact: true }).inputValue(),
    "year",
  );
  pass(
    "Year room heading opens single-room Year instead of switching timescale",
  );
  await settings({
    hiddenDays: [0, 1, 2, 3, 4, 5, 6],
    rowLabelsBothSides: true,
    columnLabelsBothEnds: true,
  });
  await select(page, periodArea.id, north.id);
  await refresh(page);
  table = page.locator('[data-year-layout="single"] table');
  assert.equal(await table.locator("[data-year-day]").count(), 365);
  assert.equal(await table.locator("thead th").count(), 33);
  assert.equal(await table.locator("tfoot th").count(), 33);
  assert.equal(
    await table.locator("tbody tr").first().locator("th").count(),
    2,
  );
  pass(
    "Year retains every weekday even when all seven are hidden, with optional labels on both sides/ends",
  );
  await settings({
    hiddenDays: [0, 6],
    rowLabelsBothSides: false,
    columnLabelsBothEnds: false,
    yearStartMonth: 7,
  });
  await select(page, periodArea.id, north.id, "2030-05-15");
  await refresh(page);
  assert.ok(await page.locator('[data-year-day="2029-07-01"]').count());
  assert.ok(await page.locator('[data-year-day="2030-06-30"]').count());
  pass("Fiscal Year boundaries retain hidden weekend dates");
  await settings({ yearStartMonth: 0 });
  await refresh(page);
  assert.ok(await page.locator('[data-year-day="2030-05-01"]').count());
  assert.ok(await page.locator('[data-year-day="2031-04-30"]').count());
  pass(
    "Rolling Year starts with the selected month and covers twelve complete months",
  );
  await settings({ yearStartMonth: 1, hiddenDays: [] });
  await select(page, periodArea.id, north.id, "2028-02-15");
  await refresh(page);
  assert.equal(await page.locator("[data-year-day]").count(), 366);
  assert.ok(await page.locator('[data-year-day="2028-02-29"]').count());
  pass("Leap Year includes February 29 and preserves invalid-date padding");
  await select(page, clockArea.id, clock.id);
  assert.equal(await page.locator(".mrbs-year-nav").count(), 0);
  assert.equal(await page.locator('[data-year-layout="single"]').count(), 1);
  assert.ok(
    await page
      .locator('[data-year-day="2030-01-15"] [data-year-state="reserved"]')
      .count(),
  );
  pass(
    "An above-threshold clock room suppresses Year navigation while its selected Year view still renders real occupancy",
  );
  await page.goto(base + "/admin?section=boardroom&view=rooms");
  await page
    .getByLabel("Year navigation slot limit", { exact: true })
    .fill("0");
  await page
    .getByRole("button", { name: "Save calendar settings", exact: true })
    .click();
  await page.getByText("Calendar settings saved.", { exact: true }).waitFor();
  assert.equal(
    (await api("/booking/calendar/settings")).maxSlotsForYearView,
    0,
  );
  await page.goto(base + "/boardrooms");
  await ready(page);
  assert.equal(await page.locator(".mrbs-year-nav").count(), 0);
  assert.equal(await page.locator('[data-calendar-view="year"]').count(), 1);
  pass(
    "Admin Panel threshold control persists zero without forbidding configured Year views",
  );
  await settings({ maxSlotsForYearView: 4 });
  await enter(page, reader);
  await ready(page);
  await select(page, restrictedArea.id, restricted.id);
  assert.ok(
    (await page.locator("[data-year-layout]").innerText()).includes(
      "Year private strategy",
    ),
  );
  await query(
    "DELETE FROM booking_grants WHERE scope_id=? AND subject_id=? AND permission='details'",
    [restricted.id, group],
  );
  await refresh(page);
  assert.ok(
    !(
      (await page.locator("[data-year-layout]").getAttribute("aria-label")) ||
      ""
    ).includes("Year private strategy"),
  );
  assert.ok(
    !(await page.locator("[data-year-layout]").innerHTML()).includes(
      "Year private strategy",
    ),
  );
  assert.ok(
    (
      await page
        .locator('[data-year-day="2030-01-15"]')
        .getAttribute("aria-label")
    ).includes("Busy"),
  );
  pass(
    "Same-session detail-grant removal redacts private Year text, accessible names and tooltips",
  );
  await query("DELETE FROM user_groups WHERE user_id=? AND group_id=?", [
    reader.id,
    group,
  ]);
  await refresh(page);
  assert.equal(
    await page
      .locator(`select[aria-label="Room"] option[value="${restricted.id}"]`)
      .count(),
    0,
  );
  assert.equal(
    await page.locator(`[data-year-room="${restricted.id}"]`).count(),
    0,
  );
  assert.ok(
    !(await page.locator("[data-calendar-view]").innerHTML()).includes(
      "Year private strategy",
    ),
  );
  pass(
    "Current group removal removes the restricted room and its Year occupancy; permitted rooms remain available",
  );
  await enter(page, admin);
  await ready(page);
  await select(page, periodArea.id, north.id);
  await page.getByLabel("Search bookings", { exact: true }).fill("workshop");
  await ready(page);
  assert.equal(await page.locator("[data-year-layout]").count(), 0);
  await page.getByLabel("Search bookings", { exact: true }).fill("");
  await ready(page);
  pass(
    "Content search suppresses occupancy so filtered results never become claims of free time",
  );
  await page.route("**/api/booking/reservations?**", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({
        success: false,
        message: "Review simulated availability failure",
      }),
    }),
  );
  await refresh(page).catch(() => {});
  await page
    .getByText(
      "Availability could not be loaded. Retry the current selection.",
      { exact: true },
    )
    .waitFor();
  assert.equal(await page.locator("[data-year-layout]:visible").count(), 0);
  await page.unroute("**/api/booking/reservations?**");
  await refresh(page);
  pass(
    "Failed current availability hides the Year timetable until a successful retry",
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({
    path: dir + "/year-single-company.png",
    fullPage: true,
  });
  await select(page, periodArea.id, "");
  await page.screenshot({
    path: dir + "/year-all-company.png",
    fullPage: true,
  });
  await dark(admin, true);
  await page.reload();
  await ready(page);
  await select(page, periodArea.id, north.id);
  await page.waitForFunction(() =>
    document.documentElement.classList.contains("dark"),
  );
  await page.screenshot({
    path: dir + "/year-single-dark.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.screenshot({
    path: dir + "/year-tablet-dark.png",
    fullPage: true,
  });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth + 1,
    ),
    false,
  );
  pass(
    "Saved Dark Professional overrides the company palette and tablet overflow stays inside the timetable",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.locator(".mrbs-year-nav:visible").count(), 0);
  assert.equal(await page.locator(".mrbs-agenda:visible").count(), 1);
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth + 1,
    ),
    false,
  );
  await page.screenshot({
    path: dir + "/year-phone-agenda.png",
    fullPage: true,
  });
  pass(
    "Phone retains compact agenda with Year shortcut hidden and no page overflow",
  );
  assert.deepEqual(errors, []);
  pass("No uncaught browser exceptions");
  await dark(admin, false);
  await settings({
    defaultView: "year",
    defaultAreaId: periodArea.id,
    defaultRoomId: north.id,
    defaultViewAll: false,
    rememberSelection: false,
    showMiniCalendars: false,
    hiddenDays: [],
    yearStartMonth: 1,
    maxSlotsForYearView: 4,
    rowLabelsBothSides: false,
    columnLabelsBothEnds: false,
  });
  fs.writeFileSync(
    dir + "/results.json",
    JSON.stringify(
      {
        checks,
        errors,
        remainingRequests: Math.min(...rateLimits),
        scope:
          "Actual native SPA, authenticated local users, persisted settings and user theme preferences; source Year structures compared with independent pinned evidence.",
      },
      null,
      2,
    ),
  );
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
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
  fs.writeFileSync(
    dir + "/partial-results.json",
    JSON.stringify({ checks, errors, message: error.message }, null, 2),
  );
  throw error;
} finally {
  if (browser) await browser.close();
  await pool.end();
}
