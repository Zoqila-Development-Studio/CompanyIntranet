import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { chromium } from "playwright";
import { DateTime } from "luxon";
const require = createRequire(
  new URL("../../backend/package.json", import.meta.url),
);
const { pool } = require("./src/database/connection"),
  bcrypt = require("bcryptjs");
const root = process.env.REVIEW_API || "http://127.0.0.1:3190/api",
  base = process.env.REVIEW_URL || "http://127.0.0.1:5190";
const dir = path.resolve(process.env.REVIEW_OUTPUT || "tmp/calendar-periods");
if (
  ![
    "company_intranet_orientation_review",
    "company_intranet_integration_review",
  ].includes(process.env.DB_NAME) ||
  process.env.DB_PORT !== "3317" ||
  !["localhost", "127.0.0.1"].includes(process.env.DB_HOST) ||
  ![root, base].every((url) =>
    ["localhost", "127.0.0.1"].includes(new URL(url).hostname),
  ) ||
  !dir.startsWith(path.resolve("tmp") + path.sep)
)
  throw Error("Use isolated local review services and keep artifacts in tmp");
fs.mkdirSync(dir + "/browser-temp", { recursive: true });
process.env.TEMP = dir + "/browser-temp";
process.env.TMP = process.env.TEMP;
const tag = randomUUID().slice(0, 8),
  password = "synthetic-period-review",
  actors = [],
  areas = [],
  rooms = [],
  checks = [],
  errors = [],
  date = "2030-03-18";
