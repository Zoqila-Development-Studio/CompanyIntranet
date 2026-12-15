import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import { DateTime } from "luxon";
const require = createRequire(
    new URL("../../backend/package.json", import.meta.url),
  ),
  { pool } = require("./src/database/connection"),
  bcrypt = require("bcryptjs");
const root = process.env.REVIEW_API || "http://127.0.0.1:3188/api",
  base = process.env.REVIEW_URL || "http://127.0.0.1:5188",
  dir = path.resolve(process.env.REVIEW_OUTPUT || "tmp/calendar-settings");
if (
  ![
    "company_intranet_phase_review",
    "company_intranet_integration_review",
  ].includes(process.env.DB_NAME) ||
  process.env.DB_PORT !== "3317" ||
  !["localhost", "127.0.0.1"].includes(process.env.DB_HOST) ||
  ![root, base].every((u) =>
    ["localhost", "127.0.0.1"].includes(new URL(u).hostname),
  ) ||
  !dir.startsWith(path.resolve("tmp") + path.sep)
)
  throw Error("Use isolated local review services and keep artifacts in tmp");
fs.mkdirSync(dir, { recursive: true });
fs.mkdirSync(dir + "/browser-temp", { recursive: true });
process.env.TEMP = dir + "/browser-temp";
process.env.TMP = process.env.TEMP;
const actors = [],
  checks = [],
  errors = [],
  tag = randomUUID().slice(0, 8),
  password = "synthetic-calendar-settings-review";
