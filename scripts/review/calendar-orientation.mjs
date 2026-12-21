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
const dir = path.resolve(
  process.env.REVIEW_OUTPUT || "tmp/calendar-orientation",
);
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
  password = "synthetic-orientation-review",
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
      email: `orientation-${role}-${tag}@example.invalid`,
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
  fs.writeFileSync(
    dir + "/configuration.original.private.json",
    JSON.stringify(original, null, 2),
  );
  for (const [name, horizontal] of [
    ["A horizontal", true],
    ["Z vertical", false],
  ]) {
    const nameWithTag = name + " " + tag;
    areas.push({
      ...(await api("/areas", admin, "POST", {
        name: nameWithTag,
        site: "Orientation review",
        policy: {
          timesAlongTop: horizontal,
          periods: [],
          open: "07:00",
          close: "18:00",
          slotMinutes: 30,
          defaultDurationMinutes: 60,
          defaultAllDay: false,
          forceSlots: true,
          maxAdvanceDays: 3660,
        },
      })),
      name: nameWithTag,
    });
  }
  for (const [index, name] of [
    [0, "First room"],
    [0, "Second room"],
    [1, "Other area room"],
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
    showSlotEndTime: false,
    rowLabelsBothSides: false,
    columnLabelsBothEnds: false,
    refreshSeconds: 0,
  });
  browser = await chromium.launch();
  p = await browser.newPage({ viewport: { width: 1440, height: 1050 } });
  await enter(p, user);
  if (process.env.REVIEW_PALETTE === "Dark Professional")
    assert.equal(
      await p
        .locator("html")
        .evaluate((element) => element.classList.contains("dark")),
      true,
    );
  await p.getByLabel("Calendar date").fill(date);
  await settle(p);
  assert.equal(
    await p
      .locator('[data-calendar-orientation="horizontal"] tbody tr')
      .count(),
    2,
  );
  assert.equal(await p.locator(".mrbs-slot-heading").count(), 22);
  log(
    "The area's horizontal setting puts times across the top and authorised rooms down the side",
  );
  assert.equal(await p.locator("[data-calendar-now]").count(), 2);
  const timeline = await p.locator("[data-calendar-now]").first().boundingBox();
  assert.ok(timeline.width <= 3 && timeline.height > 40);
  log(
    "The current-time marker follows the horizontal axis and retains a visible label",
  );
  const a = await browser.newPage({ viewport: { width: 1440, height: 1050 } });
  await enter(a, admin);
  await a.goto(base + "/admin?section=boardroom&view=rooms");
  await a
    .getByRole("button", {
      name: new RegExp("Orientation review.*A horizontal " + tag),
    })
    .click();
  const areaDialog = a.getByRole("dialog"),
    orientation = areaDialog.getByLabel(
      "Show times across the top in Day and single-room Week calendars",
      { exact: true },
    );
  await orientation.waitFor();
  assert.equal(await orientation.isChecked(), true);
  await orientation.uncheck();
  await areaDialog
    .getByRole("button", { name: "Save settings", exact: true })
    .click();
  await areaDialog.waitFor({ state: "hidden" });
  await refresh(p);
  assert.equal(
    await p.locator('[data-calendar-orientation="vertical"]').count(),
    1,
  );
  await areaPolicy(admin, areas[0], { timesAlongTop: true });
  await refresh(p);
  log(
    "Admin Panel area controls persist orientation and refresh the existing employee view",
  );
  const display = a.getByRole("region", {
    name: "Calendar display settings",
    exact: true,
  });
  await display
    .getByLabel("Default new areas to times across the top", { exact: true })
    .check();
  await display
    .getByRole("button", { name: "Save calendar settings", exact: true })
    .click();
  await display
    .getByText("Calendar settings saved.", { exact: true })
    .waitFor();
  await a.getByRole("button", { name: "Add site / area", exact: true }).click();
  const draft = a.getByRole("dialog");
  assert.equal(
    await draft
      .getByLabel(
        "Show times across the top in Day and single-room Week calendars",
        { exact: true },
      )
      .isChecked(),
    true,
  );
  const draftName = "B default draft " + tag;
  await draft.getByLabel("Name", { exact: true }).fill(draftName);
  await draft.getByLabel("Site", { exact: true }).fill("Orientation review");
  await settings(admin, { defaultTimesAlongTop: false });
  const createdArea = a.waitForResponse(
    (response) =>
      response.url().endsWith("/booking/areas") &&
      response.request().method() === "POST",
  );
  await draft
    .getByRole("button", { name: "Save settings", exact: true })
    .click();
  const added = (await (await createdArea).json()).data;
  areas.push({ id: added.id, name: draftName });
  await draft.waitFor({ state: "hidden" });
  assert.equal(
    (await api("/areas", admin)).find((area) => area.id === added.id).policy
      .timesAlongTop,
    true,
  );
  log(
    "New-area defaults prefill the admin form and an open draft keeps its explicit orientation after a concurrent default change",
  );
  const own = await api("/reservations", user, "POST", {
    room_id: rooms[0].id,
    title: "Editable axis booking " + tag,
    start: date + "T09:00",
    end: date + "T10:00",
  });
  const activeOwn = async () => {
    const rows = await api(
      "/reservations?area=" +
        areas[0].id +
        "&start_date=" +
        date +
        "&end_date=2030-03-19",
      user,
    );
    const found = rows.filter(
      (r) =>
        r.title === "Editable axis booking " + tag &&
        ["approved", "pending"].includes(r.status),
    );
    assert.equal(found.length, 1);
    return found[0];
  };
  await api("/reservations", admin, "POST", {
    room_id: rooms[0].id,
    title: "Hidden axis title " + tag,
    notes: "Private axis notes",
    private: true,
    start: date + "T11:00",
    end: date + "T12:00",
  });
  await refresh(p);
  assert.equal(
    (await p.locator("body").innerText()).includes("Hidden axis title " + tag),
    false,
  );
  await p
    .locator(".mrbs-desktop-calendar")
    .getByText("Busy", { exact: true })
    .waitFor();
  log(
    "Private bookings retain Busy/time-only visibility in the transposed timetable",
  );
  const free = await point(p, 0, 10.5);
  await p.mouse.click(free.x, free.y);
  const dialog = p.getByRole("dialog");
  await dialog.waitFor();
  assert.match(
    await dialog.getByLabel("start", { exact: true }).inputValue(),
    /T10:30/,
  );
  assert.match(
    await dialog.getByLabel("end", { exact: true }).inputValue(),
    /T11:30/,
  );
  await p.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  log(
    "Clicking horizontal free space snaps the start and applies the configured default duration",
  );
  await point(p, 0, 13);
  const from = await point(p, 0, 13.1);
  const lane1 = await p.locator('[data-calendar-column="1"]').boundingBox(),
    lane0 = await p.locator('[data-calendar-column="0"]').boundingBox();
  await drag(p, from, {
    x: lane0.x + (7.1 * lane0.width) / 11,
    y: lane1.y + lane1.height / 2,
  });
  await dialog.waitFor();
  await dialog
    .getByLabel("Title", { exact: true })
    .fill("Two-axis rooms " + tag);
  await dialog
    .getByRole("button", { name: "Save booking", exact: true })
    .click();
  await dialog.waitFor({ state: "hidden" });
  await settle(p);
  const created = await api(
    "/reservations?area=" +
      areas[0].id +
      "&start_date=" +
      date +
      "&end_date=2030-03-19",
    user,
  );
  assert.equal(
    created.filter((r) => r.title === "Two-axis rooms " + tag).length,
    2,
  );
  log(
    "A horizontal rectangle creates both selected rooms through the existing atomic multi-room flow",
  );
  await point(p, 0, 9);
  const handle = p.getByRole("button", {
    name: "Adjust end time for Editable axis booking " + tag,
    exact: true,
  });
  await handle.focus();
  const hb = await handle.boundingBox(),
    lb = await p.locator('[data-calendar-column="0"]').boundingBox();
  await drag(
    p,
    { x: hb.x + hb.width / 2, y: hb.y + hb.height / 2 },
    { x: lb.x + (5.1 * lb.width) / 11, y: hb.y + hb.height / 2 },
  );
  await p
    .getByRole("status")
    .filter({ hasText: "Booking time saved." })
    .waitFor();
  await settle(p);
  let current = await activeOwn();
  assert.equal(
    DateTime.fromISO(current.end)
      .setZone("Africa/Johannesburg")
      .toFormat("HH:mm"),
    "11:00",
  );
  const prior = await api("/reservations/" + own.ids[0], user);
  assert.equal(prior.status, "cancelled");
  assert.equal(
    DateTime.fromISO(prior.end)
      .setZone("Africa/Johannesburg")
      .toFormat("HH:mm"),
    "10:00",
  );
  log(
    "The right resize edge snaps and stops exactly at the next private reservation",
  );
  await handle.press("ArrowLeft");
  await p
    .getByRole("status")
    .filter({ hasText: "Booking time saved." })
    .waitFor();
  await settle(p);
  current = await activeOwn();
  assert.equal(
    DateTime.fromISO(current.end)
      .setZone("Africa/Johannesburg")
      .toFormat("HH:mm"),
    "10:30",
  );
  log(
    "Left/Right keyboard resizing follows the horizontal time axis by one configured slot",
  );
  const revision = current.revision,
    currentId = current.id;
  const fail = (route) =>
    route.request().method() === "PUT"
      ? route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({
            success: false,
            message: "Synthetic horizontal save failure",
          }),
        })
      : route.continue();
  await p.route("**/booking/reservations/" + currentId, fail);
  await handle.press("ArrowLeft");
  await p
    .getByRole("status")
    .filter({ hasText: "Synthetic horizontal save failure" })
    .waitFor();
  await p.unroute("**/booking/reservations/" + currentId, fail);
  assert.equal((await activeOwn()).id, currentId);
  assert.equal(
    (await api("/reservations/" + currentId, user)).revision,
    revision,
  );
  await handle.press("ArrowRight");
  await p
    .getByRole("status")
    .filter({ hasText: "Booking time saved." })
    .waitFor();
  await settle(p);
  log(
    "Failed horizontal edits retain the confirmed revision and a subsequent retry succeeds",
  );
  current = await activeOwn();
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const hold = async (route) => {
    if (route.request().method() === "PUT") await gate;
    await route.continue();
  };
  await p.route("**/booking/reservations/" + current.id, hold);
  await handle.press("ArrowLeft");
  await p
    .getByRole("status")
    .filter({ hasText: "Saving booking time…" })
    .waitFor();
  assert.equal(await handle.isDisabled(), true);
  assert.equal((await activeOwn()).id, current.id);
  release();
  await p
    .getByRole("status")
    .filter({ hasText: "Booking time saved." })
    .waitFor();
  await settle(p);
  await p.unroute("**/booking/reservations/" + current.id, hold);
  assert.equal(
    DateTime.fromISO((await activeOwn()).end)
      .setZone("Africa/Johannesburg")
      .toFormat("HH:mm"),
    "10:30",
  );
  log(
    "Horizontal pending edits disable controls and retain the server-confirmed occurrence until acknowledgement",
  );
  const staleStart = await point(p, 0, 16.1);
  await p.mouse.move(staleStart.x, staleStart.y);
  await p.mouse.down();
  await p.mouse.move(staleStart.x + 10, staleStart.y, { steps: 3 });
  await p.locator(".mrbs-drag-preview").waitFor();
  await areaPolicy(admin, areas[0], { timesAlongTop: false });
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
  await areaPolicy(admin, areas[0], { timesAlongTop: true });
  await refresh(p);
  log(
    "Changing the axis during selection cancels stale pointer coordinates with visible feedback",
  );
  await settings(admin, {
    showSlotEndTime: true,
    rowLabelsBothSides: true,
    columnLabelsBothEnds: true,
  });
  await refresh(p);
  const table = p.getByRole("table", {
    name: "Room availability by time",
    exact: true,
  });
  assert.equal(await table.locator("tfoot .mrbs-slot-heading").count(), 22);
  assert.equal(await table.locator("tbody .mrbs-last-label").count(), 2);
  assert.match(
    await table.locator("thead .mrbs-slot-heading").first().innerText(),
    /–/,
  );
  log(
    "Slot end times and repeated labels render at both ends of the horizontal grid",
  );
  await p.screenshot({ path: dir + "/horizontal-day-desktop.png" });
  await select(p, areas[0].id, rooms[0].id, "week");
  assert.equal(
    await p
      .locator('[data-calendar-orientation="horizontal"] tbody tr')
      .count(),
    7,
  );
  log(
    "Single-room Week transposes dates into rows while keeping the same time scale",
  );
  const weekFrom = await point(p, 0, 15.1),
    weekFirst = await p.locator('[data-calendar-column="0"]').boundingBox(),
    weekLast = await p.locator('[data-calendar-column="2"]').boundingBox();
  await drag(p, weekFrom, {
    x: weekFirst.x + (9.1 * weekFirst.width) / 11,
    y: weekLast.y + weekLast.height / 2,
  });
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
    .fill("Horizontal daily series " + tag);
  await dialog
    .getByRole("button", { name: "Save booking", exact: true })
    .click();
  await dialog.waitFor({ state: "hidden" });
  await settle(p);
  const series = await api(
    "/reservations?area=" +
      areas[0].id +
      "&start_date=" +
      date +
      "&end_date=2030-03-25",
    user,
  );
  assert.equal(
    series.filter((r) => r.title === "Horizontal daily series " + tag).length,
    3,
  );
  log(
    "A horizontal Week rectangle creates the complete daily series across the selected date rows",
  );
  await select(p, areas[0].id, "", "week");
  assert.equal(await p.locator(".mrbs-room-matrix tfoot").count(), 1);
  assert.equal(
    await p.locator(".mrbs-room-matrix tbody .mrbs-last-label").count(),
    2,
  );
  await select(p, areas[0].id, "", "month");
  assert.equal(await p.locator(".mrbs-month-matrix tfoot").count(), 1);
  log(
    "All-room Week/Month retain their date matrices and repeat the configured room/date labels",
  );
  await select(p, "", "", "day");
  assert.equal(
    await p.locator('[data-calendar-orientation="horizontal"]').count(),
    1,
  );
  assert.equal(
    await p.locator('[data-calendar-orientation="vertical"]').count(),
    1,
  );
  log(
    "Areas with different orientations keep independent layouts in the same Day view",
  );
  await select(p, areas[1].id, "", "day");
  const vertical = p.getByRole("table", {
    name: "Room availability by time",
    exact: true,
  });
  assert.equal(await vertical.locator("tfoot").count(), 1);
  assert.equal(await vertical.locator("tbody .mrbs-last-label").count(), 1);
  log(
    "Traditional time-down-the-side calendars retain repeated time and room labels",
  );
  const night = {
    ...(await api("/areas", admin, "POST", {
      name: "N overnight " + tag,
      site: "Orientation review",
      policy: {
        timesAlongTop: true,
        open: "21:00",
        close: "02:00",
        slotMinutes: 30,
        forceSlots: true,
        maxAdvanceDays: 3660,
      },
    })),
    name: "N overnight " + tag,
  };
  areas.push(night);
  const nightRoom = await api("/rooms", admin, "POST", {
    name: "Night room " + tag,
    area_id: night.id,
  });
  await api("/reservations", user, "POST", {
    room_id: nightRoom.id,
    title: "Overnight axis " + tag,
    start: date + "T23:00",
    end: "2030-03-19T01:00",
  });
  await refresh(p);
  await select(p, night.id);
  const nightLane = await p.locator('[data-calendar-column="0"]').boundingBox(),
    nightBooking = await p.locator(".mrbs-reservation-position").boundingBox();
  assert.ok(Math.abs(nightBooking.width / nightLane.width - 2 / 5) < 0.001);
  log(
    "Overnight horizontal reservations retain their real two-hour duration across midnight",
  );
  await select(p, areas[0].id);
  await p.setViewportSize({ width: 820, height: 1180 });
  await p.screenshot({ path: dir + "/horizontal-day-tablet.png" });
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    false,
  );
  await p.setViewportSize({ width: 390, height: 844 });
  assert.equal(await p.locator(".mrbs-desktop-calendar").isVisible(), false);
  assert.equal(await p.getByLabel("Mobile booking agenda").isVisible(), true);
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    false,
  );
  await p.screenshot({ path: dir + "/horizontal-agenda-mobile.png" });
  log(
    "Tablet scrolling stays inside the calendar and phones retain the readable agenda",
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
          path.resolve("scripts/review/calendar-orientation-loop-setup.mjs"),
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
  let restored = !original;
  try {
    if (original && actors[0]?.token) {
      const { revision, ...options } = original;
      const current = await api("/calendar/configuration", actors[0]);
      await api("/calendar/configuration", actors[0], "PUT", {
        revision: current.revision,
        options,
      });
      restored = true;
    }
  } finally {
    // Restrict only this run's fixtures even if HTTP throttling blocks cleanup.
    // History is retained, and configuration restoration is reported separately.
    const service = require("./src/booking/service");
    await service.transaction(async (conn) => {
      await conn.query(
        "SELECT id FROM booking_global_policy WHERE id=1 FOR UPDATE",
      );
      for (const area of [...areas].sort((a, b) => a.id.localeCompare(b.id))) {
        const [saved] = await conn.query(
          "SELECT name,site FROM booking_areas WHERE id=? FOR UPDATE",
          [area.id],
        );
        assert.equal(saved.site, "Orientation review");
        assert.ok(saved.name.endsWith(tag));
        await conn.query(
          "UPDATE booking_areas SET restricted=TRUE WHERE id=?",
          [area.id],
        );
      }
    });
    for (const actor of actors)
      await pool.query("UPDATE users SET status='inactive' WHERE id=?", [
        actor.id,
      ]);
    fs.writeFileSync(
      dir + "/cleanup.json",
      JSON.stringify(
        {
          configurationRestored: restored,
          restrictedOwnedAreas: areas.length,
          deactivatedOwnedActors: actors.length,
          productionWrites: 0,
        },
        null,
        2,
      ),
    );
    await pool.end();
  }
}
