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
  // Use DOM events shared by both browser drivers; never save this preview.
  const ready = (tag) =>
    [...document.querySelectorAll("button")].some(
      (button) =>
        button.textContent.includes("Remap review") &&
        button.textContent.includes(tag),
    );
  if (engine === "playwright")
    await page.waitForFunction(ready, process.env.REVIEW_TAG);
  else await page.waitForFunction(ready, {}, process.env.REVIEW_TAG);
  await page.evaluate(
    (tag) =>
      [...document.querySelectorAll("button")]
        .find(
          (button) =>
            button.textContent.includes("Remap review") &&
            button.textContent.includes(tag),
        )
        .click(),
    process.env.REVIEW_TAG,
  );
  await page.waitForSelector(
    'textarea[aria-label="Advanced booking policies"]',
    { state: "attached" },
  );
  await page.evaluate((policy) => {
    const field = document.querySelector(
      'textarea[aria-label="Advanced booking policies"]',
    );
    field.closest("details").open = true;
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value",
    ).set.call(field, policy);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }, process.env.REVIEW_POLICY);
  await page.evaluate(() =>
    [...document.querySelectorAll("button")]
      .find((button) => button.textContent.trim() === "Preview period remap")
      .click(),
  );
  await page.waitForFunction(() =>
    document.querySelector('[aria-label="Period change review"] fieldset'),
  );
  await page.evaluate(() => {
    const region = document.querySelector(
      '[aria-label="Period change review"]',
    );
    region.scrollIntoView({ block: "start" });
    region.querySelector("select").focus();
  });
  const state = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth > innerWidth,
    focused: document.activeElement.tagName === "SELECT",
    outline: getComputedStyle(document.activeElement).outlineStyle,
  }));
  if (state.overflow || !state.focused || state.outline === "none")
    throw Error("Period review focus/layout failed: " + JSON.stringify(state));
}
