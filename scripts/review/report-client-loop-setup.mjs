import fs from "node:fs";
const dir = "tmp/report-client-browser";
const fixture = JSON.parse(
  fs.readFileSync(dir + "/private-fixture.json", "utf8"),
);
export async function setup(page, context, { phase, index }) {
  if (phase === "beforeNavigate") {
    if (!page.__reportHttpObserver) {
      page.__reportHttpObserver = true;
      page.on("response", (response) => {
        const remaining = response.headers()["x-ratelimit-remaining"];
        if (remaining !== undefined)
          fs.appendFileSync(
            dir + "/loop-rate-limits.jsonl",
            JSON.stringify({ remaining: Number(remaining) }) + "\n",
          );
        if (response.status() >= 400)
          fs.appendFileSync(
            dir + "/loop-http-errors.jsonl",
            JSON.stringify({
              path: new URL(response.url()).pathname,
              status: response.status(),
            }) + "\n",
          );
      });
    }
    await page.goto("http://127.0.0.1:5203/tmp/report-client-auth.html");
    await page.evaluate((actor) => {
      localStorage.setItem("auth_token", actor.token);
      localStorage.removeItem(
        "companyintranet:booking-report-table:v1:" +
          encodeURIComponent(actor.id),
      );
    }, fixture.admin);
  } else {
    await page.waitForSelector('section[aria-label="Booking reports"]');
    await page.evaluate(() => {
      const section = document.querySelector(
        'section[aria-label="Booking reports"]',
      );
      for (const label of ["First date", "Last date"]) {
        const input = [...section.querySelectorAll("label")]
          .find((item) => item.textContent.trim() === label)
          .querySelector("input");
        Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value",
        ).set.call(input, "2030-01-07");
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
    await page.evaluate(() =>
      [...document.querySelectorAll("button")]
        .find((button) => button.textContent.trim() === "Run report")
        .click(),
    );
    await page.waitForSelector('section[aria-label="Detailed report table"]');
    if (index % 2 === 0) {
      await page.evaluate(() => {
        const input = document.querySelector(
          'section[aria-label="Detailed report table"] input[type="search"]',
        );
        Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value",
        ).set.call(input, "Team Standup");
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await page.waitForFunction(
        () =>
          document.querySelector(
            'section[aria-label="Detailed report table"] tbody',
          ).rows.length === 1,
      );
    }
    await page.evaluate(() =>
      document
        .querySelector('section[aria-label="Detailed report table"]')
        .scrollIntoView({ block: "start" }),
    );
    if (
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1,
      )
    )
      throw Error(
        "Report table overflows page instead of its own scroll container",
      );
  }
}
