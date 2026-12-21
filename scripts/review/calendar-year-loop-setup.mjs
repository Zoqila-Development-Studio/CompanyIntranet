import fs from "node:fs";
const fixture = JSON.parse(
  fs.readFileSync("tmp/calendar-year/private-fixture.json", "utf8"),
);
export async function setup(page, context, { phase, index }) {
  if (phase === "beforeNavigate") {
    if (!page.__yearHttpObserver) {
      page.__yearHttpObserver = true;
      page.on("response", (response) => {
        const remaining = response.headers()["x-ratelimit-remaining"];
        if (remaining !== undefined)
          fs.appendFileSync(
            "tmp/calendar-year/loop-rate-limits.jsonl",
            JSON.stringify({ remaining: Number(remaining) }) + "\n",
          );
        if (response.status() >= 400)
          fs.appendFileSync(
            "tmp/calendar-year/loop-http-errors.jsonl",
            JSON.stringify({
              path: new URL(response.url()).pathname,
              status: response.status(),
            }) + "\n",
          );
      });
    }
    await page.goto("http://127.0.0.1:5197/tmp/year-auth.html");
    await page.evaluate(
      (token) => localStorage.setItem("auth_token", token),
      fixture.admin.token,
    );
  } else {
    await page.waitForSelector('[data-year-layout="single"]');
    await page.evaluate(() => {
      const input = document.querySelector('input[aria-label="Calendar date"]');
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      ).set.call(input, "2030-01-15");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await page.waitForSelector('[data-year-day="2030-01-15"]');
    if (index % 2 === 0) {
      await page.evaluate(() => {
        const input = document.querySelector('select[aria-label="Room"]');
        if (!input) throw Error("Room selector missing");
        input.value = "";
        input.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await page.waitForSelector('[data-year-layout="all"]');
    }
    await page.waitForFunction(
      () => !document.querySelector('[aria-busy="true"]'),
    );
    if (
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1,
      )
    )
      throw Error("Year timetable overflows the page");
  }
}
