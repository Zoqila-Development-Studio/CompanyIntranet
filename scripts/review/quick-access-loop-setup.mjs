import fs from "node:fs";
import assert from "node:assert/strict";
const fixture = JSON.parse(fs.readFileSync("tmp/quick-access-fixture.json"));
const mode = process.env.QUICK_ACCESS_LOOP_MODE || "profile";
const role = mode === "company" ? "admin" : "second";
export async function setup(page, context, info) {
  if (info.phase === "beforeNavigate") {
    if (page.url().startsWith("http://127.0.0.1:5221") && await page.evaluate(() => !!localStorage.getItem("auth_token"))) return;
    await page.goto("http://127.0.0.1:5221", { waitUntil: info.engine === "puppeteer" ? "networkidle0" : "networkidle" });
    await page.waitForFunction(() => !!document.querySelector('input[type="email"]') || location.pathname === "/dashboard");
    if (await page.$('input[type="email"]')) {
      await page.evaluate(({ email, password }) => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
        for (const [selector, value] of [['input[type="email"]', email], ['input[type="password"]', password]]) {
          const input = document.querySelector(selector);
          setter.call(input, value); input.dispatchEvent(new Event("input", { bubbles: true })); input.dispatchEvent(new Event("change", { bubbles: true }));
        }
        [...document.querySelectorAll("button")].find(button => button.textContent.trim() === "Sign in").click();
      }, { email: fixture.actors[role].email, password: fixture.password });
      await page.waitForFunction(() => location.pathname === "/dashboard");
    }
    return;
  }
  if (mode === "company") {
    await page.evaluate(() => [...document.querySelectorAll("button")].find(button => button.textContent.trim() === "URLs").click());
  }
  const selector = mode === "company" ? "#company-quick-access-0" : "#personal-quick-access-0";
  await page.waitForSelector(selector);
  const geometry = await page.evaluate(({ selector, mode }) => {
    const input = document.querySelector(selector);
    const card = input.closest('[id$="quick-access"]');
    card.scrollIntoView({ block: "center" }); input.focus();
    const rect = card.getBoundingClientRect();
    return { left: rect.left, right: rect.right, width: innerWidth, options: [...input.options].map(option => option.textContent), value: input.value, background: getComputedStyle(input).backgroundColor, controls: [...card.querySelectorAll("select,button")].map(element => { const r = element.getBoundingClientRect(); return { left: r.left, right: r.right }; }) };
  }, { selector, mode });
  assert.ok(geometry.left >= 0 && geometry.right <= geometry.width + 1, "Shortcut controls fit their viewport");
  assert.ok(geometry.controls.every(rect => rect.left >= 0 && rect.right <= geometry.width + 1), "Every selector/reorder/action control fits");
  if (mode !== "company") {
    assert.equal(geometry.value, fixture.links[2].id);
    assert.ok(!geometry.options.some(value => value.includes("Restricted")));
  }
  assert.ok(geometry.value, "Saved shortcut selection is visible");
}
