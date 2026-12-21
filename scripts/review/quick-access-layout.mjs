import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { chromium } from "playwright";
const fixture = JSON.parse(fs.readFileSync("tmp/quick-access-fixture.json"));
process.env.TMP = process.env.TEMP = path.resolve("tmp/browser");
const browser = await chromium.launch({ headless: true, executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" });
const checks = [], errors = [], geometry = [];
async function login(role) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage(); page.on("pageerror", error => errors.push(error.message));
  await page.goto("http://127.0.0.1:5221");
  await page.getByLabel("Email", { exact: true }).fill(fixture.actors[role].email);
  await page.getByLabel("Password", { exact: true }).fill(fixture.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/dashboard");
  return { page, context };
}
async function inspect(page, company, width, height) {
  await page.setViewportSize({ width, height });
  const id = company ? "company-quick-access" : "personal-quick-access";
  await page.waitForSelector(`#${id}-0`);
  await page.locator(`#${id}`).scrollIntoViewIfNeeded();
  await page.locator(`#${id}-0`).focus();
  const result = await page.locator(`#${id}`).evaluate(card => ({
    fieldsetMinWidth: getComputedStyle(card.querySelector("fieldset")).minWidth,
    background: getComputedStyle(card).backgroundColor,
    focused: document.activeElement.id,
    controls: [...card.querySelectorAll("select,button")].map(element => { const rect = element.getBoundingClientRect(); return { tag: element.tagName, name: element.getAttribute("aria-label") || element.id || element.textContent, left: rect.left, right: rect.right }; }),
  }));
  assert.equal(result.fieldsetMinWidth, "0px", "The committed intrinsic-width fix is served");
  assert.equal(result.focused, `${id}-0`);
  assert.ok(result.controls.every(control => control.left >= 0 && control.right <= width + 1), "Every actual selector, reorder and save/reset control fits");
  if (!company) assert.equal(result.background, "rgb(15, 23, 42)", "Saved Dark Professional background is retained");
  geometry.push({ company, width, height, ...result });
  await page.screenshot({ path: `tmp/browser/${company ? "company" : "profile"}-${width < 600 ? "phone" : "desktop"}-final.png`, fullPage: false });
  checks.push(`${company ? "Company" : "Personal"} shortcut controls, saved theme and focus fit ${width}x${height}`);
}
try {
  const employee = await login("second");
  const resources = employee.page.getByRole("button", { name: "Employee Resources", exact: true });
  await resources.waitFor();
  if (await resources.getAttribute("aria-expanded") === "true") await resources.click();
  const refreshed = employee.page.waitForResponse(response => response.url().includes("/url-categories?filterByUser=true"));
  await employee.page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await refreshed; await employee.page.waitForTimeout(400);
  assert.equal(await resources.getAttribute("aria-expanded"), "false");
  checks.push("Dashboard permission refresh preserves an unchanged sidebar's collapsed resource category");
  await employee.page.goto("http://127.0.0.1:5221/profile");
  await inspect(employee.page, false, 1440, 1000);
  await inspect(employee.page, false, 390, 844);
  await employee.page.getByRole("button", { name: "Move shortcut 2 up", exact: true }).focus();
  await employee.page.keyboard.press("Enter");
  assert.equal(await employee.page.locator("#personal-quick-access-0").inputValue(), fixture.links[0].id);
  await employee.page.getByRole("button", { name: "Move shortcut 2 up", exact: true }).focus();
  await employee.page.keyboard.press("Enter");
  await employee.page.getByRole("button", { name: "Save my shortcuts", exact: true }).click();
  await employee.page.locator("#personal-quick-access").getByRole("status").filter({ hasText: "Saved." }).waitFor();
  await employee.page.goto("http://127.0.0.1:5221/dashboard");
  await employee.page.waitForSelector("#quick-access-title");
  const cards = employee.page.locator('section[aria-labelledby="quick-access-title"] a');
  const boxes = await cards.evaluateAll(elements => elements.map(element => { const rect = element.getBoundingClientRect(); return { left: rect.left, right: rect.right, top: rect.top }; }));
  assert.equal(boxes.length, 2); assert.ok(boxes[1].top > boxes[0].top && boxes.every(box => box.left >= 0 && box.right <= 390));
  await employee.page.screenshot({ path: "tmp/browser/dashboard-phone-final.png", fullPage: false });
  checks.push("Phone keyboard reordering/save retains confirmed order and vertically stacked permitted shortcuts");
  await employee.context.close();
  const admin = await login("admin");
  await admin.page.goto("http://127.0.0.1:5221/admin");
  await admin.page.getByRole("button", { name: "URLs", exact: true }).click();
  await inspect(admin.page, true, 1440, 1000);
  await inspect(admin.page, true, 390, 844);
  await admin.context.close();
  assert.deepEqual(errors, []);
  fs.writeFileSync("tmp/browser/layout-results.json", JSON.stringify({ passed: checks.length, failed: 0, checks, geometry, uncaught: errors }, null, 2));
  console.log(JSON.stringify({ passed: checks.length, failed: 0, checks }));
} finally { await browser.close(); }
