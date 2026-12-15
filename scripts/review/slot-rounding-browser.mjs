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
assert.equal(process.env.DB_NAME, "company_intranet_rounding_ui_review");
assert.equal(process.env.DB_HOST, "127.0.0.1");
assert.equal(process.env.DB_PORT, "3317");
const base = "http://127.0.0.1:5198",
  apiRoot = "http://127.0.0.1:3198/api";
const dir = path.resolve("tmp/slot-rounding-browser"),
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
    [id, email, "Slot review " + role, await bcrypt.hash(password, 4), role],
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
    .fill("Rounded UI meeting " + tag);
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
try {
  const admin = await actor("admin"),
    user = await actor("user");
  const area = await api("/booking/areas", admin, "POST", {
    name: "Slot rounding " + tag,
    site: "Local rounding UI",
    timezone: "Africa/Johannesburg",
    policy: {
      open: "08:00",
      close: "18:00",
      slotMinutes: 20,
      slotAlignment: "free",
      maxAdvanceDays: null,
    },
  });
  areas.push(area.id);
  const room = await api("/booking/rooms", admin, "POST", {
    name: "Rounding room " + tag,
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
  await page
    .getByRole("button", { name: new RegExp("^Rounding room " + tag) })
    .click();
  let dialog = page.getByRole("dialog");
  const alignment = dialog.getByLabel("Submitted clock times", {
    exact: false,
  });
  await alignment.selectOption("round");
  await alignment.focus();
  await page.screenshot({
    path: dir + "/admin-rounding-desktop.png",
    fullPage: true,
  });
  await dialog
    .getByRole("button", { name: "Save settings", exact: true })
    .click();
  await dialog.waitFor({ state: "hidden" });
  let configured = (await api("/booking/rooms", admin)).find(
    (value) => value.id === room.id,
  );
  assert.equal(configured.policy.slotAlignment, "round");
  assert.equal(configured.policy.forceSlots, false);
  pass(
    "Admin Panel room policy saves outward rounding with legacy strict enforcement disabled",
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
  dialog = await form(page, room);
  await dialog
    .getByText("Preview shows the reserved start and end.", { exact: false })
    .waitFor();
  await preview(dialog);
  await dialog
    .getByText("2030-03-18T09:00:00 – 2030-03-18T09:40:00", { exact: true })
    .waitFor();
  assert.equal(
    (
      await query("SELECT id FROM booking_reservations WHERE room_id=?", [
        room.id,
      ])
    ).length,
    0,
  );
  await page.screenshot({
    path: dir + "/employee-preview-desktop.png",
    fullPage: true,
  });
  pass(
    "Keyboard preview shows both normalized boundaries, retains the draft, and writes no reservation",
  );
  await page.route(
    "**/booking/reservations",
    (route) =>
      route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          success: false,
          message: "Controlled save interruption",
        }),
      }),
    { times: 1 },
  );
  await dialog
    .getByRole("button", { name: "Save booking", exact: true })
    .click();
  await dialog
    .getByText("Controlled save interruption", { exact: true })
    .waitFor();
  assert.equal(
    await dialog.getByLabel("start", { exact: true }).inputValue(),
    "2030-03-18T09:07",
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
  assert.equal(Number(rows[0].start_utc_ms), Date.parse("2030-03-18T07:00Z"));
  assert.equal(Number(rows[0].end_utc_ms), Date.parse("2030-03-18T07:40Z"));
  pass(
    "Failed save preserves off-grid work; retry reserves exactly the previewed interval",
  );
  dialog = await form(page, room, "09:33", "09:45");
  await dialog
    .getByRole("button", { name: "Preview conflicts", exact: true })
    .click();
  await dialog.getByText("Conflicts", { exact: false }).last().waitFor();
  assert.equal(
    (
      await query(
        "SELECT id FROM booking_reservations WHERE room_id=? AND status='approved'",
        [room.id],
      )
    ).length,
    1,
  );
  pass(
    "Rounding-induced conflict is visible in the actual form and preserves the confirmed reservation",
  );
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await api("/preferences/use_admin_theme", user, "PUT", { value: false });
  await api("/preferences/theme_colors", user, "PUT", {
    value: userColorPresets.find(
      (preset) => preset.name === "Dark Professional",
    ).colors,
  });
  await page.reload();
  dialog = await form(page, room, "10:07", "10:33");
  await preview(dialog);
  await page.screenshot({
    path: dir + "/employee-preview-dark-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(250);
  const geometry = await dialog.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return {
      top: rect.top,
      bottom: rect.bottom,
      height: rect.height,
      viewport: innerHeight,
      scrollTop: element.scrollTop,
    };
  });
  fs.writeFileSync(
    dir + "/phone-geometry.json",
    JSON.stringify(geometry, null, 2),
  );
  assert.ok(
    geometry.top >= -1 && geometry.bottom <= geometry.viewport + 1,
    JSON.stringify(geometry),
  );
  await dialog
    .getByRole("button", { name: "Preview conflicts", exact: true })
    .focus();
  await page.screenshot({
    path: dir + "/employee-preview-dark-phone.png",
    fullPage: true,
  });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
  assert.ok(
    await dialog.evaluate(
      (element) => element.getBoundingClientRect().width <= innerWidth,
    ),
  );
  pass(
    "Saved Dark Professional preview and keyboard focus remain readable on desktop and phone without document overflow",
  );
  assert.deepEqual(errors, []);
  fs.writeFileSync(
    dir + "/results.json",
    JSON.stringify(
      {
        frontendCommit: "818991f6c1ab26741c8e79b42f11c89a20e63b42",
        backendCommit: "b045c43ff0fbbbe3f4196b2165f1c5a59d287058",
        checks,
        errors,
        productionWrites: 0,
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
          .screenshot({ path: dir + "/failure.png", fullPage: true })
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
  for (const area of areas)
    await query("UPDATE booking_areas SET restricted=TRUE WHERE id=?", [area]);
  for (const actor of actors)
    await query("UPDATE users SET status='inactive' WHERE id=?", [actor.id]);
  fs.writeFileSync(
    dir + "/cleanup.json",
    JSON.stringify(
      {
        restrictedOwnedAreas: areas.length,
        deactivatedOwnedActors: actors.length,
        configurationChanged: false,
        productionWrites: 0,
      },
      null,
      2,
    ),
  );
  await pool.end();
}
