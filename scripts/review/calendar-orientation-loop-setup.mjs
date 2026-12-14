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
  await page.waitForSelector(
    `select[aria-label="Site / area"] option[value="${process.env.REVIEW_AREA_ID}"]`,
    engine === "playwright" ? { state: "attached" } : {},
  );
  const select = (selector, value) =>
    engine === "playwright"
      ? page.selectOption(selector, value)
      : page.select(selector, value);
  await select('select[aria-label="Site / area"]', process.env.REVIEW_AREA_ID);
  await select('select[aria-label="Room"]', "");
  await select('select[aria-label="View"]', "day");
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
      document.querySelector(".mrbs-horizontal .mrbs-resize-end") &&
      !document.querySelector('[aria-busy="true"]'),
  );
  await page.focus(".mrbs-horizontal .mrbs-resize-end");
  const state = await page.evaluate(() => {
    const lane = document.querySelector(
      '.mrbs-horizontal [data-calendar-column="0"]',
    );
    lane.closest(".mrbs-scroll").scrollLeft =
      (lane.getBoundingClientRect().width * 2) / 11;
    const handle = document.activeElement,
      style = getComputedStyle(handle);
    return {
      overflow: document.documentElement.scrollWidth > innerWidth,
      focused: handle.hasAttribute("data-calendar-resize"),
      opacity: Number(style.opacity),
      outline: style.outlineStyle,
      horizontal: style.cursor === "ew-resize",
    };
  });
  if (
    state.overflow ||
    !state.focused ||
    state.opacity !== 1 ||
    state.outline === "none" ||
    !state.horizontal
  )
    throw Error(
      "Horizontal keyboard/focus layout check failed: " + JSON.stringify(state),
    );
}
