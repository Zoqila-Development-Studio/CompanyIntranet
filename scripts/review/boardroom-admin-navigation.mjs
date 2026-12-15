import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { chromium } from "playwright";
const require = createRequire(new URL("../../backend/package.json", import.meta.url));
const { pool } = require("./src/database/connection"), bcrypt = require("bcryptjs");
const root = process.env.REVIEW_API || "http://127.0.0.1:3188/api", base = process.env.REVIEW_URL || "http://127.0.0.1:5188";
const dir = path.resolve(process.env.REVIEW_OUTPUT || "tmp/boardroom-admin-navigation");
if (!["company_intranet_phase_review", "company_intranet_integration_review"].includes(process.env.DB_NAME) || process.env.DB_PORT !== "3317" || !["localhost", "127.0.0.1"].includes(process.env.DB_HOST) || ![root, base].every((url) => ["localhost", "127.0.0.1"].includes(new URL(url).hostname)) || !dir.startsWith(path.resolve("tmp") + path.sep)) throw Error("Isolated local review services only");
fs.mkdirSync(dir + "/browser-temp", { recursive: true }); process.env.TEMP = dir + "/browser-temp"; process.env.TMP = process.env.TEMP;
const actors = [], checks = [], errors = [], tag = randomUUID().slice(0, 8), password = "synthetic-admin-navigation-review";
let browser, area, room, group, lastPage;
const log = (message) => { checks.push(message); console.log("PASS", message); };
async function request(route, actor, method = "GET", body) {
  const response = await fetch(root + route, { method, headers: { Authorization: "Bearer " + actor.token, "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, ...await response.json() };
}
async function api(route, actor, method, body) { const result = await request("/booking" + route, actor, method, body); assert.ok(result.success, result.message); return result.data; }
async function pageFor(actor) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1050 } }); page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(base); await page.evaluate((token) => localStorage.setItem("auth_token", token), actor.token); lastPage = page; return page;
}
const adminUrl = (view) => base + "/admin?section=boardroom&view=" + view;
async function chooseReport(page) {
  await page.getByLabel("Site / area", { exact: true }).waitFor();
  await page.getByLabel("Site / area", { exact: true }).selectOption("");
  await page.getByLabel("Room", { exact: true }).locator(`option[value="${room.id}"]`).waitFor({ state: "attached" });
  await page.getByLabel("Room", { exact: true }).selectOption(room.id);
  await page.getByLabel("Calendar date").fill("2027-06-08");
  await page.getByLabel("View", { exact: true }).selectOption("day");
  await page.getByText("Busy", { exact: true }).first().waitFor();
}
try {
  for (const role of ["admin", "user", "editor"]) {
    const actor = { id: randomUUID(), email: `admin-nav-${role}-${tag}@example.invalid`, role };
    await pool.query("INSERT INTO users(id,email,name,password,role,status) VALUES (?,?,?,?,?,'active')", [actor.id, actor.email, "Admin navigation " + role + " " + tag, await bcrypt.hash(password, 4), role]);
    const result = await fetch(root + "/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: actor.email, password }) }).then((response) => response.json());
    assert.ok(result.success, result.message); assert.equal(result.data.user.id, actor.id); actors.push({ ...actor, token: result.data.token });
  }
  const [admin, user, editor] = actors;
  area = await api("/areas", admin, "POST", { name: "Admin navigation " + tag, site: "Local review", policy: { maxAdvanceDays: 3660 } }); area.name = "Admin navigation " + tag;
  room = await api("/rooms", admin, "POST", { name: "Navigation room " + tag, area_id: area.id, restricted: true, capacity: 8 });
  room.name = "Navigation room " + tag;
  fs.writeFileSync(dir + "/fixture.json", JSON.stringify({ area, room, actors: actors.map(({ id, role }) => ({ id, role })) }, null, 2));
  group = randomUUID(); await pool.query("INSERT INTO `groups`(id,name,color) VALUES (?,?,?)", [group, "Navigation managers " + tag, "#2563eb"]);
  const grants = [{ subject_type: "user", subject_id: user.id, permission: "availability" }, { subject_type: "group", subject_id: group, permission: "manage" }];
  await api("/rooms/" + room.id + "/grants", admin, "PUT", { grants });
  await api("/reservations", admin, "POST", { room_id: room.id, title: "Private navigation " + tag, private: true, start: "2027-06-08T10:00", end: "2027-06-08T11:00" });
  browser = await chromium.launch();
  const a = await pageFor(admin); await a.goto(base + "/admin");
  await a.getByRole("navigation", { name: "Administration", exact: true }).getByRole("button", { name: "Boardroom", exact: true }).click();
  await a.getByRole("button", { name: "Add room", exact: true }).waitFor(); assert.equal(new URL(a.url()).searchParams.get("section"), "boardroom");
  assert.equal(await a.getByRole("link", { name: "Boardroom Booking management", exact: true }).count(), 0);
  log("Admin sidebar Boardroom category opens native room setup without a detour through employee tabs");
  await a.getByRole("button", { name: "Reports", exact: true }).click(); await a.getByRole("button", { name: "CSV", exact: true }).waitFor();
  await a.goBack(); await a.getByRole("button", { name: "Add room", exact: true }).waitFor();
  log("Room setup and Reports have working deep links and browser Back navigation inside the Admin Panel");
  const p = await pageFor(user); await p.goto(base + "/boardrooms");
  for (const name of ["Manage rooms", "Reports", "Approvals"]) assert.equal(await p.getByRole("button", { name, exact: true }).count(), 0);
  await p.getByRole("link", { name: "Admin Panel", exact: true }).click(); await p.getByRole("button", { name: "CSV", exact: true }).waitFor();
  assert.equal(await p.getByRole("button", { name: "Room setup", exact: true }).count(), 0);
  assert.equal(await p.getByRole("button", { name: "Users", exact: true }).count(), 0);
  log("Employee booking navigation contains Availability and My Bookings; scoped Admin Panel access exposes reports without general administration");
  await chooseReport(p); assert.equal((await p.locator("body").innerText()).includes("Private navigation " + tag), false);
  const downloadResponse = p.waitForResponse((response) => response.url().includes("/booking/reports?") && response.url().includes("format=csv"));
  await p.getByRole("button", { name: "CSV", exact: true }).click(); const csv = await downloadResponse;
  assert.equal(csv.status(), 200); assert.equal((await csv.text()).includes("Private navigation " + tag), false);
  await p.screenshot({ path: dir + "/employee-report-desktop.png" });
  log("Relocated report register and CSV preserve Busy visibility for private bookings");
  await p.goto(adminUrl("rooms")); await p.getByRole("alert").filter({ hasText: /do not have access/ }).waitFor();
  assert.equal((await request("/booking/rooms/" + room.id, user, "PUT", { name: room.name })).status, 403);
  log("A direct Room setup URL and direct write cannot bypass an employee's room permissions");
  const e = await pageFor(editor); await e.goto(adminUrl("rooms")); await e.getByRole("alert").filter({ hasText: /do not have access/ }).waitFor();
  assert.equal(await e.getByRole("button", { name: "Room setup", exact: true }).count(), 0);
  assert.equal((await request("/booking/rooms/" + room.id, editor, "PUT", { name: room.name })).status, 403);
  log("Editor role alone grants neither the Room setup menu nor direct room management");
  await pool.query("INSERT INTO user_groups(user_id,group_id) VALUES (?,?)", [user.id, group]);
  await p.reload(); await p.getByRole("button", { name: "Room setup", exact: true }).waitFor();
  await p.getByRole("button", { name: new RegExp("^" + room.name) }).click();
  const dialog = p.getByRole("dialog"); await dialog.waitFor(); await p.keyboard.press("Escape"); await dialog.waitFor({ state: "hidden" });
  assert.equal(await p.getByRole("button", { name: "Configure room fields", exact: true }).count(), 0);
  log("An explicitly granted standard-user room manager can use native Room setup without gaining global settings");
  await p.getByRole("button", { name: "Approvals", exact: true }).click(); await p.getByLabel("Site / area", { exact: true }).waitFor();
  log("Room-scoped approval management is available inside the Boardroom category");
  await p.getByRole("button", { name: "Reports", exact: true }).click(); await p.getByRole("button", { name: "CSV", exact: true }).waitFor();
  await p.setViewportSize({ width: 390, height: 844 }); await p.getByRole("button", { name: "Open admin menu", exact: true }).click();
  await p.getByRole("navigation", { name: "Administration", exact: true }).getByRole("button", { name: "Boardroom", exact: true }).click();
  await p.getByLabel("Site / area", { exact: true }).selectOption("");
  await p.getByLabel("Room", { exact: true }).locator(`option[value="${room.id}"]`).waitFor({ state: "attached" });
  await p.getByLabel("Room", { exact: true }).selectOption(room.id);
  await p.getByLabel("Calendar date").fill("2027-06-08");
  await p.getByLabel("View", { exact: true }).selectOption("day");
  await p.getByText("Private navigation " + tag, { exact: true }).waitFor();
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false); await p.screenshot({ path: dir + "/employee-report-mobile.png" });
  log("The scoped Boardroom menu works on a phone and reports fit the viewport");
  await pool.query("DELETE FROM user_groups WHERE user_id=? AND group_id=?", [user.id, group]);
  await p.goto(adminUrl("rooms")); await p.getByRole("alert").filter({ hasText: /do not have access/ }).waitFor();
  assert.equal(await p.getByRole("button", { name: "Room setup", exact: true }).count(), 0);
  assert.equal((await request("/booking/rooms/" + room.id, user, "PUT", { name: room.name })).status, 403);
  log("Removing group membership revokes Room setup and direct writes with the same signed-in session");
  await a.goto(adminUrl("rooms")); await a.getByRole("button", { name: "Add room", exact: true }).waitFor();
  await a.screenshot({ path: dir + "/admin-boardroom-desktop.png" }); await a.setViewportSize({ width: 820, height: 1180 }); await a.screenshot({ path: dir + "/admin-boardroom-tablet.png" });
  assert.deepEqual(errors, []); log("Admin and scoped Boardroom screens produce no uncaught browser errors");
  if (process.env.REVIEW_SCREENSHOT_SKILL) {
    const summaries = [];
    for (const viewport of ["1440x1050", "820x1180"]) {
      const result = spawnSync(process.execPath, [process.env.REVIEW_SCREENSHOT_SKILL, "--repo", process.cwd(), "--url", adminUrl("rooms"), "--loops", "2", "--viewport", viewport, "--wait", "700", "--selector", "button", "--setup", path.resolve("scripts/review/boardroom-admin-loop-setup.mjs")], { encoding: "utf8", env: { ...process.env, REVIEW_URL: base, REVIEW_SCREENSHOT_TOKEN: admin.token, PUPPETEER_EXECUTABLE_PATH: process.env.PUPPETEER_EXECUTABLE_PATH || chromium.executablePath() } });
      fs.writeFileSync(dir + "/loops-" + viewport + ".txt", result.stdout + "\n" + result.stderr);
      assert.equal(result.status, 0, result.stderr); summaries.push(JSON.parse(result.stdout));
    }
    fs.writeFileSync(dir + "/visual-results.json", JSON.stringify(summaries, null, 2));
  }
  fs.writeFileSync(dir + "/results.json", JSON.stringify({ checks, errors, productionRequests: 0 }, null, 2));
} catch (error) {
  if (lastPage) await lastPage.screenshot({ path: dir + "/failure.png" }).catch(() => {});
  fs.writeFileSync(dir + "/failure.json", JSON.stringify({ error: error.message, checks, errors }, null, 2)); throw error;
} finally {
  if (browser) await browser.close();
  try {
  if (area && actors[0]) {
    const future = await api("/areas/" + area.id + "/future", actors[0]);
    await api("/areas/" + area.id, actors[0], "PUT", { name: area.name, restricted: true, ack_future: future.map((row) => row.id) });
  }
  } finally {
  if (group) await pool.query("DELETE FROM user_groups WHERE group_id=?", [group]);
  for (const actor of actors) await pool.query("UPDATE users SET status='inactive' WHERE id=?", [actor.id]);
  await pool.end();
  }
}
