export async function setup(page, context, { phase, engine }) {
  const wait = (fn, arg) =>
    engine === "playwright"
      ? page.waitForFunction(fn, arg)
      : page.waitForFunction(fn, {}, arg);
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
  await page.waitForFunction(() =>
    [...document.querySelectorAll("button")].some(
      (b) => b.textContent.trim() === "Manage rooms",
    ),
  );
  await page.evaluate(() =>
    [...document.querySelectorAll("button")]
      .find((b) => b.textContent.trim() === "Manage rooms")
      .click(),
  );
  await wait(
    (name) =>
      [...document.querySelectorAll("button")].some((b) =>
        b.textContent.trim().startsWith(name),
      ),
    process.env.REVIEW_ROOM_NAME,
  );
  await page.evaluate(
    (name) =>
      [...document.querySelectorAll("button")]
        .find((b) => b.textContent.trim().startsWith(name))
        .click(),
    process.env.REVIEW_ROOM_NAME,
  );
  await page.waitForSelector('[role="dialog"]');
  await wait(
    (label) => !!document.querySelector(`[aria-label="${label}"]`),
    process.env.REVIEW_FIELD_LABEL,
  );
  await page.evaluate(() =>
    [...document.querySelectorAll("fieldset")]
      .find(
        (f) =>
          f.querySelector("legend")?.textContent.trim() ===
          "Additional room information",
      )
      ?.scrollIntoView({ block: "center" }),
  );
}
