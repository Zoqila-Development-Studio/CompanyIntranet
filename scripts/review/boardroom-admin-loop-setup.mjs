export async function setup(page, context, { phase, engine }) {
  if (phase === "beforeNavigate") {
    const init = ({ origin, token }) => { if (location.origin === origin) localStorage.setItem("auth_token", token); };
    const data = { origin: new URL(process.env.REVIEW_URL).origin, token: process.env.REVIEW_SCREENSHOT_TOKEN };
    if (engine === "playwright") await context.addInitScript(init, data);
    else await page.evaluateOnNewDocument(init, data);
    return;
  }
  await page.waitForFunction(() => [...document.querySelectorAll("button")].some((button) => button.textContent.trim() === "Add room"));
}