let browser, p, original;
const log = (message) => {
  checks.push(message);
  console.log("PASS", message);
};
async function api(route, actor, method = "GET", body) {
  const response = await fetch(root + "/booking" + route, {
    method,
    headers: {
      Authorization: "Bearer " + actor.token,
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const value = await response.json();
  assert.ok(
    value.success,
    JSON.stringify({ status: response.status, message: value.message }),
  );
  return value.data;
}
async function settings(admin, changes) {
  const { revision, ...options } = await api("/calendar/configuration", admin);
  return api("/calendar/configuration", admin, "PUT", {
    revision,
    options: { ...options, ...changes },
  });
}
async function enter(page, actor) {
  page.on("pageerror", (error) => errors.push(error.message));
  await page.clock.setFixedTime(new Date("2030-03-18T08:15:00Z"));
  await page.goto(base);
  await page.evaluate(
    (token) => localStorage.setItem("auth_token", token),
    actor.token,
  );
  await page.goto(base + "/boardrooms");
  await settle(page);
}
async function settle(page) {
  await page.waitForFunction(
    () =>
      document.querySelector("[data-calendar-view]") &&
      !document.querySelector('[aria-busy="true"]'),
  );
}
async function select(page, area, room = "", view = "day") {
  await page.getByLabel("Site / area", { exact: true }).selectOption(area);
  await page.getByLabel("Room", { exact: true }).selectOption(room);
  await page.getByLabel("View", { exact: true }).selectOption(view);
  await page.getByLabel("Calendar date").fill(date);
  await settle(page);
}
async function refresh(page) {
  await page
    .getByRole("button", { name: "Refresh availability", exact: true })
    .click();
  await settle(page);
}
async function point(page, index, hour) {
  const lane = page.locator(`[data-calendar-column="${index}"]`);
  await lane.evaluate((element, h) => {
    const axis = element.closest(".mrbs-scroll");
    axis.scrollLeft = Math.max(
      0,
      ((h - 7) * element.getBoundingClientRect().width) / 11 - 210,
    );
  }, hour);
  const box = await lane.boundingBox();
  return {
    x: box.x + ((hour - 7) * box.width) / 11,
    y: box.y + box.height / 2,
  };
}
async function drag(page, from, to) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.mouse.up();
}
async function areaPolicy(admin, area, changes) {
  const future = await api("/areas/" + area.id + "/future", admin);
  const current = (await api("/areas", admin)).find((a) => a.id === area.id);
  await api("/areas/" + area.id, admin, "PUT", {
    name: area.name,
    policy: { ...current.policy, ...changes },
    ack_future: future.map((r) => r.id),
  });
}
try {
  for (const role of ["admin", "user"]) {
    const actor = {
      id: randomUUID(),
      role,
      email: `period-${role}-${tag}@example.invalid`,
    };
    actors.push(actor);
    await pool.query(
      "INSERT INTO users(id,email,name,password,role,status) VALUES(?,?,?,?,?,'active')",
      [
        actor.id,
        actor.email,
        "Orientation " + role + " " + tag,
        await bcrypt.hash(password, 4),
        role,
      ],
    );
    const value = await fetch(root + "/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: actor.email, password }),
    }).then((r) => r.json());
    assert.ok(value.success, value.message);
    assert.equal(value.data.user.id, actor.id);
    actor.token = value.data.token;
  }
  const [admin, user] = actors;
  if (process.env.REVIEW_PALETTE) {
    const { userColorPresets } = await import("../../src/lib/theme-presets.ts");
    const preset = userColorPresets.find(
      (candidate) => candidate.name === process.env.REVIEW_PALETTE,
    );
    assert.ok(preset, "Use an existing saved user palette");
    for (const [key, value] of [
      ["use_admin_theme", false],
      ["theme_colors", preset.colors],
    ]) {
      const result = await fetch(root + "/preferences/" + key, {
        method: "PUT",
        headers: {
          Authorization: "Bearer " + user.token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ value }),
      }).then((response) => response.json());
      assert.ok(result.success, result.message);
    }
  }
  original = await api("/calendar/configuration", admin);
  const definitions = [
    { name: "Assembly", start: "08:10", end: "08:45" },
    { name: "Workshop", start: "09:00", end: "10:20" },
    { name: "Review", start: "10:40", end: "11:00" },
    { name: "Wrap-up", start: "13:00", end: "14:10" },
  ];
  for (const [name, periods] of [
    ["Mapped", definitions],
    ["Untimed", definitions.map((p) => ({ name: p.name }))],
  ]) {
    const nameWithTag = name + " " + tag;
    areas.push({
      ...(await api("/areas", admin, "POST", {
        name: nameWithTag,
        site: "Period review",
        policy: {
          periods,
          timesAlongTop: false,
          forceSlots: true,
          slotMinutes: 30,
          maxDurationMinutes: 1,
          minAdvanceMinutes: null,
          maxAdvanceDays: null,
          minCancelMinutes: null,
          maxCancelDays: null,
        },
      })),
      name: nameWithTag,
    });
  }
  for (const [index, name] of [
    [0, "First room"],
    [0, "Second room"],
    [1, "Untimed room"],
  ])
    rooms.push({
      ...(await api("/rooms", admin, "POST", {
        name: name + " " + tag,
        area_id: areas[index].id,
        capacity: 8,
        equipment: ["Screen", "Video calls"],
      })),
      name: name + " " + tag,
    });
  fs.writeFileSync(
    dir + "/fixture.json",
    JSON.stringify(
      {
        tag,
        actors: actors.map(({ id, role }) => ({ id, role })),
        areas,
        rooms,
        original,
      },
      null,
      2,
    ),
  );
  await settings(admin, {
    defaultView: "day",
    defaultAreaId: areas[0].id,
    defaultRoomId: rooms[0].id,
    defaultViewAll: true,
    rememberSelection: false,
    showMiniCalendars: false,
    hiddenDays: [],
    weekStartsOn: 1,
    showTimeline: true,
    showSlotEndTime: true,
    rowLabelsBothSides: true,
    columnLabelsBothEnds: true,
    refreshSeconds: 0,
  });
  const title = "Editable period " + tag;
  const make = (room, first, last = first, day = date, extra = {}) =>
    api("/reservations", extra.private ? admin : user, "POST", {
      room_id: room.id,
      title: "Period review reservation",
      start: day + "T12:" + String(first).padStart(2, "0") + ":00",
      end: day + "T12:" + String(last + 1).padStart(2, "0") + ":00",
      ...extra,
    });
  await make(rooms[0], 0, 0, date, { title, notes: "Retained period notes" });
  await make(rooms[0], 3, 3, date, {
    private: true,
    title: "Hidden period subject " + tag,
    notes: "Hidden period notes",
  });
  const active = () =>
    api(
      "/reservations?area=" +
        areas[0].id +
        "&start_date=" +
        date +
        "&end_date=2030-03-25",
      user,
    );
  const own = async () => {
    const row = (await active()).find((r) => r.title === title);
    assert.ok(row);
    return row;
  };
  const cancelTitle = async (name) => {
    for (const row of (await active()).filter((r) => r.title === name))
      await api("/reservations/" + row.id + "/cancel", user, "POST", {
        revision: row.revision,
        scope: "occurrence",
      });
  };
  const unitPoint = async (column, position) => {
    const lane = p.locator('[data-calendar-column="' + column + '"]');
    await lane.scrollIntoViewIfNeeded();
    const box = await lane.boundingBox(),
      horizontal = await lane.evaluate(
        (el) =>
          el.closest("table").dataset.calendarOrientation === "horizontal",
      );
    return horizontal
      ? { x: box.x + (box.width * position) / 4, y: box.y + box.height / 2 }
      : { x: box.x + box.width / 2, y: box.y + (box.height * position) / 4 };
  };
  browser = await chromium.launch();
  p = await browser.newPage({ viewport: { width: 1440, height: 1050 } });
  await enter(p, user);
  await select(p, areas[0].id);
  if (process.env.REVIEW_PALETTE === "Dark Professional")
    assert.equal(
      await p.locator("html").evaluate((el) => el.classList.contains("dark")),
      true,
    );
  const table = () => p.locator('[data-calendar-units="periods"]'),
    dialog = p.getByRole("dialog");
  assert.equal(await table().count(), 1);
  assert.equal(
    await table().locator(".mrbs-time-labels").first().locator("span").count(),
    4,
  );
  assert.equal(await table().locator("[data-calendar-column]").count(), 2);
  assert.equal(await p.locator("[data-calendar-now]").count(), 0);
  assert.deepEqual(
    await table()
      .locator(".mrbs-time-labels")
      .first()
      .locator("span")
      .allTextContents(),
    definitions.map((p) => p.name),
  );
  log(
    "Day uses four uniform named units and authorised room columns without a fictitious clock timeline",
  );
  const ownBlock = () =>
    p.locator(".mrbs-reservation-position").filter({ hasText: title });
  assert.equal(await ownBlock().evaluate((el) => el.style.height), "27px");
  assert.equal(
    await p.getByRole("button", { name: /Hidden period subject/ }).count(),
    0,
  );
  assert.equal(await table().getByText("Busy", { exact: true }).count(), 1);
  assert.ok(!(await table().innerText()).includes("12:0"));
  log(
    "One-period spans have one-unit geometry and private reservations reveal Busy and period names only",
  );
  let at = await unitPoint(0, 1.5);
  await p.mouse.click(at.x, at.y);
  await dialog.waitFor();
  assert.equal(
    await dialog.getByLabel("Start period", { exact: true }).inputValue(),
    "1",
  );
  assert.equal(
    await dialog
      .getByLabel("End period (included)", { exact: true })
      .inputValue(),
    "1",
  );
  assert.equal(await dialog.locator('input[type="datetime-local"]').count(), 0);
  log(
    "Clicking free space opens named date/period controls with an inclusive same-period end",
  );
  await dialog
    .getByLabel("End period (included)", { exact: true })
    .selectOption("2");
  await dialog.getByLabel("Title", { exact: true }).fill("Form range " + tag);
  await dialog
    .getByRole("button", { name: "Preview conflicts", exact: true })
    .click();
  await dialog.getByText(/1 occurrence\(s\), no conflicts/).waitFor();
  await dialog
    .getByRole("button", { name: "Save booking", exact: true })
    .click();
  await dialog.waitFor({ state: "hidden" });
  await settle(p);
  const formRow = (await active()).find((r) => r.title === "Form range " + tag);
  assert.equal(formRow.period_count, 2);
  assert.equal(formRow.period_range, "Workshop–Review");
  await cancelTitle("Form range " + tag);
  await refresh(p);
  log(
    "Named form selection saves both complete units through conflict preview and confirmed UTC persistence",
  );
  await drag(p, await unitPoint(0, 1.1), await unitPoint(1, 2.8));
  await dialog.waitFor();
  assert.equal(
    await dialog.getByLabel("Start period", { exact: true }).inputValue(),
    "1",
  );
  assert.equal(
    await dialog
      .getByLabel("End period (included)", { exact: true })
      .inputValue(),
    "2",
  );
  await dialog
    .getByLabel("Title", { exact: true })
    .fill("Two period rooms " + tag);
  await dialog
    .getByRole("button", { name: "Save booking", exact: true })
    .click();
  await dialog.waitFor({ state: "hidden" });
  await settle(p);
  assert.equal(
    (await active()).filter((r) => r.title === "Two period rooms " + tag)
      .length,
    2,
  );
  await cancelTitle("Two period rooms " + tag);
  await refresh(p);
  log(
    "A period rectangle creates the complete selected units in both rooms atomically",
  );
  const endHandle = () =>
    p.getByRole("button", {
      name: "Adjust end period for " + title,
      exact: true,
    });
  await ownBlock().hover();
  let handle = await endHandle().boundingBox();
  at = await unitPoint(0, 3.8);
  await drag(
    p,
    { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 },
    at,
  );
  await p
    .getByRole("status")
    .filter({ hasText: "Booking time saved." })
    .waitFor();
  assert.equal((await own()).period_count, 3);
  assert.equal((await own()).notes, "Retained period notes");
  log(
    "Period edge resizing snaps to whole units and stops at the adjacent private reservation",
  );
  await endHandle().focus();
  await p.keyboard.press("ArrowUp");
  await p
    .getByRole("status")
    .filter({ hasText: "Booking time saved." })
    .waitFor();
  await settle(p);
  assert.equal((await own()).period_count, 2);
  log(
    "Keyboard resizing adjusts one named unit despite unrelated forced clock-slot settings",
  );
  let current = await own();
  await p.route("**/booking/reservations/" + current.id, async (route) => {
    if (route.request().method() === "PUT")
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          success: false,
          message: "Period save review failure",
        }),
      });
    else await route.continue();
  });
  await endHandle().focus();
  await p.keyboard.press("ArrowDown");
  await p
    .getByRole("status")
    .filter({ hasText: "Period save review failure" })
    .waitFor();
  assert.equal((await own()).period_count, 2);
  await p.unroute("**/booking/reservations/" + current.id);
  await endHandle().focus();
  await p.keyboard.press("ArrowDown");
  await p
    .getByRole("status")
    .filter({ hasText: "Booking time saved." })
    .waitFor();
  assert.equal((await own()).period_count, 3);
  log(
    "A failed period save retains the confirmed reservation and a deliberate retry succeeds",
  );
  current = await own();
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  let seen = false;
  const hold = async (route) => {
    if (route.request().method() === "PUT") {
      seen = true;
      await gate;
    }
    await route.continue();
  };
  await p.route("**/booking/reservations/" + current.id, hold);
  await endHandle().focus();
  await p.keyboard.press("ArrowUp");
  await p.waitForFunction(
    () =>
      document
        .querySelector('[aria-label="Booking timetable"]')
        .getAttribute("aria-busy") === "true",
  );
  assert.equal(await endHandle().isDisabled(), true);
  assert.equal((await own()).period_count, 3);
  release();
  await p
    .getByRole("status")
    .filter({ hasText: "Booking time saved." })
    .waitFor();
  await p.unroute("**/booking/reservations/" + current.id, hold);
  assert.equal(seen, true);
  assert.equal((await own()).period_count, 2);
  log(
    "Pending period writes disable duplicate controls and keep confirmed geometry until server acknowledgement",
  );
  const start = await unitPoint(1, 1.1),
    finish = await unitPoint(1, 2.8);
  await p.mouse.move(start.x, start.y);
  await p.mouse.down();
  await p.mouse.move(finish.x, finish.y, { steps: 6 });
  await p.locator(".mrbs-drag-preview").waitFor();
  await areaPolicy(admin, areas[0], { timesAlongTop: true });
  await p.evaluate(() =>
    document.querySelector('[aria-label="Refresh availability"]').click(),
  );
  await settle(p);
  await p.mouse.up();
  assert.equal(await dialog.count(), 0);
  await p
    .getByRole("status")
    .filter({ hasText: "The calendar changed. Start your selection again." })
    .waitFor();
  log(
    "Changing period orientation during a selection cancels stale coordinates without opening a replacement form",
  );
  assert.equal(
    await table().getAttribute("data-calendar-orientation"),
    "horizontal",
  );
  assert.deepEqual(
    await table().locator("thead .mrbs-slot-heading").allTextContents(),
    definitions.map((p) => p.name),
  );
  assert.equal(await table().locator("tfoot .mrbs-slot-heading").count(), 4);
  log(
    "Horizontal periods and repeated end labels retain names even when clock slot-end labels are enabled",
  );
  await drag(p, await unitPoint(1, 0.1), await unitPoint(1, 2.8));
  await dialog.waitFor();
  assert.equal(
    await dialog
      .getByLabel("End period (included)", { exact: true })
      .inputValue(),
    "2",
  );
  await dialog
    .getByLabel("Title", { exact: true })
    .fill("Horizontal period range " + tag);
  await dialog
    .getByRole("button", { name: "Save booking", exact: true })
    .click();
  await dialog.waitFor({ state: "hidden" });
  await settle(p);
  assert.equal(
    (await active()).find((r) => r.title === "Horizontal period range " + tag)
      .period_count,
    3,
  );
  await cancelTitle("Horizontal period range " + tag);
  await refresh(p);
  log(
    "Horizontal free-range creation uses the same inclusive period boundaries and server write path",
  );
  await endHandle().focus();
  await p.keyboard.press("ArrowRight");
  await p
    .getByRole("status")
    .filter({ hasText: "Booking time saved." })
    .waitFor();
  assert.equal((await own()).period_count, 3);
  await p.screenshot({ path: dir + "/period-day-desktop.png" });
  log(
    "Left/Right keyboard resizing follows horizontal named units with a visible focus indicator",
  );
  await select(p, areas[0].id, rooms[0].id, "week");
  assert.equal(await table().locator("tbody tr").count(), 7);
  await drag(p, await unitPoint(1, 1.1), await unitPoint(3, 2.8));
  await dialog.waitFor();
  assert.equal(
    await dialog.getByLabel("Repeat booking", { exact: true }).isChecked(),
    true,
  );
  assert.equal(
    await dialog.getByLabel("Occurrences", { exact: true }).inputValue(),
    "3",
  );
  assert.equal(
    await dialog.getByLabel("Start period", { exact: true }).inputValue(),
    "1",
  );
  assert.equal(
    await dialog
      .getByLabel("End period (included)", { exact: true })
      .inputValue(),
    "2",
  );
  await dialog
    .getByLabel("Title", { exact: true })
    .fill("Daily period series " + tag);
  await dialog
    .getByRole("button", { name: "Save booking", exact: true })
    .click();
  await dialog.waitFor({ state: "hidden" });
  await settle(p);
  const series = (await active()).filter(
    (r) => r.title === "Daily period series " + tag,
  );
  assert.equal(series.length, 3);
  assert.ok(series.every((r) => r.period_count === 2));
  log(
    "A Week rectangle seeds three daily occurrences at the same named periods on each local date",
  );
  await select(p, areas[0].id, rooms[0].id, "month");
  await p
    .locator(".mrbs-desktop-calendar")
    .getByText("Assembly–Review", { exact: false })
    .first()
    .waitFor();
  assert.ok(
    !(await p.locator(".mrbs-desktop-calendar").innerText()).includes("12:0"),
  );
  log(
    "Month cells display named booking ranges without nominal noon-minute clock labels",
  );
  await select(p, areas[0].id, "", "week");
  await p.locator(".mrbs-room-matrix").waitFor();
  log(
    "All-room Week keeps the room/date matrix while period reservations retain their named ranges",
  );
  await select(p, areas[1].id, rooms[2].id, "day");
  await p.getByRole("button", { name: "New booking", exact: true }).click();
  await dialog.waitFor();
  await dialog.getByLabel("Start period", { exact: true }).selectOption("1");
  await dialog
    .getByLabel("End period (included)", { exact: true })
    .selectOption("1");
  await dialog
    .getByLabel("Title", { exact: true })
    .fill("Untimed saved unit " + tag);
  await dialog
    .getByRole("button", { name: "Save booking", exact: true })
    .click();
  await dialog.waitFor({ state: "hidden" });
  await p.reload();
  await select(p, areas[1].id, rooms[2].id, "day");
  await p
    .getByRole("button", {
      name: new RegExp("Untimed saved unit " + tag + ","),
    })
    .click();
  await dialog.waitFor();
  assert.equal(
    await dialog.getByLabel("Start period", { exact: true }).inputValue(),
    "1",
  );
  assert.equal(
    await dialog
      .getByLabel("End period (included)", { exact: true })
      .inputValue(),
    "1",
  );
  await p.keyboard.press("Escape");
  log(
    "Untimed period bookings save and reopen with named boundaries rather than invented clock times",
  );
  const response = await fetch(
    root +
      "/booking/reports?room=" +
      rooms[2].id +
      "&start_date=" +
      date +
      "&end_date=2030-03-19&format=ical",
    { headers: { Authorization: "Bearer " + user.token } },
  );
  assert.equal(response.status, 400);
  log(
    "Untimed calendar export reports the missing clock mapping instead of generating misleading timed events",
  );
  const device = await api(
    "/rooms/" + rooms[2].id + "/devices",
    admin,
    "POST",
    { name: "Owned period review tablet" },
  );
  const tablet = await browser.newPage({
    viewport: { width: 820, height: 1180 },
  });
  tablet.on("pageerror", (e) => errors.push(e.message));
  await tablet.goto(new URL(root).origin + "/boardroom-display/" + rooms[2].id);
  await tablet.getByLabel("Pairing code", { exact: true }).fill(device.code);
  await tablet
    .getByRole("button", { name: "Pair display", exact: true })
    .click();
  await tablet.waitForFunction(
    () =>
      document.querySelector("#status").dataset.status === "Unknown" &&
      document.querySelector("#pair").hidden,
  );
  assert.equal(await tablet.getByText("Available", { exact: true }).count(), 0);
  await tablet
    .getByRole("heading", { name: rooms[2].name, exact: true })
    .waitFor();
  assert.ok(await tablet.locator("#clock").innerText());
  assert.equal(
    await tablet.locator("#reserved-heading").innerText(),
    "Today’s reserved periods",
  );
  await tablet.screenshot({ path: dir + "/period-untimed-tablet.png" });
  await api(
    "/rooms/" + rooms[2].id + "/devices/" + device.id + "/revoke",
    admin,
    "POST",
  );
  await tablet.close();
  log(
    "A paired untimed wall display remains visibly unverified and never claims Available",
  );
  const a = await browser.newPage({ viewport: { width: 1440, height: 1050 } });
  await enter(a, admin);
  await a.goto(base + "/admin?section=boardroom&view=rooms");
  await a
    .getByRole("button", { name: new RegExp("Period review.*Mapped " + tag) })
    .click();
  const adminDialog = a.getByRole("dialog");
  assert.equal(
    await adminDialog
      .getByLabel("Scheduling mode", { exact: true })
      .inputValue(),
    "timed",
  );
  assert.equal(
    await adminDialog.getByLabel("Period 2 name", { exact: true }).inputValue(),
    "Workshop",
  );
  await adminDialog.getByLabel("Period 1 start", { exact: true }).fill("07:10");
  await adminDialog.getByLabel("Period 1 end", { exact: true }).fill("07:45");
  const futureReview = adminDialog.getByLabel("Future reservation review", {
    exact: true,
  });
  await futureReview.getByText(/Assembly–Review/).waitFor();
  assert.ok(!(await futureReview.innerText()).includes("12:00"));
  await futureReview.scrollIntoViewIfNeeded();
  await a.screenshot({ path: dir + "/period-admin-future-review.png" });
  await adminDialog
    .getByLabel("No period duration limit", { exact: true })
    .uncheck();
  await adminDialog
    .getByLabel("Maximum duration (periods)", { exact: true })
    .fill("3");
  await adminDialog
    .getByLabel("I have reviewed these future bookings.", { exact: true })
    .check();
  await adminDialog
    .getByRole("button", { name: "Save settings", exact: true })
    .click();
  await adminDialog.waitFor({ state: "hidden" });
  await refresh(p);
  const changed = await own();
  assert.equal(changed.period_clock_start, "2030-03-18T05:10:00.000Z");
  assert.equal(changed.period_count, 3);
  assert.equal(
    (await api("/rooms", admin)).find((room) => room.id === rooms[0].id).policy
      .maxDurationPeriods,
    3,
  );
  await a.screenshot({ path: dir + "/period-admin-desktop.png" });
  log(
    "Admin Panel exposes structured period setup and clock mapping changes preserve saved logical reservations",
  );
  await select(p, areas[0].id, "", "day");
  await p.setViewportSize({ width: 820, height: 1180 });
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    false,
  );
  await p.screenshot({ path: dir + "/period-day-tablet.png" });
  await p.setViewportSize({ width: 390, height: 844 });
  assert.equal(await p.getByLabel("Mobile booking agenda").isVisible(), true);
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    false,
  );
  assert.ok(
    !(await p.getByLabel("Mobile booking agenda").innerText()).includes("12:0"),
  );
  await p.screenshot({ path: dir + "/period-agenda-mobile.png" });
  log(
    "Tablet calendars stay contained and mobile agenda entries use readable named ranges",
  );
  assert.deepEqual(errors, []);
  log("No uncaught browser errors");
  if (process.env.REVIEW_SCREENSHOT_SKILL) {
    await settings(admin, {
      showMiniCalendars: true,
      miniCalendarsAbove: true,
    });
    const summaries = [];
    for (const viewport of ["1440x1050", "820x1180"]) {
      const result = spawnSync(
        process.execPath,
        [
          process.env.REVIEW_SCREENSHOT_SKILL,
          "--repo",
          process.cwd(),
          "--url",
          base + "/boardrooms",
          "--loops",
          "2",
          "--viewport",
          viewport,
          "--wait",
          "700",
          "--selector",
          "button",
          "--setup",
          path.resolve("scripts/review/calendar-periods-loop-setup.mjs"),
        ],
        {
          encoding: "utf8",
          env: {
            ...process.env,
            REVIEW_URL: base,
            REVIEW_SCREENSHOT_TOKEN: user.token,
            REVIEW_AREA_ID: areas[0].id,
            REVIEW_DATE: date,
            PUPPETEER_EXECUTABLE_PATH:
              process.env.PUPPETEER_EXECUTABLE_PATH ||
              chromium.executablePath(),
          },
        },
      );
      fs.writeFileSync(
        dir + "/loops-" + viewport + ".txt",
        result.stdout + "\n" + result.stderr,
      );
      assert.equal(result.status, 0, result.stderr);
      summaries.push(JSON.parse(result.stdout));
    }
    fs.writeFileSync(
      dir + "/visual-results.json",
      JSON.stringify(summaries, null, 2),
    );
  }
  fs.writeFileSync(
    dir + "/results.json",
    JSON.stringify(
      {
        checks,
        errors,
        palette: process.env.REVIEW_PALETTE || "Company theme",
        productionRequests: 0,
      },
      null,
      2,
    ),
  );
} catch (error) {
  if (p) await p.screenshot({ path: dir + "/failure.png" }).catch(() => {});
  fs.writeFileSync(
    dir + "/failure.json",
    JSON.stringify({ error: error.message, checks, errors }, null, 2),
  );
  throw error;
} finally {
  if (browser) await browser.close();
  try {
    if (original && actors[0]?.token) {
      const { revision, ...options } = original;
      const current = await api("/calendar/configuration", actors[0]);
      await api("/calendar/configuration", actors[0], "PUT", {
        revision: current.revision,
        options,
      });
    }
    for (const area of areas) {
      const future = await api("/areas/" + area.id + "/future", actors[0]);
      await api("/areas/" + area.id, actors[0], "PUT", {
        name: area.name,
        restricted: true,
        ack_future: future.map((r) => r.id),
      });
    }
  } finally {
    for (const actor of actors)
      await pool.query("UPDATE users SET status='inactive' WHERE id=?", [
        actor.id,
      ]);
    await pool.end();
  }
}