let b, p, original, area, room, secondRoom;
const log = (s) => {
  checks.push(s);
  console.log("PASS", s);
};
async function call(route, actor, method = "GET", body) {
  const r = await fetch(root + route, {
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
const api = (route, actor, method, body) =>
  call("/booking" + route, actor, method, body);
async function login(actor) {
  const r = await fetch(root + "/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: actor.email, password }),
  });
  const x = await r.json();
  assert.ok(x.success, x.message);
  assert.equal(
    x.data.user.id,
    actor.id,
    "API and guarded database must refer to the same persisted actor",
  );
  return { ...actor, token: x.data.token };
}
async function settings(admin, changes) {
  const { revision, ...options } = await api("/calendar/configuration", admin);
  return api("/calendar/configuration", admin, "PUT", {
    revision,
    options: { ...options, ...changes },
  });
}
async function enter(page, actor) {
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base);
  await page.evaluate(
    (t) => localStorage.setItem("auth_token", t),
    actor.token,
  );
  await page.goto(base + "/boardrooms");
  await page
    .getByLabel("Site / area")
    .locator(`option[value="${area.id}"]`)
    .waitFor({ state: "attached" });
  await page.waitForFunction(
    () =>
      !!document.querySelector("[data-calendar-view]") &&
      !document.querySelector('[aria-busy="true"]'),
  );
}
async function settle(page) {
  await page.waitForFunction(
    () =>
      !!document.querySelector("[data-calendar-view]") &&
      !document.querySelector('[aria-busy="true"]'),
  );
}
async function acknowledged(actor, view, date) {
  for (let n = 0; n < 100; n++) {
    const value = await api("/calendar/selection", actor);
    if (value?.view === view && value.date === date) return value;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw Error("Calendar preference write was not acknowledged");
}
try {
  for (const role of ["admin", "user", "editor"]) {
    const actor = {
      id: randomUUID(),
      email: `calendar_${tag}_${role}@example.invalid`,
      role,
    };
    await pool.query(
      "INSERT INTO users(id,email,name,password,role,status) VALUES(?,?,?,?,?,'active')",
      [
        actor.id,
        actor.email,
        "Calendar " + role + " " + tag,
        await bcrypt.hash(password, 4),
        role,
      ],
    );
    actors.push(await login(actor));
  }
  const [admin, user, editor] = actors;
  original = await api("/calendar/configuration", admin);
  area = await api("/areas", admin, "POST", {
    name: "Calendar preferences " + tag,
    site: "Local review",
    policy: {
      open: "07:00",
      close: "18:00",
      slotMinutes: 30,
      forceSlots: true,
      maxAdvanceDays: 3660,
    },
  });
  area.name = "Calendar preferences " + tag;
  room = await api("/rooms", admin, "POST", {
    name: "Calendar first " + tag,
    area_id: area.id,
    capacity: 8,
  });
  secondRoom = await api("/rooms", admin, "POST", {
    name: "Calendar second " + tag,
    area_id: area.id,
  });
  fs.writeFileSync(
    dir + "/fixture.json",
    JSON.stringify(
      {
        actors: actors.map(({ id, role }) => ({ id, role })),
        area,
        room,
        secondRoom,
      },
      null,
      2,
    ),
  );
  await api("/reservations", admin, "POST", {
    room_id: room.id,
    title: "Private hidden day " + tag,
    private: true,
    start: "2027-03-10T13:00",
    end: "2027-03-10T14:30",
  });
  await settings(admin, {
    defaultAreaId: area.id,
    defaultRoomId: room.id,
    defaultView: "week",
    defaultViewAll: false,
    rememberSelection: true,
    weekStartsOn: 1,
    hiddenDays: [0, 6],
    yearStartMonth: 4,
    showWeekNumbers: true,
    miniCalendarWeekNumbers: true,
    showMiniCalendars: true,
    miniCalendarsAbove: true,
    showTimezone: true,
    showTimeline: true,
    refreshSeconds: 0,
  });
  b = await chromium.launch();
  const context = await b.newContext({
    viewport: { width: 1440, height: 1050 },
    locale: "en-GB",
  });
  p = await context.newPage();
  await p.clock.setFixedTime(new Date("2027-03-08T08:15:00Z"));
  await enter(p, user);
  assert.equal(
    await p.getByLabel("View", { exact: true }).inputValue(),
    "week",
  );
  assert.equal(
    await p.getByLabel("Room", { exact: true }).inputValue(),
    room.id,
  );
  assert.equal(await p.getByLabel("Calendar date").inputValue(), "2027-03-08");
  assert.equal(await p.locator(".mrbs-column-heading").count(), 5);
  assert.match(
    await p.locator(".mrbs-column-heading").first().innerText(),
    /Mon/,
  );
  log(
    "Configured view, room, area-local date, Monday week and hidden weekends load before availability",
  );
  await p.getByText("Week 10", { exact: true }).waitFor();
  assert.equal(await p.locator(".mrbs-mini-calendar:visible").count(), 2);
  assert.equal(
    (
      await p
        .locator(".mrbs-mini-calendar")
        .first()
        .locator("tbody tr")
        .filter({ has: p.locator('button[aria-selected="true"]') })
        .first()
        .locator("td")
        .first()
        .innerText()
    ).trim(),
    "10",
  );
  await p.getByText("Africa/Johannesburg", { exact: true }).waitFor();
  assert.equal(await p.locator("[data-calendar-now]").count(), 1);
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    false,
  );
  log(
    "Locale-compatible week numbers, mini calendars, timezone and current-time line render without overflow",
  );
  await p.screenshot({ path: dir + "/employee-week-desktop.png" });
  await p.getByLabel("Calendar date").fill("2027-03-06");
  await settle(p);
  assert.equal(await p.getByLabel("Calendar date").inputValue(), "2027-03-08");
  await p.getByRole("button", { name: "Previous dates", exact: true }).click();
  await settle(p);
  assert.equal(await p.getByLabel("Calendar date").inputValue(), "2027-03-01");
  log(
    "Hidden direct dates advance safely and previous navigation uses the configured visible week",
  );
  await p.getByLabel("Calendar date").fill("2027-03-08");
  await p.getByLabel("View", { exact: true }).selectOption("month");
  await settle(p);
  assert.equal(await p.locator(".mrbs-month thead th").count(), 6);
  assert.equal(
    await p.locator(".mrbs-week-number").first().innerText(),
    "Week",
  );
  assert.equal(
    await p
      .locator(".mrbs-month thead")
      .innerText()
      .then((x) => /Saturday|Sunday/.test(x)),
    false,
  );
  log(
    "Month calendars omit hidden day columns and include locale-correct week numbers",
  );
  await p.getByLabel("View", { exact: true }).selectOption("year");
  await settle(p);
  assert.equal(
    await p.locator(".mrbs-year > section button").first().innerText(),
    "April",
  );
  assert.match(
    await p.locator(".mrbs-calendar-title").innerText(),
    /Apr 2026.*Mar 2027/,
  );
  log(
    "Fiscal year views begin in the preceding configured year and keep a complete twelve-month range",
  );
  await p.getByLabel("View", { exact: true }).selectOption("month");
  await p.getByLabel("Calendar date").fill("2027-04-12");
  await settle(p);
  for (let attempt = 0; attempt < 100; attempt++) {
    const saved = await api("/calendar/selection", user);
    if (saved?.date === "2027-04-12" && saved.view === "month") break;
    if (attempt === 99)
      throw Error("Calendar preference save was not acknowledged");
    await p.waitForTimeout(200);
  }
  const separate = await b.newContext({
      viewport: { width: 1440, height: 1050 },
      locale: "en-GB",
    }),
    fresh = await separate.newPage();
  await enter(fresh, await login(user));
  assert.equal(
    await fresh.getByLabel("View", { exact: true }).inputValue(),
    "month",
  );
  assert.equal(
    await fresh.getByLabel("Calendar date").inputValue(),
    "2027-04-12",
  );
  assert.equal(
    await fresh.getByLabel("Room", { exact: true }).inputValue(),
    room.id,
  );
  await separate.close();
  log(
    "A fresh browser context and independent login restore only that owner’s saved room, view and date",
  );
  const adminContext = await b.newContext({
      viewport: { width: 1440, height: 1050 },
      locale: "en-GB",
    }),
    a = await adminContext.newPage();
  await enter(a, admin);
  assert.equal(await a.getByRole("button", { name: "Manage rooms", exact: true }).count(), 0);
  assert.equal(await a.getByRole("button", { name: "Reports", exact: true }).count(), 0);
  await a.getByRole("link", { name: "Admin Panel", exact: true }).click();
  await a.getByRole("navigation", { name: "Administration", exact: true }).getByRole("button", { name: "Boardroom", exact: true }).waitFor();
  await a.getByRole("button", { name: "Room setup", exact: true }).waitFor();
  const form = a.getByRole("region", { name: "Calendar display settings" });
  await form.waitFor();
  await form.getByLabel("Default calendar view").selectOption("day");
  await form.getByLabel("Show mini calendars", { exact: true }).uncheck();
  await form
    .getByLabel("Show the current time line", { exact: true })
    .uncheck();
  await form
    .getByRole("button", { name: "Save calendar settings", exact: true })
    .click();
  await form.getByText("Calendar settings saved.", { exact: true }).waitFor();
  await p
    .getByRole("button", { name: "Refresh availability", exact: true })
    .click();
  await settle(p);
  assert.equal(await p.locator(".mrbs-mini-calendars").count(), 0);
  assert.equal(
    await p.getByLabel("View", { exact: true }).inputValue(),
    "month",
  );
  log(
    "Administrator display changes take effect without replacing an employee’s remembered selection",
  );
  const editorContext = await b.newContext({
      viewport: { width: 1440, height: 1050 },
      locale: "en-GB",
    }),
    e = await editorContext.newPage();
  await enter(e, editor);
  assert.equal(await e.getByLabel("View", { exact: true }).inputValue(), "day");
  assert.equal(
    await e.getByLabel("Calendar date").inputValue(),
    DateTime.now().setZone("Africa/Johannesburg").toISODate(),
  );
  assert.equal(
    await e.getByRole("button", { name: "Manage rooms", exact: true }).count(),
    0,
  );
  log(
    "An unrelated editor account starts from defaults and gains no booking administration from its role",
  );
  const staleRevision = (await api("/calendar/configuration", admin)).revision;
  await settings(admin, {
    showMiniCalendars: true,
    showTimeline: true,
    hiddenDays: [0, 3, 6],
  });
  await form.getByLabel("Calendar year starts in").selectOption("0");
  await form
    .getByRole("button", { name: "Save calendar settings", exact: true })
    .click();
  await form
    .getByRole("alert")
    .filter({ hasText: /changed/ })
    .waitFor();
  assert.equal(
    await form.getByLabel("Calendar year starts in").inputValue(),
    "0",
  );
  assert.equal(
    (await api("/calendar/configuration", admin)).revision,
    staleRevision + 1,
  );
  log(
    "Concurrent administrator settings changes reject stale saves and preserve the unsaved draft",
  );
  a.once("dialog", (d) => d.accept());
  await form
    .getByRole("button", { name: "Reload calendar settings", exact: true })
    .click();
  await form
    .getByText("Current calendar settings loaded.", { exact: true })
    .waitFor();
  assert.equal(
    await form.getByLabel("Calendar year starts in").inputValue(),
    "4",
  );
  log("Confirmed settings reload discards only the reviewed display draft");
  await p
    .getByRole("button", { name: "Refresh availability", exact: true })
    .click();
  await p.getByLabel("View", { exact: true }).selectOption("week");
  await p.getByLabel("Calendar date").fill("2027-03-08");
  await settle(p);
  assert.equal(await p.locator(".mrbs-column-heading").count(), 4);
  async function pos(column, hour) {
    const r = await p
      .locator("[data-calendar-column]")
      .nth(column)
      .boundingBox();
    return { x: r.x + r.width / 2, y: r.y + (hour - 7) * 54 + 1 };
  }
  async function drag(from, to) {
    await p.mouse.move(from.x, from.y);
    await p.mouse.down();
    await p.mouse.move(to.x, to.y, { steps: 10 });
    await p.mouse.up();
  }
  await drag(await pos(1, 13), await pos(2, 14));
  await p
    .getByRole("status")
    .filter({ hasText: /not free or bookable/ })
    .waitFor();
  assert.equal(await p.getByRole("dialog").count(), 0);
  assert.equal(
    (await p.locator("body").innerText()).includes("Private hidden day " + tag),
    false,
  );
  log(
    "Range preview includes hidden dates and rejects a private hidden-day conflict without disclosing its details",
  );
  await drag(await pos(1, 15), await pos(2, 16));
  const dialog = p.getByRole("dialog");
  await dialog.waitFor();
  assert.equal(
    await dialog.getByLabel("Repeat booking", { exact: true }).isChecked(),
    true,
  );
  assert.equal(
    await dialog.getByLabel("Occurrences", { exact: true }).inputValue(),
    "3",
  );
  await dialog
    .getByLabel("Title", { exact: true })
    .fill("Hidden-date series " + tag);
  await dialog
    .getByRole("button", { name: "Save booking", exact: true })
    .click();
  await dialog.waitFor({ state: "hidden" });
  const series = await api(
    "/reservations?room=" +
      room.id +
      "&start_date=2027-03-08&end_date=2027-03-13",
    user,
  );
  assert.equal(
    series.filter((r) => r.title === "Hidden-date series " + tag).length,
    3,
  );
  log(
    "A valid visible rectangle creates the complete daily series through its final date, including the hidden middle day",
  );
  await settle(p);
  await p.setViewportSize({ width: 820, height: 1180 });
  await p.screenshot({ path: dir + "/employee-week-tablet.png" });
  assert.equal(await p.locator(".mrbs-mini-calendar:visible").count(), 2);
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    false,
  );
  await p.setViewportSize({ width: 390, height: 844 });
  await p.screenshot({ path: dir + "/employee-agenda-mobile.png" });
  assert.equal(await p.locator(".mrbs-desktop-calendar").isVisible(), false);
  assert.equal(await p.locator(".mrbs-mini-calendar:visible").count(), 0);
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    false,
  );
  log(
    "Mini calendars move above on a tall tablet while a narrow phone keeps the compact agenda",
  );
  await p.setViewportSize({ width: 1440, height: 1050 });
  const prior = await acknowledged(user, "week", "2027-03-08");
  const failPreference = (route) =>
    route.request().method() === "PUT"
      ? route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({
            success: false,
            message: "Synthetic preference failure",
          }),
        })
      : route.continue();
  await p.route("**/api/booking/calendar/selection", failPreference);
  await p.getByLabel("View", { exact: true }).selectOption("month");
  await p.getByLabel("Calendar date").fill("2027-04-12");
  await settle(p);
  await p
    .getByRole("status")
    .filter({ hasText: /could not be remembered/ })
    .waitFor();
  assert.deepEqual(await api("/calendar/selection", user), prior);
  await p.unroute("**/api/booking/calendar/selection", failPreference);
  await p
    .getByRole("button", { name: "Refresh availability", exact: true })
    .click();
  await acknowledged(user, "month", "2027-04-12");
  log(
    "Failed preference writes retain the current view and confirmed data; refresh retries the latest choice",
  );
  await p.bringToFront();
  await settings(admin, { refreshSeconds: 1 });
  const firstRefresh = p.waitForResponse(
    (r) =>
      r.url().includes("/api/booking/reservations?") &&
      r.url().includes("start_date=2027-04-01"),
  );
  await p
    .getByRole("button", { name: "Refresh availability", exact: true })
    .click();
  await firstRefresh;
  await settle(p);
  const title = "Live refresh " + tag;
  await api("/reservations", user, "POST", {
    room_id: room.id,
    title,
    start: "2027-04-12T12:00",
    end: "2027-04-12T13:00",
  });
  assert.equal(await p.getByText(title, { exact: true }).count(), 0);
  const slowRefresh = async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  };
  await p.route("**/api/booking/reservations?*", slowRefresh);
  try {
    await p.locator(".mrbs-desktop-calendar").getByText(title, { exact: true }).waitFor({ timeout: 22000 });
  } catch (error) {
    fs.writeFileSync(dir + "/refresh-debug.json", JSON.stringify({
      state: await p.evaluate(() => ({ visible: document.visibilityState, text: document.body.innerText.slice(-6000) })),
      settings: await api("/calendar/settings", user),
      selection: await api("/calendar/selection", user),
    }, null, 2));
    throw error;
  }
  await p.unroute("**/api/booking/reservations?*", slowRefresh);
  log(
    "Configured automatic refresh renders a new reservation even when the response takes longer than the refresh interval",
  );
  await settings(admin, {
    hiddenDays: [0, 1, 2, 3, 4, 5, 6],
    refreshSeconds: 0,
  });
  await p
    .getByRole("button", { name: "Refresh availability", exact: true })
    .click();
  await p
    .getByText(
      "All days are hidden in this calendar view. Open a day to see its schedule.",
      { exact: true },
    )
    .waitFor();
  assert.equal(await p.locator(".mrbs-timetable").count(), 0);
  await p.getByRole("button", { name: "Open Day view", exact: true }).click();
  await settle(p);
  assert.equal(await p.getByLabel("Calendar date").inputValue(), "2027-04-12");
  assert.equal(await p.locator(".mrbs-time-column").count(), 1);
  log(
    "All seven hidden days show an explicit empty display; Day view still opens the selected date without a navigation loop",
  );
  await settings(admin, { hiddenDays: [0, 3, 6], refreshSeconds: 0 });
  await settings(admin, { rememberSelection: false, refreshSeconds: 0 });
  await p
    .getByRole("button", { name: "Refresh availability", exact: true })
    .click();
  await settle(p);
  assert.equal(await api("/calendar/selection", user), null);
  await p.reload();
  await settle(p);
  assert.equal(await p.getByLabel("View", { exact: true }).inputValue(), "day");
  log(
    "Disabling remembered choices immediately hides them and a new visit uses administrator defaults",
  );
  assert.deepEqual(errors, []);
  log("No uncaught browser errors");
  await form.scrollIntoViewIfNeeded();
  await a.screenshot({ path: dir + "/admin-display-settings.png" });
  fs.writeFileSync(
    dir + "/results.json",
    JSON.stringify({ checks, errors, productionRequests: 0 }, null, 2),
  );
} catch (error) {
  if (p)
    await p
      .screenshot({ path: dir + "/failure.png", fullPage: true })
      .catch(() => {});
  fs.writeFileSync(
    dir + "/failure.json",
    JSON.stringify({ error: error.message, checks, errors }, null, 2),
  );
  throw error;
} finally {
  if (b) await b.close();
  const admin = actors[0];
  if (original && admin) {
    const { revision, ...options } = original;
    const current = await api("/calendar/configuration", admin);
    await api("/calendar/configuration", admin, "PUT", {
      revision: current.revision,
      options,
    });
  }
  if (area && admin) {
    const future = await api("/areas/" + area.id + "/future", admin);
    await api("/areas/" + area.id, admin, "PUT", {
      name: area.name,
      restricted: true,
      ack_future: future.map((r) => r.id),
    });
  }
  for (const actor of actors)
    await pool.query("UPDATE users SET status='inactive' WHERE id=?", [
      actor.id,
    ]);
  await pool.end();
}
