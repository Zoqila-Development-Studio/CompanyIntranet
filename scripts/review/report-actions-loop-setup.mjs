import fs from "node:fs";
import assert from "node:assert/strict";
const fixture = JSON.parse(fs.readFileSync("tmp/report-actions-private.json"));
const base = "http://127.0.0.1:5214";
export async function setup(page, context, info) {
  if (info.phase === "beforeNavigate") {
    if (
      page.url().startsWith(base) &&
      (await page.evaluate(() => !!localStorage.getItem("auth_token")))
    )
      return;
    // The HTML shell supplies its favicon; bare SVG navigation triggers favicon.ico noise.
    await page.goto(base);
    await page.evaluate(
      (token) => localStorage.setItem("auth_token", token),
      fixture.actors.admin.token,
    );
    return;
  }
  await page.waitForSelector('[aria-label="Booking reports"]');
  await page.evaluate(() => {
    const form = document.querySelector('[aria-label="Booking reports"] form');
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    ).set;
    for (const input of form.querySelectorAll('input[type="date"]')) {
      setter.call(input, "2030-01-07");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }
  });
  await page.evaluate(() =>
    document
      .querySelector('[aria-label="Booking reports"] button[type="submit"]')
      .click(),
  );
  await page.waitForSelector('[aria-label="Detailed report table"]');
  await page.evaluate(() =>
    [
      ...document.querySelectorAll(
        '[aria-label="Detailed report table"] button',
      ),
    ]
      .find(
        (button) =>
          button.getAttribute("aria-label") ===
          "Open booking details: Confidential strategy",
      )
      .click(),
  );
  await page.waitForFunction(() => {
    const dialog = document.querySelector('[role="dialog"]');
    return (
      dialog &&
      dialog.textContent.includes("Private planning notes") &&
      !dialog.textContent.includes("Checking current booking access")
    );
  });
  await page.evaluate(() =>
    [...document.querySelector('[role="dialog"]').querySelectorAll("button")]
      .find((button) => button.textContent.trim() === "Back to report")
      .focus(),
  );
  await page.keyboard.press("Tab");
  const geometry = await page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]');
    const rect = dialog.getBoundingClientRect();
    return {
      left: rect.left,
      right: rect.right,
      width: innerWidth,
      height: innerHeight,
      bottom: rect.bottom,
      top: rect.top,
      background: getComputedStyle(dialog).backgroundColor,
      foreground: getComputedStyle(dialog).color,
      focusInside: dialog.contains(document.activeElement),
      controls: [...dialog.querySelectorAll("button")].map((node) => {
        const r = node.getBoundingClientRect();
        return { left: r.left, right: r.right };
      }),
    };
  });
  assert(geometry.left >= -1 && geometry.right <= geometry.width + 1);
  assert(geometry.top >= -1 && geometry.bottom <= geometry.height + 1);
  assert(
    geometry.controls.every(
      (control) => control.left >= -1 && control.right <= geometry.width + 1,
    ),
  );
  assert(geometry.focusInside);
  assert.notEqual(geometry.background, geometry.foreground);
}
