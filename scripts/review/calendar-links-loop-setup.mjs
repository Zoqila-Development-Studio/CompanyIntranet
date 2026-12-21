import fs from "node:fs";
import assert from "node:assert/strict";
const f = JSON.parse(
  fs.readFileSync("tmp/calendar-links-browser/private-fixture.json", "utf8"),
);
export async function setup(page, context, { engine, index, phase }) {
  if (phase === "beforeNavigate") {
    if (!page.__calendarLinksObserver) {
      page.__calendarLinksObserver = true;
      page.on("response", (r) => {
        const n = r.headers()["x-ratelimit-remaining"];
        if (r.status() >= 400 || n !== undefined)
          fs.appendFileSync(
            "tmp/calendar-links-browser/loop-http.jsonl",
            JSON.stringify({
              engine,
              status: r.status(),
              path: new URL(r.url()).pathname,
              remaining: n,
            }) + "\n",
          );
      });
    }
    await page.goto("http://127.0.0.1:5213/tmp/calendar-links-auth.html");
    await page.evaluate(
      (token) => localStorage.setItem("auth_token", token),
      f.user.token,
    );
  } else {
    await page.goto(
      `http://127.0.0.1:5213/boardrooms?room=${f.alpha.id}&view=${process.env.LINK_LOOP_VIEW || "day"}&date=2030-03-18&page_date=2030-02-18&year=2030&month=1&day=14`,
    );
    await page.waitForFunction(() => {
      const n = document.querySelector("[data-calendar-view]");
      return (
        n?.getBoundingClientRect().height > 0 &&
        !document.querySelector('[aria-busy="true"]')
      );
    });
    await page.waitForFunction(() => document.body.innerText.includes("Busy"));
    const result = await page.evaluate(() => ({
      area: document.querySelector('[aria-label="Site / area"]').value,
      room: document.querySelector('[aria-label="Room"]').value,
      date: document.querySelector('[aria-label="Calendar date"]').value,
      view: document.querySelector('[aria-label="View"]').value,
      text: document.body.innerText,
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
    }));
    assert.equal(result.area, f.a.id);
    assert.equal(result.room, f.alpha.id);
    assert.equal(result.date, "2030-03-18");
    assert.equal(result.view, process.env.LINK_LOOP_VIEW || "day");
    assert.ok(!result.text.includes("Private link meeting"));
    assert.equal(result.overflow, false);
    delete result.text;
    fs.appendFileSync(
      "tmp/calendar-links-browser/loop-checks.jsonl",
      JSON.stringify({ engine, index, ...result }) + "\n",
    );
  }
}
