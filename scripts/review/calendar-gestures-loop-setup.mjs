import fs from "node:fs";
const root = process.env.REVIEW_API || "http://127.0.0.1:3188/api",
  base = process.env.REVIEW_URL || "http://127.0.0.1:5188";
for (const u of [root, base])
  if (!["localhost", "127.0.0.1"].includes(new URL(u).hostname))
    throw Error("Use loopback services");
const { fixture } = JSON.parse(
  fs.readFileSync(
    process.env.REVIEW_GESTURE_FIXTURE || "tmp/calendar-gestures/results.json",
    "utf8",
  ),
);
export async function setup(page, context, { phase, engine }) {
  if (phase === "beforeNavigate") {
    await page.goto(base);
    await page.evaluate(async (root) => {
      const r = await fetch(root + "/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "user@company.com",
          password: "user123",
        }),
      });
      const x = await r.json();
      if (!x.success) throw Error("Seed review login failed");
      localStorage.setItem("auth_token", x.data.token);
    }, root);
    return;
  }
  const select = async (selector, value) =>
    engine === "playwright"
      ? page.selectOption(selector, value)
      : page.select(selector, value);
  await page.waitForSelector(
    `select[aria-label="Site / area"] option[value="${fixture.area}"]`,
    engine === "playwright" ? { state: "attached" } : {},
  );
  await select('select[aria-label="Site / area"]', fixture.area);
  await select('select[aria-label="View"]', "day");
  await page.evaluate((date) => {
    const input = document.querySelector('input[aria-label="Calendar date"]');
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    ).set.call(input, date);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, fixture.date);
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll(".mrbs-resize-handle")].some(
        (el) => el.offsetParent !== null,
      ) && !document.querySelector('[aria-busy="true"]'),
  );
  await page.focus(".mrbs-resize-handle");
  const result = await page.evaluate(() => {
    const handle = document.querySelector(".mrbs-resize-handle"),
      style = getComputedStyle(handle),
      booking = getComputedStyle(
        handle.parentElement.querySelector(".mrbs-reservation"),
      );
    const ctx = document.createElement("canvas").getContext("2d");
    const rgb = (s) => {
      ctx.fillStyle = s;
      ctx.fillRect(0, 0, 1, 1);
      return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    const lum = (c) =>
      c
        .map((c) => c / 255)
        .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
        .reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
    const contrast = (a, b) =>
      (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
    const bg = rgb(booking.backgroundColor),
      ratio = Math.max(
        contrast(rgb(style.backgroundColor), bg),
        contrast(rgb(style.borderTopColor), bg),
      );
    return {
      contrast: ratio,
      opacity: Number(style.opacity),
      focus: document.activeElement === handle,
      outline: style.outlineStyle,
      overflow: document.documentElement.scrollWidth > innerWidth,
      background: getComputedStyle(document.documentElement).getPropertyValue(
        "--background",
      ),
    };
  });
  if (
    result.contrast < 3 ||
    result.opacity !== 1 ||
    !result.focus ||
    result.outline === "none" ||
    result.overflow
  )
    throw Error("Handle accessibility check: " + JSON.stringify(result));
  if (
    process.env.REVIEW_EXPECT_DARK === "1" &&
    Number(result.background.trim().split(/\s+/).at(-1)?.replace("%", "")) > 30
  )
    throw Error("Saved dark theme did not load");
  console.log(
    "Handle focus/contrast and viewport checks pass: " + JSON.stringify(result),
  );
}
