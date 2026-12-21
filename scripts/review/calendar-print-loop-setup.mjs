import fs from "node:fs";
const f = JSON.parse(
  fs.readFileSync("tmp/calendar-print/private-fixture.json", "utf8"),
);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
export async function setup(page, context, { phase, index, engine }) {
  if (phase === "beforeNavigate") {
    if (!page.__printObserver) {
      page.__printObserver = true;
      page.on("response", (response) => {
        const value = {
          engine,
          status: response.status(),
          path: new URL(response.url()).pathname,
          remaining: response.headers()["x-ratelimit-remaining"],
        };
        if (value.status >= 400 || value.remaining !== undefined)
          fs.appendFileSync(
            "tmp/calendar-print/loop-http.jsonl",
            JSON.stringify(value) + "\n",
          );
      });
    }
    if (engine === "playwright") await page.emulateMedia({ media: "screen" });
    else await page.emulateMediaType("screen");
    await page.goto("http://127.0.0.1:5206/tmp/print-auth.html");
    await page.evaluate(
      (token) => localStorage.setItem("auth_token", token),
      f.owner.token,
    );
  } else {
    await page.waitForSelector("[data-calendar-view]");
    const change = async (label, value) => {
      await page.evaluate(
        ({ label, value }) => {
          const n = document.querySelector(`select[aria-label="${label}"]`);
          if (!n) throw Error("Missing " + label);
          n.value = value;
          n.dispatchEvent(new Event("change", { bubbles: true }));
        },
        { label, value },
      );
      await pause(250);
    };
    await change("Site / area", f.clock.id);
    await change("Room", f.north.id);
    await change("View", process.env.PRINT_LOOP_VIEW || "month");
    await page.evaluate(() => {
      const n = document.querySelector('input[aria-label="Calendar date"]');
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      ).set.call(n, "2030-03-18");
      n.dispatchEvent(new Event("input", { bubbles: true }));
      n.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await page.waitForFunction(
      () => !document.querySelector('[aria-busy="true"]'),
    );
    await pause(300);
    if (engine === "playwright") await page.emulateMedia({ media: "print" });
    else await page.emulateMediaType("print");
    await page.evaluate(() => dispatchEvent(new Event("beforeprint")));
    const summary = await page.evaluate(() => ({
      view: document
        .querySelector("[data-calendar-view]")
        .getAttribute("data-calendar-view"),
      entries: document.querySelectorAll(".mrbs-print-bookings tbody tr")
        .length,
      chromeHidden: [
        ...document.querySelectorAll("[data-booking-print-exclude]"),
      ].every((x) => getComputedStyle(x).display === "none"),
      bodyOverflow: document.documentElement.scrollWidth > innerWidth + 1,
    }));
    if (!summary.chromeHidden || summary.entries !== 19 || summary.bodyOverflow)
      throw Error(JSON.stringify(summary));
    fs.appendFileSync(
      "tmp/calendar-print/loop-checks.jsonl",
      JSON.stringify({ engine, index, ...summary }) + "\n",
    );
  }
}
