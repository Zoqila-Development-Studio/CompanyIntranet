export async function setup(page, context, { phase, engine }) {
  if (phase === "beforeNavigate") {
    const init = ({ origin, token }) => {
      if (location.origin === origin) localStorage.setItem("auth_token", token);
    };
    const data = {
      origin: new URL(process.env.REVIEW_URL).origin,
      token: process.env.REVIEW_SCREENSHOT_TOKEN,
    };
    if (engine === "playwright") await context.addInitScript(init, data);
    else await page.evaluateOnNewDocument(init, data);
    return;
  }
  const select = (label, value) =>
    engine === "playwright"
      ? page.selectOption(`select[aria-label="${label}"]`, value)
      : page.select(`select[aria-label="${label}"]`, value);
  await select("Site / area", process.env.REVIEW_AREA_ID);
  await select("Room", process.env.REVIEW_ROOM_ID);
  await select("View", "day");
  await page.evaluate((date) => {
    const input = document.querySelector('input[aria-label="Calendar date"]');
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    ).set.call(input, date);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, process.env.REVIEW_DATE);
  await page.waitForFunction(
    () =>
      document.querySelector("[data-calendar-view]") &&
      !document.querySelector('[aria-busy="true"]'),
  );
  await page.evaluate(() =>
    [...document.querySelectorAll("button")]
      .find((button) => button.textContent.trim() === "New booking")
      .click(),
  );
  await page.waitForSelector(
    '[role="dialog"] select[aria-label="Start period"]',
  );
  await page.evaluate(() => {
    const field = document.querySelector(
      '[role="dialog"] select[aria-label="Start period"]',
    );
    field.focus();
  });
  const result = await page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]'),
      start = dialog.querySelector('select[aria-label="Start period"]'),
      end = dialog.querySelector('select[aria-label="End period (included)"]');
    return {
      start: start.value,
      end: end.value,
      focused: document.activeElement === start,
      outline: getComputedStyle(start).outlineStyle,
      overflow: document.documentElement.scrollWidth > innerWidth,
    };
  });
  if (
    result.start !== "0" ||
    result.end !== "2" ||
    !result.focused ||
    result.outline === "none" ||
    result.overflow
  )
    throw Error(
      "Default form capture contract failed: " + JSON.stringify(result),
    );
}
