import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import { userColorPresets } from "../../src/lib/theme-presets.ts";
const require = createRequire(
  new URL("../../backend/package.json", import.meta.url),
);
const { query, pool } = require("./src/database/connection"),
  bcrypt = require("bcryptjs");
assert.equal(process.env.DB_NAME, "company_intranet_quota_ui_review");
assert.equal(process.env.DB_HOST, "127.0.0.1");
assert.equal(process.env.DB_PORT, "3317");
const base = "http://127.0.0.1:5202",
  apiRoot = "http://127.0.0.1:3202/api";
const dir = path.resolve("tmp/quota-browser"),
  tag = randomUUID().slice(0, 8),
  actors = [],
  areas = [],
  checks = [],
  errors = [];
fs.mkdirSync(dir + "/browser-temp", { recursive: true });
process.env.TEMP = dir + "/browser-temp";
process.env.TMP = process.env.TEMP;
let browser;
const pass = (message) => {
  checks.push(message);
  console.log("PASS", message);
};
async function api(route, actor, method = "GET", body) {
  const response = await fetch(apiRoot + route, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + actor.token,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const value = await response.json();
  assert.equal(
    response.status,
    200,
    JSON.stringify({ route, status: response.status, message: value.message }),
  );
  assert.ok(value.success);
  return value.data;
}
async function actor(role) {
  const id = randomUUID(),
    email = id + "@example.invalid",
    password = "synthetic-slot-review";
  await query(
    "INSERT INTO users(id,email,name,password,role,status)VALUES(?,?,?,?,?,'active')",
    [id, email, "Quota review " + role, await bcrypt.hash(password, 4), role],
  );
  const response = await fetch(apiRoot + "/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  }).then((r) => r.json());
  assert.ok(response.success);
  const value = { id, email, password, token: response.data.token };
  actors.push(value);
  return value;
}
async function login(page, account) {
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(base);
  await page.getByLabel("Email", { exact: true }).fill(account.email);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/dashboard");
}
async function form(page, room, start = "09:07", end = "09:33") {
  await page.getByRole("button", { name: "New booking", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Booking room", { exact: true })
    .selectOption(room.id);
  await dialog
    .getByLabel("Title", { exact: true })
    .fill("Quota UI meeting " + tag);
  await dialog.getByLabel("start", { exact: true }).fill("2030-03-18T" + start);
  await dialog.getByLabel("end", { exact: true }).fill("2030-03-18T" + end);
  return dialog;
}
async function preview(dialog) {
  await dialog
    .getByRole("button", { name: "Preview conflicts", exact: true })
    .focus();
  await dialog
    .getByRole("button", { name: "Preview conflicts", exact: true })
    .press("Enter");
  await dialog
    .getByText("occurrence(s), no conflicts", { exact: false })
    .waitFor();
}
let savedGlobal;
try {
  savedGlobal = (
    await query("SELECT policy FROM booking_global_policy WHERE id=1")
  )[0].policy;
  const admin = await actor("admin"),
    user = await actor("user");
  const area = await api("/booking/areas", admin, "POST", {
    name: "Quota area " + tag,
    site: "Local quota UI",
    timezone: "Africa/Johannesburg",
    policy: { open: "08:00", close: "18:00", maxAdvanceDays: null },
  });
  areas.push(area.id);
  const room = await api("/booking/rooms", admin, "POST", {
    name: "Quota room " + tag,
    area_id: area.id,
  });
  browser = await chromium.launch({
    executablePath:
      "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: true,
  });
  let context = await browser.newContext({
      viewport: { width: 1440, height: 1050 },
    }),
    page = await context.newPage();
  await login(page, admin);
  await page.goto(base + "/admin?section=boardroom&view=rooms");
  const globalBox = page
    .locator("details")
    .filter({
      has: page
        .locator("summary")
        .getByText("Global booking quotas and policies", { exact: true }),
    })
    .first();
  await globalBox.locator("summary").first().click();
  await globalBox
    .locator("summary")
    .getByText("Booking quotas", { exact: true })
    .click();
  await globalBox.getByLabel("Enable day count quota", { exact: true }).check();
  await globalBox.getByLabel("day Booking count", { exact: true }).fill("0");
  await globalBox
    .getByLabel("Enable day duration quota", { exact: true })
    .check();
  await globalBox
    .getByLabel("day Clock time (seconds)", { exact: true })
    .fill("0");
  const exemptions = globalBox
    .locator("fieldset")
    .filter({
      has: page
        .locator("legend")
        .getByText("Count exemptions", { exact: true }),
    });
  await exemptions.getByLabel("External", { exact: true }).check();
  let failOnce = true;
  const failRoute = async (route) => {
    if (route.request().method() === "PUT" && failOnce) {
      failOnce = false;
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          success: false,
          message: "Controlled quota save failure",
        }),
      });
    } else await route.continue();
  };
  await page.route("**/booking/global-policy", failRoute);
  await globalBox
    .getByRole("button", { name: "Save global policy", exact: true })
    .click();
  await page
    .getByRole("alert")
    .getByText("Controlled quota save failure", { exact: true })
    .waitFor();
  assert.equal(
    globalBox.getByLabel("day Booking count", { exact: true })
      ? await globalBox
          .getByLabel("day Booking count", { exact: true })
          .inputValue()
      : null,
    "0",
  );
  assert.deepEqual(await api("/booking/global-policy", admin), {});
  pass(
    "Global quota save failure preserves the zero-limit draft and does not claim success or change server policy",
  );
  const save = globalBox.getByRole("button", {
    name: "Save global policy",
    exact: true,
  });
  await save.focus();
  await save.press("Enter");
  await globalBox
    .getByRole("status")
    .getByText("Global booking policy saved", { exact: true })
    .waitFor();
  await page.unroute("**/booking/global-policy", failRoute);
  const actual = await api("/booking/global-policy", admin);
  assert.deepEqual(actual.quotas.day, { count: 0, minutes: 0 });
  assert.deepEqual(actual.quotaCountExemptTypes, ["External"]);
  assert.equal(actual.quotaDurationExemptTypes, undefined);
  pass(
    "Keyboard retry confirms persisted enabled zero count/time with independent count exemption",
  );
  await globalBox.getByLabel("day Booking count", { exact: true }).scrollIntoViewIfNeeded();
  await globalBox.getByLabel("day Booking count", { exact: true }).focus();
  await page.screenshot({
    path: dir + "/global-quotas-desktop.png",
    fullPage: false,
  });
  await globalBox.locator("summary").first().click();
  await page
    .getByRole("button", {
      name: new RegExp("^Local quota UI.*Quota area " + tag),
    })
    .click();
  let dialog = page.getByRole("dialog");
  await dialog
    .locator("summary")
    .getByText("Booking quotas", { exact: true })
    .click();
  await dialog.getByLabel("Enable day count quota", { exact: true }).check();
  await dialog.getByLabel("day Booking count", { exact: true }).fill("2");
  await dialog.getByLabel("Enable day duration quota", { exact: true }).check();
  await dialog
    .getByLabel("day Clock time (seconds)", { exact: true })
    .fill("90");
  await dialog
    .locator("fieldset")
    .filter({
      has: page
        .locator("legend")
        .getByText("Count exemptions", { exact: true }),
    })
    .getByLabel("External", { exact: true })
    .check();
  await dialog
    .getByRole("button", { name: "Save settings", exact: true })
    .click();
  await dialog.waitFor({ state: "hidden" });
  const configured = (await api("/booking/rooms", admin)).find(
    (value) => value.id === room.id,
  );
  assert.deepEqual(configured.policy.quotas.day, { count: 2, minutes: 1.5 });
  assert.deepEqual(configured.policy.quotaCountExemptTypes, ["External"]);
  assert.equal(configured.policy.quotaDurationExemptTypes, undefined);
  pass(
    "Area quota controls persist 90-second precision and propagate effective limits to its room",
  );
  await context.close();
  context = await browser.newContext({
    viewport: { width: 1440, height: 1050 },
  });
  page = await context.newPage();
  await login(page, user);
  await page.goto(base + "/boardrooms");
  await page.getByLabel("Site / area", { exact: true }).selectOption(area.id);
  await page.getByLabel("Room", { exact: true }).selectOption(room.id);
  dialog = await form(page, room, "09:00", "09:01:30");
  await dialog
    .getByRole("button", { name: "Preview conflicts", exact: true })
    .click();
  await dialog
    .getByText(/global booking quota exceeded/)
    .waitFor();
  assert.equal(
    (
      await query("SELECT id FROM booking_reservations WHERE room_id=?", [
        room.id,
      ])
    ).length,
    0,
  );
  pass(
    "Employee preview shows the global zero-limit rejection without writing a reservation",
  );
  await api("/booking/global-policy", admin, "PUT", {});
  await dialog.getByLabel("end", { exact: true }).fill("2030-03-18T09:02");
  await dialog
    .getByRole("button", { name: "Preview conflicts", exact: true })
    .click();
  await dialog
    .getByText(/area booking quota exceeded/)
    .waitFor();
  await dialog.getByLabel("end", { exact: true }).fill("2030-03-18T09:01:30");
  await preview(dialog);
  await page.screenshot({
    path: dir + "/employee-quota-preview-desktop.png",
    fullPage: false,
  });
  pass(
    "Area duration preview rejects two minutes and accepts exactly 90 seconds after the global policy changes",
  );
  await dialog
    .getByRole("button", { name: "Save booking", exact: true })
    .click();
  await dialog.waitFor({ state: "hidden" });
  const rows = await query(
    "SELECT start_utc_ms,end_utc_ms FROM booking_reservations WHERE room_id=? AND status='approved'",
    [room.id],
  );
  assert.equal(rows.length, 1);
  assert.equal(
    Number(rows[0].end_utc_ms) - Number(rows[0].start_utc_ms),
    90000,
  );
  pass(
    "Actual employee Save confirms the exact second-precision interval on the server",
  );
  await context.close();
  context = await browser.newContext({
    viewport: { width: 1440, height: 1050 },
  });
  page = await context.newPage();
  await api("/preferences/use_admin_theme", admin, "PUT", { value: false });
  await api("/preferences/theme_colors", admin, "PUT", {
    value: userColorPresets.find((value) => value.name === "Dark Professional")
      .colors,
  });
  await login(page, admin);
  await page.goto(base + "/admin?section=boardroom&view=rooms");
  await page
    .getByRole("button", {
      name: new RegExp("^Local quota UI.*Quota area " + tag),
    })
    .click();
  dialog = page.getByRole("dialog");
  await dialog
    .locator("summary")
    .getByText("Booking quotas", { exact: true })
    .click();
  await dialog.getByLabel("day Clock time (seconds)", { exact: true }).scrollIntoViewIfNeeded();
  await dialog.getByLabel("day Clock time (seconds)", { exact: true }).focus();
  await page.waitForTimeout(300);
  await page.screenshot({
    path: dir + "/area-quotas-dark-desktop.png",
    fullPage: false,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await dialog.getByLabel("day Clock time (seconds)", { exact: true }).scrollIntoViewIfNeeded();
  await dialog.getByLabel("day Clock time (seconds)", { exact: true }).focus();
  await page.waitForTimeout(300);
  const geometry = await dialog.evaluate((element) => {
    const r = element.getBoundingClientRect();
    return {
      top: r.top,
      bottom: r.bottom,
      width: r.width,
      height: r.height,
      viewport: innerHeight,
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: innerWidth,
      background: getComputedStyle(element).backgroundColor,
    };
  });
  fs.writeFileSync(
    dir + "/phone-geometry.json",
    JSON.stringify(geometry, null, 2),
  );
  assert.ok(
    geometry.top >= -1 &&
      geometry.bottom <= geometry.viewport + 1 &&
      geometry.documentWidth <= geometry.viewportWidth + 1,
    JSON.stringify(geometry),
  );
  assert.equal(geometry.background, "rgb(15, 23, 42)");
  const fieldBox = await dialog.getByLabel("day Clock time (seconds)", { exact: true }).boundingBox();
  assert.ok(fieldBox && fieldBox.y >= geometry.top && fieldBox.y + fieldBox.height <= geometry.bottom, JSON.stringify(fieldBox));
  await page.screenshot({
    path: dir + "/area-quotas-dark-phone.png",
    fullPage: false,
  });
  pass(
    "Saved dark theme and keyboard quota controls fit desktop and phone with a scrolling bounded dialog",
  );
  assert.deepEqual(errors, []);
  fs.writeFileSync(
    dir + "/results.json",
    JSON.stringify(
      {
        frontendCommit: "5637d171d087311857f9206fa642c4809e712974",
        backendCommit: "5637d171d087311857f9206fa642c4809e712974",
        checks,
        errors,
        productionRequests: 0,
      },
      null,
      2,
    ),
  );
} catch (error) {
  if (browser)
    for (const context of browser.contexts())
      for (const page of context.pages()) {
        await page
          .screenshot({ path: dir + "/failure.png", fullPage: false })
          .catch(() => {});
        fs.writeFileSync(
          dir + "/failure.txt",
          await page
            .locator("body")
            .innerText()
            .catch(() => ""),
        );
      }
  throw error;
} finally {
  if (browser) await browser.close();
  if (savedGlobal !== undefined)
    await query("UPDATE booking_global_policy SET policy=? WHERE id=1", [
      typeof savedGlobal === "string"
        ? savedGlobal
        : JSON.stringify(savedGlobal),
    ]);
  for (const area of areas)
    await query(
      "UPDATE booking_areas SET restricted=TRUE,active=FALSE WHERE id=?",
      [area],
    );
  for (const actor of actors)
    await query("UPDATE users SET status='inactive' WHERE id=?", [actor.id]);
  fs.writeFileSync(
    dir + "/cleanup.json",
    JSON.stringify(
      {
        deactivatedOwnedAreas: areas.length,
        deactivatedOwnedActors: actors.length,
        globalPolicyRestored: true,
        productionRequests: 0,
      },
      null,
      2,
    ),
  );
  await pool.end();
}
