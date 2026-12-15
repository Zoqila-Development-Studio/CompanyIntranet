import fs from "node:fs";
import path from "node:path";
const fixturePath = path.resolve(
  process.env.REVIEW_REPORT_FIXTURE ||
    "tmp/reports-browser/private-fixture.json",
);
if (!fixturePath.startsWith(path.resolve("tmp") + path.sep))
  throw Error("Keep private review fixtures under repo tmp");
const fixture = JSON.parse(fs.readFileSync(fixturePath));
export async function setup(page, context, { phase }) {
  if (phase === "beforeNavigate") {
    if (!page.__reportHttpObserver) {
      page.__reportHttpObserver = true;
      page.on("response", (response) => {
        if (response.status() >= 400)
          fs.appendFileSync(
            "tmp/reports-browser/http-errors.jsonl",
            JSON.stringify({
              path: new URL(response.url()).pathname,
              status: response.status(),
            }) + "\n",
          );
      });
    }
    await page.goto("http://127.0.0.1:5194/tmp/reports-auth.html");
    await page.evaluate(
      (token) => localStorage.setItem("auth_token", token),
      fixture.actor.token,
    );
  } else {
    await page.waitForSelector('select[aria-label="Output"]');
    await page.evaluate(() => {
      const input = document.querySelector('select[aria-label="Output"]');
      input.value = "summary";
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await page.waitForFunction(
      () =>
        document.querySelector('select[aria-label="Output"]')?.value ===
        "summary",
    );
    await page.evaluate(() =>
      [...document.querySelectorAll("button")]
        .find((button) => button.textContent.trim() === "Run report")
        .click(),
    );
    await page.waitForFunction(
      () =>
        document.querySelector("tbody tr") &&
        document.body.innerText.includes(
          "Results show the last completed report.",
        ),
    );
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth + 1,
    );
    if (overflow) throw Error("Report overflows viewport");
  }
}
