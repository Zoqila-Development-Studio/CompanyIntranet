import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";
assert.equal(process.env.DB_NAME, "company_intranet_calendar_links_review");
assert.equal(process.env.DB_HOST, "127.0.0.1");
assert.equal(process.env.DB_PORT, "3317");
const require = createRequire(
  new URL("../../backend/package.json", import.meta.url),
);
const { query, pool } = require("./src/database/connection"),
  bcrypt = require("bcryptjs");
const base = "http://127.0.0.1:5213",
  apiRoot = "http://127.0.0.1:3213/api";
const dir = path.resolve("tmp/calendar-links-browser"),
  tag = randomUUID().slice(0, 8);
fs.mkdirSync(dir + "/browser-temp", { recursive: true });
process.env.TEMP = process.env.TMP = dir + "/browser-temp";
const checks = [],
  errors = [],
  httpErrors = [],
  remaining = [],
  actors = [],
  areas = [];
const frontendCommit = execFileSync("git", ["rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
const pass = (label) => {
  checks.push(label);
  console.log("PASS", label);
};
let browser, original, group;
async function api(route, actor, method = "GET", body) {
  const response = await fetch(apiRoot + route, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + actor.token,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const result = await response.json();
  assert.ok(
    response.ok && result.success,
    JSON.stringify({ route, status: response.status, message: result.message }),
  );
  return result.data;
}
async function actor(role) {
  const value = {
    id: randomUUID(),
    email: randomUUID() + "@example.invalid",
    password: "synthetic-links-review",
  };
  await query(
    "INSERT INTO users(id,email,name,password,role,status)VALUES(?,?,?,?,?,'active')",
    [
      value.id,
      value.email,
      "Calendar link " + role,
      await bcrypt.hash(value.password, 4),
      role,
    ],
  );
  actors.push(value);
  const response = await fetch(apiRoot + "/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: value.email, password: value.password }),
  }).then((r) => r.json());
  assert.ok(response.success);
  value.token = response.data.token;
  return value;
}
try {
  original = (
    await query(
      "SELECT payload,revision FROM booking_calendar_settings WHERE id=1",
    )
  )[0];
  const admin = await actor("admin"),
    user = await actor("user");
  const makeArea = async (name) => {
    const value = await api("/booking/areas", admin, "POST", {
      name: "Link " + name + " " + tag,
      site: "URL acceptance",
      timezone: "Africa/Johannesburg",
      policy: {
        open: "08:00",
        close: "12:00",
        slotMinutes: 30,
        weekdays: [0, 1, 2, 3, 4, 5, 6],
        minAdvanceMinutes: null,
        maxAdvanceDays: null,
      },
    });
    areas.push(value.id);
    return value;
  };
  const a = await makeArea("Alpha"),
    b = await makeArea("Beta");
  const makeRoom = async (area, name, extras = {}) => {
    const body = { area_id: area.id, name: name + " " + tag, ...extras };
    return { ...body, ...(await api("/booking/rooms", admin, "POST", body)) };
  };
  const alpha = await makeRoom(a, "Alpha room"),
    beta = await makeRoom(b, "Beta room"),
    secret = await makeRoom(a, "Restricted room", { restricted: true }),
    inactive = await makeRoom(b, "Inactive room", { active: false });
  group = randomUUID();
  await query("INSERT INTO groups(id,name,description)VALUES(?,?,?)", [
    group,
    "Link group " + tag,
    "Synthetic current-membership test",
  ]);
  await api("/booking/rooms/" + secret.id + "/grants", admin, "PUT", {
    grants: [
      { subject_type: "group", subject_id: group, permission: "availability" },
    ],
  });
  const config = await api("/booking/calendar/configuration", admin);
  const { revision, ...options } = config;
  await api("/booking/calendar/configuration", admin, "PUT", {
    revision,
    options: {
      ...options,
      rememberSelection: true,
      defaultAreaId: a.id,
      defaultRoomId: alpha.id,
      defaultViewAll: false,
      hiddenDays: [0, 6],
      maxSlotsForYearView: 0,
      showMiniCalendars: false,
    },
  });
  const booking = await api("/booking/reservations", admin, "POST", {
    room_id: alpha.id,
    title: "Private link meeting " + tag,
    notes: "Private link notes " + tag,
    private: true,
    type: "Internal",
    start: "2030-03-18T07:00:00Z",
    end: "2030-03-18T08:00:00Z",
  });
  await api("/booking/calendar/selection", user, "PUT", {
    areaId: a.id,
    roomId: alpha.id,
    date: "2030-04-05",
    view: "week",
  });
  browser = await chromium.launch({
    executablePath:
      "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: true,
  });
  const context = await browser.newContext({
      viewport: { width: 1440, height: 1050 },
    }),
    page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400)
      httpErrors.push({ path: new URL(r.url()).pathname, status: r.status() });
    const n = r.headers()["x-ratelimit-remaining"];
    if (n !== undefined) remaining.push(Number(n));
  });
  const reservationPayloads = [];
  page.on("response", async (response) => {
    if (response.url().includes("/booking/reservations?") && response.ok())
      reservationPayloads.push(await response.text().catch(() => ""));
  });
  await page.goto(base);
  await page.getByLabel("Email", { exact: true }).fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill(user.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/dashboard");
  const ready = async () => {
    await page.waitForFunction(() => {
      const calendar = document.querySelector("[data-calendar-view]");
      return (
        calendar?.getBoundingClientRect().height > 0 &&
        !document.querySelector('[aria-busy="true"]') &&
        !document.querySelector('[aria-label="Calendar date"]')?.disabled
      );
    });
  };
  const expect = async (area, room, view, date) => {
    await ready();
    assert.equal(
      await page.getByLabel("Site / area", { exact: true }).inputValue(),
      area,
    );
    assert.equal(
      await page.getByLabel("Room", { exact: true }).inputValue(),
      room,
    );
    assert.equal(
      await page.getByLabel("View", { exact: true }).inputValue(),
      view,
    );
    assert.equal(
      await page.getByLabel("Calendar date", { exact: true }).inputValue(),
      date,
    );
  };
  await page.route("**/booking/calendar/selection", async (route) => {
    if (route.request().method() === "GET")
      await new Promise((resolve) => setTimeout(resolve, 450));
    await route.continue();
  });
  await page.goto(
    base +
      `/boardrooms?area=${a.id}&room=${beta.id}&view=month&date=2030-02-16`,
  );
  await expect(b.id, beta.id, "month", "2030-02-18");
  pass(
    "Incoming room wins a mismatched area and delayed saved preferences; Saturday advances to the visible Monday",
  );
  await page.unroute("**/booking/calendar/selection");
  await page.goto(
    base +
      `/boardrooms?room=${alpha.id}&view=day&page_date=2030-03-18&year=2030&month=1&day=14`,
  );
  await expect(a.id, alpha.id, "day", "2030-03-18");
  await page
    .getByRole("button", { name: /^Busy,/ })
    .first()
    .waitFor();
  assert.ok(
    !(await page.locator("body").innerText()).includes("Private link meeting"),
  );
  for (const value of reservationPayloads)
    assert.ok(
      !value.includes("Private link meeting") &&
        !value.includes("Private link notes"),
    );
  pass(
    "Source page_date overrides numeric fields; actual linked calendar and reservation payload retain Busy with reserved times",
  );
  await page.screenshot({
    path: dir + "/linked-day-desktop.png",
    fullPage: false,
  });
  await page.goto(
    base +
      `/boardrooms?room=${alpha.id}&view=week&date=2030-03-18&page_date=2030-02-18&year=2030&month=1&day=14`,
  );
  await expect(a.id, alpha.id, "week", "2030-03-18");
  await page.goto(
    base + `/boardrooms?area=${b.id}&view=month&year=2030&month=2&day=16`,
  );
  await expect(b.id, beta.id, "month", "2030-02-18");
  pass(
    "Native date wins page_date and numeric components; complete numeric date normalizes a hidden weekend",
  );
  await page.goto(
    base + `/boardrooms?room=${alpha.id}&view=day&page_date=2030-03-18`,
  );
  await expect(a.id, alpha.id, "day", "2030-03-18");
  await page.evaluate(() => {
    window.__linkReviewMarker = "same SPA";
  });
  await page.getByLabel("View", { exact: true }).selectOption("week");
  await page.waitForTimeout(700);
  assert.equal((await api("/booking/calendar/selection", user)).view, "week");
  await page.getByRole("link", { name: "Dashboard", exact: true }).click();
  await page.waitForURL("**/dashboard");
  await page.goBack();
  await expect(a.id, alpha.id, "day", "2030-03-18");
  assert.equal(
    await page.evaluate(() => window.__linkReviewMarker),
    "same SPA",
  );
  pass(
    "Actual SPA Dashboard navigation and browser Back rehydrate the incoming link ahead of subsequently saved preferences",
  );
  await page.goto(
    base + `/boardrooms?area=${b.id}&view_all=1&view=year&date=2030-03-18`,
  );
  await expect(b.id, "", "year", "2030-03-18");
  pass(
    "Explicit all-room Year link remains valid when its optional navigation threshold is zero",
  );
  await page.goto(base + `/boardrooms?area=&room=&view=week&date=2030-03-18`);
  await expect("", "", "week", "2030-03-18");
  await page.goto(
    base + `/boardrooms?area=${b.id}&room=&view_all=0&view=day&date=2030-03-18`,
  );
  await expect(b.id, beta.id, "day", "2030-03-18");
  pass(
    "Explicit empty area and room mean all accessible resources; view_all=0 selects an allowed room in the requested area",
  );
  const beforeInvalid = await api("/booking/calendar/selection", user);
  await page.goto(
    base +
      `/boardrooms?area=missing&room=missing&view=day&view=month&date=2030-03-18&date=2030-04-01`,
  );
  await expect(
    beforeInvalid.areaId,
    beforeInvalid.roomId,
    beforeInvalid.view,
    beforeInvalid.date,
  );
  pass(
    "Unknown stale IDs and ambiguous duplicate view/date keys retain the current saved selection",
  );
  await page.goto(
    base + `/boardrooms?room=${secret.id}&view=fortnight&date=2030-02-31`,
  );
  await ready();
  assert.notEqual(
    await page.getByLabel("Room", { exact: true }).inputValue(),
    secret.id,
  );
  assert.equal(
    await page
      .getByLabel("Room", { exact: true })
      .locator(`option[value="${secret.id}"]`)
      .count(),
    0,
  );
  assert.ok(!(await page.locator("body").innerText()).includes(secret.name));
  await page.goto(
    base + `/boardrooms?room=${inactive.id}&view=Day&year=2030&month=13&day=33`,
  );
  await ready();
  assert.notEqual(
    await page.getByLabel("Room", { exact: true }).inputValue(),
    inactive.id,
  );
  assert.equal(
    await page
      .getByLabel("Room", { exact: true })
      .locator(`option[value="${inactive.id}"]`)
      .count(),
    0,
  );
  pass(
    "Malformed date/view and restricted or inactive UUIDs fall back safely without offering or exposing the unavailable room",
  );
  await query("INSERT INTO user_groups(user_id,group_id)VALUES(?,?)", [
    user.id,
    group,
  ]);
  const groupLink =
    base + `/boardrooms?room=${secret.id}&view=day&date=2030-03-18`;
  await page.goto(groupLink);
  await expect(a.id, secret.id, "day", "2030-03-18");
  await query("DELETE FROM user_groups WHERE user_id=? AND group_id=?", [
    user.id,
    group,
  ]);
  await page.reload();
  await ready();
  assert.notEqual(
    await page.getByLabel("Room", { exact: true }).inputValue(),
    secret.id,
  );
  assert.ok(!(await page.locator("body").innerText()).includes(secret.name));
  pass(
    "The same browser session loses linked restricted-room availability after current group removal",
  );
  await page.setViewportSize({ width: 1024, height: 1366 });
  await page.goto(
    base + `/boardrooms?room=${alpha.id}&view=month&date=2030-03-18`,
  );
  await expect(a.id, alpha.id, "month", "2030-03-18");
  await page
    .getByRole("button", { name: /^Busy,/ })
    .first()
    .waitFor();
  assert.ok(
    !(await page.locator("body").innerText()).includes("Private link meeting"),
  );
  await page.screenshot({
    path: dir + "/linked-month-tablet.png",
    fullPage: false,
  });
  pass(
    "Tablet incoming Month link retains the selected date, accessible room controls and redacted booking",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(
    base + `/boardrooms?room=${alpha.id}&view=year&date=2030-03-18`,
  );
  await expect(a.id, alpha.id, "year", "2030-03-18");
  assert.ok(
    await page
      .getByRole("button", { name: /^Busy,/ })
      .filter({ visible: true })
      .count(),
  );
  const geometry = await page.evaluate(() => ({
    width: innerWidth,
    document: document.documentElement.scrollWidth,
  }));
  assert.ok(geometry.document <= geometry.width);
  await page.getByLabel("View", { exact: true }).focus();
  await page.screenshot({
    path: dir + "/linked-year-phone.png",
    fullPage: false,
  });
  pass(
    "A direct Year room link opens the private-safe compact phone agenda with reachable controls and no page overflow",
  );
  fs.writeFileSync(
    dir + "/private-fixture.json",
    JSON.stringify({
      user,
      alpha,
      beta,
      a,
      b,
      original,
      group,
      actors,
      areas,
      tag,
      frontendCommit,
    }),
  );
  fs.writeFileSync(
    "tmp/calendar-links-auth.html",
    '<!doctype html><link rel="icon" href="data:,"><title>Local URL review bootstrap</title>',
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(httpErrors, []);
  fs.writeFileSync(
    dir + "/results.json",
    JSON.stringify(
      {
        frontendCommit,
        backendCommit: frontendCommit,
        checks,
        errors,
        httpErrors,
        minimumRemaining: Math.min(...remaining),
        geometry,
        productionRequests: 0,
      },
      null,
      2,
    ),
  );
} catch (error) {
  if (browser)
    for (const context of browser.contexts())
      for (const page of context.pages())
        await page
          .screenshot({ path: dir + "/failure.png", fullPage: false })
          .catch(() => {});
  throw error;
} finally {
  if (browser) await browser.close();
  if (
    process.env.KEEP_LINK_FIXTURE === "1" &&
    fs.existsSync(dir + "/results.json")
  ) {
    await pool.end();
  } else {
    if (original !== undefined)
      await query(
        "UPDATE booking_calendar_settings SET payload=?,revision=? WHERE id=1",
        [
          typeof original.payload === "string"
            ? original.payload
            : JSON.stringify(original.payload),
          original.revision,
        ],
      );
    if (group) await query("DELETE FROM user_groups WHERE group_id=?", [group]);
    for (const id of areas)
      await query(
        "UPDATE booking_areas SET active=FALSE,restricted=TRUE WHERE id=?",
        [id],
      );
    for (const value of actors)
      await query("UPDATE users SET status='inactive' WHERE id=?", [value.id]);
    const restored =
      original === undefined ||
      JSON.stringify(
        (
          await query(
            "SELECT payload,revision FROM booking_calendar_settings WHERE id=1",
          )
        )[0],
      ) === JSON.stringify(original);
    assert.ok(restored);
    fs.writeFileSync(
      dir + "/cleanup.json",
      JSON.stringify(
        {
          configurationRestored: restored,
          areasInactiveRestricted: areas.length,
          actorsInactive: actors.length,
          groupMembershipsRemoved: true,
          productionRequests: 0,
        },
        null,
        2,
      ),
    );
    await pool.end();
  }
}
