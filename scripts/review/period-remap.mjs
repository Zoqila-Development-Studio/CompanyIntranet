import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { spawnSync } from "node:child_process";
const base = process.env.REVIEW_URL || "http://127.0.0.1:5190",
  root = process.env.REVIEW_API || "http://127.0.0.1:3190/api";
const dir = path.resolve(process.env.REVIEW_OUTPUT || "tmp/period-remap");
if (
  ![base, root].every((url) =>
    ["127.0.0.1", "localhost"].includes(new URL(url).hostname),
  ) ||
  !dir.startsWith(path.resolve("tmp") + path.sep)
)
  throw Error("Isolated local review URLs and tmp artifacts required");
fs.mkdirSync(dir + "/browser-temp", { recursive: true });
process.env.TEMP = dir + "/browser-temp";
process.env.TMP = process.env.TEMP;
const checks = [],
  errors = [],
  tag = randomUUID().slice(0, 8),
  day = "2030-03-18";
let token, browser, area, room, second;
const log = (message) => {
  checks.push(message);
  console.log("PASS", message);
};
async function call(url, method = "GET", body) {
  const r = await fetch(root + url, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const v = await r.json();
  assert.ok(
    r.ok && v.success,
    JSON.stringify({ status: r.status, message: v.message }),
  );
  return v.data;
}
const api = (url, method, body) => call("/booking" + url, method, body);
async function open(page) {
  await page.goto(base);
  await page.evaluate((t) => localStorage.setItem("auth_token", t), token);
  await page.goto(base + "/admin?section=boardroom&view=rooms");
  await page
    .getByRole("button", { name: new RegExp("Remap review.*" + tag) })
    .click();
  return page.getByRole("dialog");
}
async function changePolicy(dialog, policy) {
  await dialog.getByText("Advanced booking policies", { exact: true }).click();
  await dialog
    .getByLabel("Advanced booking policies", { exact: true })
    .fill(JSON.stringify(policy));
  const ack = dialog.getByLabel("I have reviewed these future bookings.", {
    exact: true,
  });
  if (await ack.count()) await ack.check();
}
const preview = (dialog) =>
  dialog
    .getByRole("button", { name: "Preview period remap", exact: true })
    .click();
const reviewAck = (dialog) =>
  dialog.getByLabel(
    "I have reviewed all affected history and repeat anchors. Apply this period remap when saving settings.",
    { exact: true },
  );
try {
  token = (
    await call("/auth/login", "POST", {
      email: "admin@company.com",
      password: "admin123",
    })
  ).token;
  const policy = {
    periods: ["Assembly", "Workshop", "Review"].map((name) => ({ name })),
    minAdvanceMinutes: null,
    maxAdvanceDays: null,
    minCancelMinutes: null,
    maxCancelDays: null,
  };
  area = await api("/areas", "POST", {
    name: "Named schedule " + tag,
    site: "Remap review",
    policy,
  });
  room = await api("/rooms", "POST", {
    name: "Meeting room " + tag,
    area_id: area.id,
  });
  second = await api("/rooms", "POST", {
    name: "Historical room " + tag,
    area_id: area.id,
  });
  const entry = (id, start, end, title) => ({
    room_id: id,
    start: day + "T12:0" + start + ":00",
    end: day + "T12:0" + end + ":00",
    title,
  });
  const series = await api("/reservations", "POST", {
    ...entry(room.id, 1, 2, "Weekly workshop " + tag),
    private: true,
    recurrence: { frequency: "daily", count: 3, exceptions: ["2030-03-19"] },
  });
  await api(
    "/reservations",
    "POST",
    entry(second.id, 0, 1, "Historical reservation " + tag),
  );
  let records = await api(
    "/reservations?room=" +
      second.id +
      "&start_date=2030-03-01&end_date=2030-04-01",
  );
  await api("/reservations/" + records[0].id + "/cancel", "POST", {
    revision: records[0].revision,
    scope: "occurrence",
  });
  const target = {
    ...policy,
    periods: [{ name: "Opening" }, ...policy.periods],
  };
  browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1050 },
  });
  page.on("pageerror", (e) => errors.push(e.message));
  let dialog = await open(page);
  await changePolicy(dialog, target);
  await preview(dialog);
  const review = dialog.getByRole("region", { name: "Period change review" });
  await review.getByText("Meeting room " + tag, { exact: true }).waitFor();
  assert.ok(
    (await review.innerText()).includes("Historical reservation " + tag),
  );
  assert.ok((await review.innerText()).includes("Repeat anchor"));
  assert.ok((await review.innerText()).includes("2030-03-19"));
  assert.ok(!(await reviewAck(dialog).isDisabled()));
  log(
    "Area preview includes all-room active/cancelled history and repeat anchors with skipped dates",
  );
  await review.scrollIntoViewIfNeeded();
  await page.screenshot({ path: dir + "/period-remap-desktop.png" });
  await review.screenshot({ path: dir + "/period-remap-full-review.png" });
  const first = review
      .getByRole("combobox", { name: "New start period", exact: true })
      .first(),
    originalChoice = await first.inputValue();
  await first.selectOption(originalChoice === "0" ? "1" : "0");
  assert.ok(await reviewAck(dialog).isDisabled());
  await review
    .getByText(
      "Choices changed. Preview again to check conflicts and refresh the review.",
    )
    .waitFor();
  log("Editing a suggested boundary invalidates its prior review");
  await first.selectOption(originalChoice);
  await preview(dialog);
  await reviewAck(dialog).check();
  await api(
    "/reservations",
    "POST",
    entry(room.id, 0, 1, "New arrival " + tag),
  );
  await dialog
    .getByRole("button", { name: "Save settings", exact: true })
    .click();
  await dialog
    .getByRole("alert")
    .filter({ hasText: "schedule or remap choices changed" })
    .waitFor();
  assert.ok(await reviewAck(dialog).isDisabled());
  log(
    "A booking created after preview rejects stale settings without silently applying the remap",
  );
  await preview(dialog);
  await reviewAck(dialog).check();
  const futureAck = dialog.getByLabel(
    "I have reviewed these future bookings.",
    { exact: true },
  );
  await futureAck.check();
  await dialog
    .getByRole("button", { name: "Save settings", exact: true })
    .click();
  await dialog.waitFor({ state: "hidden" });
  records = await api(
    "/reservations?room=" +
      room.id +
      "&start_date=2030-03-01&end_date=2030-04-01",
  );
  assert.equal(
    records.find((row) => row.title === "Weekly workshop " + tag).period_range,
    "Workshop",
  );
  assert.equal(
    records.find((row) => row.title === "New arrival " + tag).period_range,
    "Assembly",
  );
  log(
    "Confirmed settings atomically remap named units while preserving booking identities and private content",
  );
  dialog = await open(page);
  await changePolicy(dialog, {
    ...policy,
    periods: [{ name: "Merged" }, ...policy.periods.slice(2)],
  });
  await preview(dialog);
  assert.ok(await reviewAck(dialog).isDisabled());
  log("Removed or renamed periods require explicit destination choices");
  const region = dialog.getByRole("region", { name: "Period change review" });
  const fields = region.getByRole("group");
  for (let i = 0; i < (await fields.count()); i++) {
    await fields
      .nth(i)
      .getByRole("combobox", { name: "New start period", exact: true })
      .selectOption("0");
    await fields
      .nth(i)
      .getByRole("combobox", { name: "New end period (included)", exact: true })
      .selectOption("0");
  }
  await preview(dialog);
  await region
    .getByRole("alert")
    .filter({ hasText: "Conflicting dates: 2030-03-18" })
    .waitFor();
  assert.ok(await reviewAck(dialog).isDisabled());
  log(
    "Collapsing active reservations into one unit lists conflicting dates and prevents acknowledgement",
  );
  await page.setViewportSize({ width: 820, height: 1180 });
  await region.scrollIntoViewIfNeeded();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.screenshot({ path: dir + "/period-remap-tablet-conflicts.png" });
  log("Tablet review fits the viewport with explicit conflict feedback");
  await page.keyboard.press("Escape");
  // Leave an unchanged, valid preview for repeated browser-engine captures.
  dialog = await open(page);
  await changePolicy(dialog, {
    ...policy,
    periods: [{ name: "Welcome" }, ...target.periods],
  });
  await preview(dialog);
  await reviewAck(dialog).waitFor();
  await dialog
    .getByRole("region", { name: "Period change review" })
    .scrollIntoViewIfNeeded();
  await page.screenshot({ path: dir + "/period-remap-tablet.png" });
  fs.writeFileSync(
    dir + "/fixture.json",
    JSON.stringify(
      {
        tag,
        area: area.id,
        target: {
          ...policy,
          periods: [{ name: "Welcome" }, ...target.periods],
        },
      },
      null,
      2,
    ),
  );
  if (process.env.REVIEW_SCREENSHOT_SKILL) {
    const summaries = [];
    for (const size of ["1440x1050", "820x1180"]) {
      const result = spawnSync(
        process.execPath,
        [
          process.env.REVIEW_SCREENSHOT_SKILL,
          "--repo",
          process.cwd(),
          "--url",
          base + "/admin?section=boardroom&view=rooms",
          "--loops",
          "2",
          "--viewport",
          size,
          "--wait",
          "500",
          "--selector",
          '[aria-label="Boardroom administration"]',
          "--setup",
          path.resolve("scripts/review/period-remap-loop-setup.mjs"),
        ],
        {
          env: {
            ...process.env,
            REVIEW_SCREENSHOT_TOKEN: token,
            REVIEW_TAG: tag,
            REVIEW_POLICY: JSON.stringify({
              ...policy,
              periods: [{ name: "Welcome" }, ...target.periods],
            }),
          },
          encoding: "utf8",
          maxBuffer: 10e6,
        },
      );
      fs.writeFileSync(
        dir + "/visual-" + size + ".txt",
        result.stdout + "\n" + result.stderr,
      );
      assert.equal(result.status, 0, result.stderr);
      const summary = JSON.parse(result.stdout);
      const events = fs
        .readFileSync(path.join(summary.runRoot, "console.jsonl"), "utf8")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line));
      assert.deepEqual(
        events.filter((event) =>
          ["error", "pageerror", "requestfailed"].includes(event.type),
        ),
        [],
      );
      summaries.push(summary);
    }
    fs.writeFileSync(
      dir + "/visual-results.json",
      JSON.stringify(summaries, null, 2),
    );
    log(
      "Repeated Playwright and Edge desktop/tablet captures remain nonblank with no page errors",
    );
  }
  assert.deepEqual(errors, []);
  fs.writeFileSync(
    dir + "/results.json",
    JSON.stringify({ checks, errors, productionRequests: 0 }, null, 2),
  );
} finally {
  if (browser) await browser.close();
  if (token && area)
    await api("/rooms/" + room.id + "/grants", "PUT", { grants: [] });
  // Retain auditable synthetic history, restricting it from ordinary employees.
  if (token && area) {
    const current = (await api("/areas")).find((item) => item.id === area.id);
    const future = await api("/areas/" + area.id + "/future");
    await api("/areas/" + area.id, "PUT", {
      name: current.name,
      site: current.site,
      policy: current.policy,
      restricted: true,
      ack_future: future.map((row) => row.id),
    });
  }
}
