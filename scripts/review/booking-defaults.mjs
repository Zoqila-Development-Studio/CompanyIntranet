import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import { spawnSync } from "node:child_process";
const require = createRequire(
    new URL("../../backend/package.json", import.meta.url),
  ),
  { query, pool } = require("./src/database/connection"),
  bcrypt = require("bcryptjs");
const root = process.env.REVIEW_API || "http://127.0.0.1:3190/api",
  base = process.env.REVIEW_URL || "http://127.0.0.1:5190",
  dir = path.resolve(process.env.REVIEW_OUTPUT || "tmp/booking-defaults");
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
  throw Error("Use isolated local databases, services and tmp artifacts");
fs.mkdirSync(dir + "/browser-temp", { recursive: true });
process.env.TEMP = dir + "/browser-temp";
process.env.TMP = process.env.TEMP;
const tag = randomUUID().slice(0, 8),
  actors = [],
  areas = [],
  rooms = [],
  checks = [],
  errors = [],
  day = "2030-03-18";
let original, browser;
const log = (message) => {
  checks.push(message);
  console.log("PASS", message);
};
async function api(route, actor, method = "GET", body) {
  const response = await fetch(root + "/booking" + route, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + actor.token,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const value = await response.json();
  assert.ok(
    response.ok && value.success,
    JSON.stringify({ status: response.status, message: value.message }),
  );
  return value.data;
}
async function settings(actor, changes) {
  const { revision, ...options } = await api("/calendar/configuration", actor);
  return api("/calendar/configuration", actor, "PUT", {
    revision,
    options: { ...options, ...changes },
  });
}
async function actor(role) {
  const id = randomUUID(),
    email = id + "@example.invalid",
    password = "synthetic-default-review";
  await query(
    "INSERT INTO users(id,email,name,password,role,status) VALUES(?,?,?,?,?,'active')",
    [
      id,
      email,
      "Default review " + role + " " + tag,
      await bcrypt.hash(password, 4),
      role,
    ],
  );
  const login = await fetch(root + "/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  }).then((r) => r.json());
  assert.ok(login.success);
  const user = { id, token: login.data.token };
  actors.push(user);
  return user;
}
async function enter(page, actor, url = "/boardrooms") {
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(base);
  await page.evaluate(
    (token) => localStorage.setItem("auth_token", token),
    actor.token,
  );
  await page.goto(base + url);
}
async function select(page, area, room, date = day) {
  await page.getByLabel("Site / area", { exact: true }).selectOption(area);
  await page.getByLabel("Room", { exact: true }).selectOption(room);
  await page.getByLabel("View", { exact: true }).selectOption("day");
  await page.getByLabel("Calendar date").fill(date);
  await page.waitForFunction(
    () =>
      document.querySelector("[data-calendar-view]") &&
      !document.querySelector('[aria-busy="true"]'),
  );
}
async function createArea(admin, name, policy) {
  const area = await api("/areas", admin, "POST", {
    name: name + " " + tag,
    site: "Booking defaults review",
    policy: {
      timesAlongTop: false,
      minAdvanceMinutes: null,
      maxAdvanceDays: null,
      minCancelMinutes: null,
      maxCancelDays: null,
      maxDurationMinutes: null,
      ...policy,
    },
  });
  areas.push(area);
  const room = await api("/rooms", admin, "POST", {
    name: name + " room " + tag,
    area_id: area.id,
  });
  rooms.push(room);
  return { area, room };
}
async function drag(page, first, last) {
  await first.hover();
  const a = await first.boundingBox(),
    b = await last.boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
  await page.mouse.up();
  await page.getByRole("dialog").waitFor();
}
try {
  const admin = await actor("admin"),
    user = await actor("user");
  if (process.env.REVIEW_PALETTE) {
    const { userColorPresets } = await import("../../src/lib/theme-presets.ts");
    const preset = userColorPresets.find(
      (preset) => preset.name === process.env.REVIEW_PALETTE,
    );
    assert.ok(preset);
    for (const account of [admin, user])
      for (const [key, value] of [
        ["use_admin_theme", false],
        ["theme_colors", preset.colors],
      ]) {
        const response = await fetch(root + "/preferences/" + key, {
          method: "PUT",
          headers: {
            Authorization: "Bearer " + account.token,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ value }),
        }).then((response) => response.json());
        assert.ok(response.success);
      }
  }
  original = await api("/calendar/configuration", admin);
  fs.writeFileSync(
    dir + "/configuration.original.private.json",
    JSON.stringify(original, null, 2),
  );
  await settings(admin, {
    defaultDurationPeriods: 3,
    newAreaPolicy: {},
    defaultTimesAlongTop: false,
    defaultView: "day",
    hiddenDays: [],
    rememberSelection: false,
  });
  const definitions = ["Assembly", "Workshop", "Review", "Wrap-up"].map(
    (name) => ({ name }),
  );
  const period = await createArea(admin, "Periods", { periods: definitions }),
    clock = await createArea(admin, "Clock", {
      defaultDurationMinutes: 90,
      open: "08:00",
      close: "17:00",
    }),
    overnight = await createArea(admin, "Overnight", {
      open: "22:00",
      close: "06:00",
      defaultDurationMinutes: 90,
      allowMultiDay: true,
    }),
    capped = await createArea(admin, "Limited", {
      periods: definitions,
      maxDurationPeriods: 2,
      defaultAllDay: true,
    });
  browser = await chromium.launch();
  const a = await browser.newPage({
      viewport: { width: 1440, height: 1050 },
      locale: "en-GB",
    }),
    p = await browser.newPage({
      viewport: { width: 1440, height: 1050 },
      locale: "en-GB",
    });
  await enter(a, admin, "/admin?section=boardroom&view=rooms");
  const config = a.getByRole("region", {
    name: "Calendar display settings",
    exact: true,
  });
  await config
    .getByLabel("Default booking length (periods)", { exact: true })
    .fill("3");
  const defaults = config.getByRole("group", {
    name: "New area booking defaults",
    exact: true,
  });
  await defaults
    .getByLabel("Scheduling mode", { exact: true })
    .selectOption("timed");
  await defaults.getByLabel("Period 2 end", { exact: true }).fill("00:00");
  assert.equal(
    JSON.parse(
      await defaults
        .getByLabel("Advanced new-area policy defaults", { exact: true })
        .inputValue(),
    ).periods[1].end,
    "24:00",
  );
  log(
    "Timed period controls preserve a midnight end as 24:00 before changing scheduling mode",
  );
  await defaults
    .getByLabel("Scheduling mode", { exact: true })
    .selectOption("named");
  await defaults.getByLabel("Period 1 name", { exact: true }).fill("Morning");
  await defaults.getByLabel("Period 2 name", { exact: true }).fill("Afternoon");
  await defaults
    .getByLabel("Default clock duration (minutes)", { exact: true })
    .fill("75");
  await defaults
    .getByLabel("Default new bookings to All day when room policy allows", {
      exact: true,
    })
    .check();
  await defaults
    .getByText("Advanced new-area defaults", { exact: true })
    .click();
  const raw = defaults.getByLabel("Advanced new-area policy defaults", {
      exact: true,
    }),
    policy = {
      ...JSON.parse(await raw.inputValue()),
      maxDurationMinutes: null,
      maxDurationPeriods: null,
      minAdvanceMinutes: null,
      maxAdvanceDays: null,
    };
  await raw.fill('{"periods":{}}');
  await defaults
    .getByRole("button", { name: "Apply policy JSON", exact: true })
    .click();
  await defaults
    .getByRole("alert")
    .filter({ hasText: "Periods must be a list" })
    .waitFor();
  assert.ok(
    await config
      .getByRole("button", { name: "Save calendar settings", exact: true })
      .isDisabled(),
  );
  assert.ok(
    await defaults.getByLabel("Scheduling mode", { exact: true }).isDisabled(),
  );
  log(
    "Malformed advanced defaults preserve the draft and cannot crash controls or save stale settings",
  );
  await raw.fill(JSON.stringify(policy));
  assert.ok(
    await config
      .getByRole("button", { name: "Save calendar settings", exact: true })
      .isDisabled(),
  );
  await defaults
    .getByRole("button", { name: "Apply policy JSON", exact: true })
    .click();
  await config
    .getByRole("button", { name: "Save calendar settings", exact: true })
    .click();
  await config.getByText("Calendar settings saved.", { exact: true }).waitFor();
  log(
    "Admin controls persist the global period length and staged structured/advanced new-area defaults",
  );
  const unchanged = (await api("/rooms", admin)).find(
    (room) => room.id === clock.room.id,
  );
  assert.equal(unchanged.policy.defaultDurationMinutes, 90);
  assert.equal(unchanged.policy.defaultAllDay, false);
  log(
    "Saving new-area defaults leaves existing area/room policy values unchanged",
  );
  await a.getByRole("button", { name: "Add site / area", exact: true }).click();
  let dialog = a.getByRole("dialog");
  await dialog
    .getByLabel("Name", { exact: true })
    .fill("Inherited defaults " + tag);
  await dialog
    .getByLabel("Site", { exact: true })
    .fill("Booking defaults review");
  assert.equal(
    await dialog.getByLabel("Scheduling mode", { exact: true }).inputValue(),
    "named",
  );
  assert.equal(
    await dialog
      .getByLabel("Default clock duration (minutes)", { exact: true })
      .inputValue(),
    "75",
  );
  assert.ok(
    await dialog
      .getByLabel("Default bookings to All day", { exact: true })
      .isChecked(),
  );
  await dialog
    .getByRole("button", { name: "Save settings", exact: true })
    .click();
  await dialog.waitFor({ state: "hidden" });
  const inherited = (await api("/areas", admin)).find(
    (area) => area.name === "Inherited defaults " + tag,
  );
  assert.ok(inherited);
  areas.push(inherited);
  const inheritedRoom = await api("/rooms", admin, "POST", {
    name: "Inherited room " + tag,
    area_id: inherited.id,
  });
  rooms.push(inheritedRoom);
  log(
    "The new-area form previews copied settings and saves the selected scheduling mode and All Day preference",
  );
  await a.getByRole("button", { name: "Add room", exact: true }).click();
  dialog = a.getByRole("dialog");
  await dialog
    .getByLabel("Room area", { exact: true })
    .selectOption(clock.area.id);
  assert.equal(
    await dialog
      .getByLabel("Default clock duration (minutes)", { exact: true })
      .inputValue(),
    "90",
  );
  await dialog
    .getByLabel("Room area", { exact: true })
    .selectOption(inherited.id);
  assert.equal(
    await dialog
      .getByLabel("Default clock duration (minutes)", { exact: true })
      .inputValue(),
    "75",
  );
  assert.ok(
    await dialog
      .getByLabel("Default bookings to All day", { exact: true })
      .isChecked(),
  );
  await a.keyboard.press("Escape");
  log(
    "New room drafts follow the selected area’s inherited duration and All Day settings",
  );
  await enter(p, user);
  await select(p, period.area.id, period.room.id);
  await p.getByRole("button", { name: "New booking", exact: true }).click();
  dialog = p.getByRole("dialog");
  assert.equal(
    await dialog.getByLabel("Start period", { exact: true }).inputValue(),
    "0",
  );
  assert.equal(
    await dialog
      .getByLabel("End period (included)", { exact: true })
      .inputValue(),
    "2",
  );
  assert.ok(!(await dialog.getByLabel("All day", { exact: true }).isChecked()));
  log(
    "An existing period area adopts the global three-unit default without changing its saved policy",
  );
  await dialog.getByLabel("All day", { exact: true }).check();
  assert.equal(
    await dialog
      .getByLabel("End period (included)", { exact: true })
      .inputValue(),
    "3",
  );
  assert.ok(
    await dialog.getByLabel("Start period", { exact: true }).isDisabled(),
  );
  assert.ok(
    !(await dialog.getByLabel("Start date", { exact: true }).isDisabled()),
  );
  await dialog.getByLabel("All day", { exact: true }).uncheck();
  assert.equal(
    await dialog
      .getByLabel("End period (included)", { exact: true })
      .inputValue(),
    "2",
  );
  log(
    "Period All Day expands to all named units, keeps dates editable and restores the previous range",
  );
  await dialog
    .getByLabel("Title", { exact: true })
    .fill("Default period reservation " + tag);
  await p.screenshot({ path: dir + "/default-period-desktop.png" });
  await dialog
    .getByRole("button", { name: "Save booking", exact: true })
    .click();
  await dialog.waitFor({ state: "hidden" });
  const saved = (
    await api(
      "/reservations?room=" +
        period.room.id +
        "&start_date=2030-03-01&end_date=2030-04-01",
      user,
    )
  ).find((row) => row.title === "Default period reservation " + tag);
  assert.equal(saved.period_count, 3);
  log(
    "Saving confirms the complete default period range through the room-locked API",
  );
  await select(p, period.area.id, period.room.id, "2030-03-19");
  const cells = p.locator('[data-calendar-column="0"] .mrbs-free-space');
  await cells.nth(1).click();
  dialog = p.getByRole("dialog");
  assert.equal(
    await dialog.getByLabel("Start period", { exact: true }).inputValue(),
    "1",
  );
  assert.equal(
    await dialog
      .getByLabel("End period (included)", { exact: true })
      .inputValue(),
    "3",
  );
  await p.keyboard.press("Escape");
  await drag(p, cells.nth(1), cells.nth(2));
  dialog = p.getByRole("dialog");
  assert.equal(
    await dialog
      .getByLabel("End period (included)", { exact: true })
      .inputValue(),
    "2",
  );
  await p.keyboard.press("Escape");
  log(
    "A calendar click uses the default duration while an explicit dragged range retains its selected endpoints",
  );
  await select(p, capped.area.id, capped.room.id);
  await p.getByRole("button", { name: "New booking", exact: true }).click();
  dialog = p.getByRole("dialog");
  assert.equal(
    await dialog
      .getByLabel("End period (included)", { exact: true })
      .inputValue(),
    "1",
  );
  assert.equal(await dialog.getByLabel("All day", { exact: true }).count(), 0);
  await p.keyboard.press("Escape");
  log(
    "A two-period limit caps the default in period units and suppresses an invalid All Day preference",
  );
  await select(p, clock.area.id, clock.room.id);
  await p.getByRole("button", { name: "New booking", exact: true }).click();
  dialog = p.getByRole("dialog");
  assert.ok(
    /T09:30(?::00)?$/.test(
      await dialog.getByLabel("end", { exact: true }).inputValue(),
    ),
  );
  await dialog.getByLabel("All day", { exact: true }).check();
  assert.equal(
    await dialog.getByLabel("First booking day", { exact: true }).inputValue(),
    day,
  );
  assert.equal(
    await dialog.getByLabel("Last booking day", { exact: true }).inputValue(),
    day,
  );
  await dialog.getByLabel("All day", { exact: true }).uncheck();
  assert.ok(
    /T09:30(?::00)?$/.test(
      await dialog.getByLabel("end", { exact: true }).inputValue(),
    ),
  );
  await p.keyboard.press("Escape");
  log(
    "Clock defaults use the saved duration and All Day restores the original clock range",
  );
  await select(p, overnight.area.id, overnight.room.id);
  await p.getByRole("button", { name: "New booking", exact: true }).click();
  dialog = p.getByRole("dialog");
  await dialog.getByLabel("All day", { exact: true }).check();
  assert.equal(
    await dialog.getByLabel("Last booking day", { exact: true }).inputValue(),
    day,
  );
  assert.ok((await dialog.innerText()).includes("19 Mar 2030"));
  await dialog
    .getByLabel("Last booking day", { exact: true })
    .fill("2030-03-19");
  assert.ok((await dialog.innerText()).includes("20 Mar 2030"));
  await p.keyboard.press("Escape");
  log(
    "Overnight All Day uses operating-day dates and displays the next-day closing boundary",
  );
  await select(p, inherited.id, inheritedRoom.id);
  await p.getByRole("button", { name: "New booking", exact: true }).click();
  dialog = p.getByRole("dialog");
  assert.ok(await dialog.getByLabel("All day", { exact: true }).isChecked());
  assert.ok(
    await dialog.getByLabel("Start period", { exact: true }).isDisabled(),
  );
  await dialog.getByLabel("All day", { exact: true }).uncheck();
  assert.equal(
    await dialog
      .getByLabel("End period (included)", { exact: true })
      .inputValue(),
    "1",
  );
  await p.setViewportSize({ width: 820, height: 1180 });
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await p.screenshot({ path: dir + "/default-all-day-tablet.png" });
  await p.keyboard.press("Escape");
  log(
    "Copied period All Day defaults reopen correctly and the tablet form fits the viewport",
  );
  await settings(admin, { defaultDurationPeriods: 1 });
  await select(p, period.area.id, period.room.id);
  await p
    .getByRole("button", { name: "Refresh availability", exact: true })
    .click();
  await p.waitForFunction(() => !document.querySelector('[aria-busy="true"]'));
  await p.getByRole("button", { name: "New booking", exact: true }).click();
  dialog = p.getByRole("dialog");
  assert.equal(
    await dialog
      .getByLabel("End period (included)", { exact: true })
      .inputValue(),
    "0",
  );
  await p.keyboard.press("Escape");
  await p
    .getByRole("button", {
      name: new RegExp("Default period reservation " + tag + ","),
    })
    .click();
  dialog = p.getByRole("dialog");
  assert.equal(
    await dialog
      .getByLabel("End period (included)", { exact: true })
      .inputValue(),
    "2",
  );
  await p.keyboard.press("Escape");
  log(
    "A refreshed global default affects new forms while existing reservations retain their original range",
  );
  await a.reload();
  await a
    .getByRole("region", { name: "Calendar display settings", exact: true })
    .getByLabel("Default booking length (periods)", { exact: true })
    .waitFor();
  await a
    .getByRole("group", { name: "New area booking defaults", exact: true })
    .scrollIntoViewIfNeeded();
  await a.screenshot({ path: dir + "/new-area-defaults-admin.png" });
  if (process.env.REVIEW_SCREENSHOT_SKILL) {
    await settings(admin, { defaultDurationPeriods: 3 });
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
          "--selector",
          "[data-calendar-view]",
          "--setup",
          path.resolve("scripts/review/booking-defaults-loop-setup.mjs"),
        ],
        {
          env: {
            ...process.env,
            REVIEW_SCREENSHOT_TOKEN: user.token,
            REVIEW_AREA_ID: period.area.id,
            REVIEW_ROOM_ID: period.room.id,
            REVIEW_DATE: "2030-03-19",
          },
          encoding: "utf8",
          maxBuffer: 10e6,
        },
      );
      fs.writeFileSync(
        dir + "/loops-" + viewport + ".txt",
        result.stdout + "\n" + result.stderr,
      );
      assert.equal(result.status, 0, result.stderr);
      const summary = JSON.parse(result.stdout);
      const events = fs
        .readFileSync(path.join(summary.runRoot, "console.jsonl"), "utf8")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line));
      assert.deepEqual(
        events.filter((event) =>
          ["error", "pageerror", "requestfailed"].includes(event.type),
        ),
        [],
      );
      summaries.push(summary);
    }
    fs.writeFileSync(
      dir + "/visual-results.json",
      JSON.stringify(summaries, null, 2),
    );
  }
  fs.writeFileSync(
    dir + "/fixture.json",
    JSON.stringify(
      { tag, periodArea: period.area.id, periodRoom: period.room.id },
      null,
      2,
    ),
  );
  assert.deepEqual(errors, []);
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
  fs.writeFileSync(
    dir + "/failure-errors.json",
    JSON.stringify(errors, null, 2),
  );
  if (browser)
    for (const [index, context] of browser.contexts().entries())
      for (const page of context.pages()) {
        await page
          .screenshot({ path: dir + "/failure-" + index + ".png" })
          .catch(() => {});
        fs.writeFileSync(
          dir + "/failure-" + index + ".txt",
          await page
            .locator("body")
            .innerText()
            .catch(() => ""),
        );
      }
  throw error;
} finally {
  if (browser) await browser.close();
  const admin = actors[0];
  let restored = !original;
  try {
    if (original && admin) {
      const { revision, ...options } = original;
      await settings(admin, options);
      restored = true;
    }
  } finally {
    // Fixture cleanup uses only this allowlisted loopback review database and
    // owned IDs. It remains available when HTTP limits reject another request.
    const service = require("./src/booking/service");
    await service.transaction(async (conn) => {
      await conn.query(
        "SELECT id FROM booking_global_policy WHERE id=1 FOR UPDATE",
      );
      for (const area of [...areas].sort((a, b) => a.id.localeCompare(b.id))) {
        const rows = await conn.query(
          "SELECT name,site FROM booking_areas WHERE id=? FOR UPDATE",
          [area.id],
        );
        assert.equal(rows[0].site, "Booking defaults review");
        assert.ok(rows[0].name.endsWith(tag));
        await conn.query(
          "UPDATE booking_areas SET restricted=TRUE WHERE id=?",
          [area.id],
        );
      }
    });
    for (const actor of actors)
      await query("UPDATE users SET status='inactive' WHERE id=?", [actor.id]);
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
