import fs from "node:fs";
import assert from "node:assert/strict";
import path from "node:path";
import { createRequire } from "node:module";
import { chromium } from "playwright";
const require = createRequire(import.meta.url);
const { query, pool } = require("../../backend/src/database/connection.js");
if (process.env.DB_NAME !== "company_intranet_quick_access_review" || process.env.DB_PORT !== "3317") throw Error("Guarded review database required");
const fixture = JSON.parse(fs.readFileSync("tmp/quick-access-fixture.json"));
const base = "http://127.0.0.1:5221", api = "http://127.0.0.1:3221/api", checks = [], errors = [];
fs.mkdirSync("tmp/browser", { recursive: true });
process.env.TMP = process.env.TEMP = path.resolve("tmp/browser");
const browser = await chromium.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", headless: true });
async function session(role, viewport = { width: 1440, height: 1000 }) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(base);
  await page.getByLabel("Email", { exact: true }).fill(fixture.actors[role].email);
  await page.getByLabel("Password", { exact: true }).fill(fixture.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/dashboard");
  await page.waitForSelector("#quick-access-title");
  return { context, page };
}
async function titles(page) {
  await page.waitForFunction(() => !document.querySelector('[role="status"]')?.textContent?.includes("Loading shortcuts"));
  return page.locator('section[aria-labelledby="quick-access-title"] a .font-semibold').allTextContents();
}
async function profile(page) { await page.goto(base + "/profile"); await page.waitForSelector("#personal-quick-access-0"); }
async function save(page, company = false) {
  const card = page.locator(company ? "#company-quick-access" : "#personal-quick-access");
  await card.getByRole("button", { name: company ? "Save company shortcuts" : "Save my shortcuts", exact: true }).click();
  await card.getByRole("status").filter({ hasText: "Saved." }).waitFor();
}
async function select(page, ids, company = false) {
  await page.locator(company ? "#company-quick-access" : "#personal-quick-access").getByRole("button", { name: "Clear selection", exact: true }).click();
  for (let index = 0; index < ids.length; index++) await page.locator(`#${company ? "company" : "personal"}-quick-access-${index}`).selectOption(ids[index]);
}
async function dashboard(page) { await page.goto(base + "/dashboard"); await page.waitForFunction(() => !!document.querySelector('#quick-access-title') || !!document.querySelector('main') && !document.body.innerText.includes('Loading shortcuts')); await page.waitForTimeout(500); }
async function run() {
  await query("UPDATE settings SET setting_value='null',setting_type='json' WHERE setting_key='quick_access_resource_ids'");
  for (const actor of Object.values(fixture.actors)) await query("DELETE FROM user_preferences WHERE user_id=? AND pref_key='quick_access_resource_ids'", [actor.id]);
  const employee = await session("user");
  assert.deepEqual(await titles(employee.page), ["Staff Directory", "Policies", "IT Helpdesk"]);
  checks.push("Unconfigured dashboard uses existing resource ordering, up to three links");
  await profile(employee.page);
  await select(employee.page, [fixture.links[3].id, fixture.links[0].id, fixture.links[2].id]);
  await employee.page.getByRole("button", { name: "Move shortcut 2 up", exact: true }).focus();
  await employee.page.keyboard.press("Enter");
  await save(employee.page);
  await dashboard(employee.page);
  assert.deepEqual(await titles(employee.page), ["Staff Directory", "Holiday Calendar", "IT Helpdesk"]);
  checks.push("Profile choices and keyboard reordering save confirmed personal order");
  const reopened = await session("user");
  assert.deepEqual(await titles(reopened.page), ["Staff Directory", "Holiday Calendar", "IT Helpdesk"]);
  await reopened.context.close();
  checks.push("Another browser session reopens the same persisted personal shortcuts");
  await profile(employee.page);
  await employee.page.locator("#personal-quick-access").getByRole("button", { name: "Clear selection", exact: true }).click();
  await save(employee.page);
  await dashboard(employee.page);
  assert.equal(await employee.page.locator("#quick-access-title").count(), 0);
  checks.push("Explicit empty personal override hides Quick Access instead of restoring defaults");
  await profile(employee.page);
  await employee.page.getByRole("button", { name: "Use company defaults", exact: true }).click();
  await employee.page.getByRole("status").filter({ hasText: "Saved. You are using company defaults." }).waitFor();
  await dashboard(employee.page);
  assert.deepEqual(await titles(employee.page), ["Staff Directory", "Policies", "IT Helpdesk"]);
  checks.push("Reset is server-confirmed and restores automatic company fallback");
  const admin = await session("admin");
  await admin.page.goto(base + "/admin");
  await admin.page.getByRole("button", { name: "URLs", exact: true }).click();
  await admin.page.waitForSelector("#company-quick-access-0");
  await select(admin.page, [fixture.links[4].id, fixture.links[3].id, fixture.links[1].id], true);
  let failCompany = true;
  await admin.page.route(api + "/settings/quick_access_resource_ids", async route => {
    if (route.request().method() === "PUT" && failCompany) { failCompany = false; await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ success: false, message: "Controlled review save failure" }) }); }
    else await route.continue();
  });
  await admin.page.getByRole("button", { name: "Save company shortcuts", exact: true }).click();
  await admin.page.locator("#company-quick-access").getByRole("alert").waitFor();
  assert.equal(await admin.page.locator("#company-quick-access-0").inputValue(), fixture.links[4].id);
  assert.equal(await admin.page.locator("#company-quick-access").getByText(/^Saved\./).count(), 0);
  await admin.page.getByRole("button", { name: "Retry saving shortcuts", exact: true }).click();
  await admin.page.locator("#company-quick-access").getByRole("status").filter({ hasText: "Saved." }).waitFor();
  await admin.page.screenshot({ path: "tmp/browser/company-desktop.png", fullPage: false });
  checks.push("Admin company defaults preserve failed draft, avoid premature Saved, and retry successfully");
  await dashboard(employee.page);
  assert.deepEqual(await titles(employee.page), ["Restricted Benefits", "Holiday Calendar", "Policies"]);
  checks.push("Inherited dashboard follows the administrator's ordered company selection");
  const second = await session("second");
  assert.deepEqual(await titles(second.page), ["Holiday Calendar", "Policies"]);
  await profile(second.page);
  assert.ok(!(await second.page.locator("#personal-quick-access-0 option").allTextContents()).some(label => label.includes("Restricted")));
  checks.push("Restricted company shortcuts are filtered without backfill; profile lists permitted resources only");
  await select(second.page, [fixture.links[2].id, fixture.links[0].id]);
  let failPersonal = true;
  await second.page.route(api + "/preferences/quick_access_resource_ids", async route => {
    if (route.request().method() === "PUT" && failPersonal) { failPersonal = false; await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ success: false, message: "Controlled review save failure" }) }); }
    else await route.continue();
  });
  await second.page.getByRole("button", { name: "Save my shortcuts", exact: true }).click();
  await second.page.locator("#personal-quick-access").getByRole("alert").waitFor();
  assert.equal(await second.page.locator("#personal-quick-access-0").inputValue(), fixture.links[2].id);
  await second.page.getByRole("button", { name: "Retry saving shortcuts", exact: true }).focus();
  await second.page.keyboard.press("Enter");
  await second.page.locator("#personal-quick-access").getByRole("status").filter({ hasText: "Saved." }).waitFor();
  await dashboard(second.page);
  assert.deepEqual(await titles(second.page), ["IT Helpdesk", "Staff Directory"]);
  await dashboard(employee.page);
  assert.deepEqual(await titles(employee.page), ["Restricted Benefits", "Holiday Calendar", "Policies"]);
  checks.push("Personal save failure/retry preserves draft and other accounts' defaults");
  await query("DELETE FROM user_groups WHERE user_id=? AND group_id=?", [fixture.actors.user.id, fixture.group]);
  await employee.page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await employee.page.waitForFunction(() => !document.querySelector('section[aria-labelledby="quick-access-title"]')?.textContent?.includes("Restricted Benefits"));
  await employee.page.waitForTimeout(600);
  assert.deepEqual(await titles(employee.page), ["Holiday Calendar", "Policies"]);
  await profile(employee.page);
  assert.ok(!(await employee.page.locator("#personal-quick-access-0 option").allTextContents()).some(label => label.includes("Restricted")));
  checks.push("Current server group removal takes effect on focus with the same signed-in session");
  await query("INSERT INTO user_groups(user_id,group_id) VALUES (?,?)", [fixture.actors.user.id, fixture.group]);
  await profile(second.page);
  await second.page.getByRole("button", { name: "Custom Theme", exact: true }).click();
  await second.page.getByText("Dark Professional", { exact: true }).click();
  const colorSave = second.page.waitForResponse(response => response.url().endsWith("/preferences/bulk") && response.request().method() === "POST");
  await second.page.getByRole("button", { name: "Save Color Preferences", exact: true }).click();
  assert.equal((await (await colorSave).json()).success, true);
  checks.push("Saved user Dark Professional theme applies through existing profile controls");
  await second.page.setViewportSize({ width: 390, height: 844 });
  await second.page.locator("#personal-quick-access").scrollIntoViewIfNeeded();
  const bounds = await second.page.locator("#personal-quick-access").boundingBox();
  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 391);
  const controls = await second.page.locator("#personal-quick-access select, #personal-quick-access button").evaluateAll(elements => elements.map(element => { const rect = element.getBoundingClientRect(); return { left: rect.left, right: rect.right }; }));
  assert.ok(controls.every(rect => rect.left >= 0 && rect.right <= 391), "Every selector and reorder/action button fits the phone");
  await second.page.locator("#personal-quick-access-0").focus();
  await second.page.screenshot({ path: "tmp/browser/profile-phone.png", fullPage: false });
  await second.page.setViewportSize({ width: 1440, height: 1000 });
  await second.page.locator("#personal-quick-access").scrollIntoViewIfNeeded();
  await second.page.screenshot({ path: "tmp/browser/profile-desktop.png", fullPage: false });
  checks.push("Profile selectors/actions fit a 390px phone and retain keyboard focus");
  await second.page.setViewportSize({ width: 390, height: 844 });
  await dashboard(second.page);
  const boxes = await second.page.locator('section[aria-labelledby="quick-access-title"] a').evaluateAll(elements => elements.map(element => ({ top: element.getBoundingClientRect().top, left: element.getBoundingClientRect().left, width: element.getBoundingClientRect().width })));
  assert.ok(boxes[1].top > boxes[0].top && boxes.every(box => box.left >= 0 && box.left + box.width <= 390));
  await second.page.screenshot({ path: "tmp/browser/dashboard-phone.png", fullPage: false });
  checks.push("Phone dashboard stacks the configured shortcuts within the viewport");
  assert.deepEqual(errors, []);
  fs.writeFileSync("tmp/browser/results.json", JSON.stringify({ passed: checks.length, failed: 0, checks, uncaught: errors }, null, 2));
  console.log(JSON.stringify({ passed: checks.length, failed: 0, checks }));
  await employee.context.close(); await admin.context.close(); await second.context.close();
}
try { await run(); }
finally {
  await query("INSERT IGNORE INTO user_groups(user_id,group_id) VALUES (?,?)", [fixture.actors.user.id, fixture.group]);
  await browser.close(); await pool.end();
}
