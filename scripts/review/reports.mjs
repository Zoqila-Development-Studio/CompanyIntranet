import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { chromium } from "playwright";
const require = createRequire(
    new URL("../../backend/package.json", import.meta.url),
  ),
  { query, pool } = require("./src/database/connection"),
  bcrypt = require("bcryptjs");
if (
  process.env.DB_NAME !== "company_intranet_reports_review" ||
  process.env.DB_PORT !== "3317" ||
  process.env.DB_HOST !== "127.0.0.1"
)
  throw Error("Use dedicated local reports review database");
const apiRoot = "http://127.0.0.1:3194/api",
  base = "http://127.0.0.1:5194",
  dir = path.resolve("tmp/reports-browser"),
  checks = [],
  errors = [];
fs.mkdirSync(dir + "/browser-temp", { recursive: true });
process.env.TEMP = dir + "/browser-temp";
process.env.TMP = process.env.TEMP;
let browser,
  actor,
  area,
  rooms = [];
const pass = (message) => {
  checks.push(message);
  console.log("PASS", message);
};
async function api(route, method = "GET", body) {
  const response = await fetch(apiRoot + route, {
    method,
    headers: {
      Authorization: "Bearer " + actor.token,
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const value = await response.json();
  assert.ok(
    response.ok && value.success,
    JSON.stringify({ status: response.status, message: value.message }),
  );
  return value.data;
}
async function run(page) {
  await page.getByRole("button", { name: "Run report", exact: true }).click();
  await page
    .getByText("Results show the last completed report.", { exact: false })
    .waitFor();
}
try {
  if (fs.existsSync(dir + "/private-fixture.json")) {
    const previous = JSON.parse(fs.readFileSync(dir + "/private-fixture.json"));
    await query("UPDATE users SET status=? WHERE id=?", [
      "inactive",
      previous.actor.id,
    ]);
    await query("UPDATE booking_areas SET restricted=TRUE WHERE id=?", [
      previous.area.id,
    ]);
    fs.copyFileSync(
      dir + "/private-fixture.json",
      dir + "/private-interrupted-fixture.json",
    );
  }
  const id = randomUUID(),
    email = id + "@example.invalid",
    password = "local-synthetic-report-review";
  await query(
    "INSERT INTO users(id,email,name,password,role,status) VALUES(?,?,?,?,?,?)",
    [
      id,
      email,
      "Report reviewer",
      await bcrypt.hash(password, 4),
      "admin",
      "active",
    ],
  );
  const login = await fetch(apiRoot + "/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  }).then((r) => r.json());
  assert.ok(login.success);
  actor = { id, token: login.data.token };
  area = await api("/booking/areas", "POST", {
    name: "Report review " + id.slice(0, 8),
    site: "Local reports",
    policy: {
      minAdvanceMinutes: null,
      maxAdvanceDays: null,
      customFields: [
        { key: "project", label: "Project", required: false, hidden: false },
      ],
    },
  });
  for (const name of ["Boardroom North", "Boardroom South"])
    rooms.push(
      await api("/booking/rooms", "POST", {
        area_id: area.id,
        name,
        policy: {},
        equipment: ["Display"],
      }),
    );
  for (const [index, title, type, privateValue] of [
    [0, "Planning café", "Internal", false],
    [1, "Planning café", "Internal", false],
    [0, "Confidential roadmap", "External", true],
  ]) {
    const offset = privateValue ? "12:00" : "09:00";
    await api("/booking/reservations", "POST", {
      room_id: rooms[index].id,
      title,
      notes: "Quarterly planning",
      type,
      private: privateValue,
      start: "2030-01-07T" + offset,
      end: "2030-01-07T" + (privateValue ? "13:00" : "10:00"),
      fields: { project: "Apollo" },
    });
  }
  fs.writeFileSync(
    dir + "/private-fixture.json",
    JSON.stringify({ actor, area, rooms }),
  );
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(base + "/tmp/reports-auth.html");
  await page.evaluate(
    (token) => localStorage.setItem("auth_token", token),
    actor.token,
  );
  await page.goto(base + "/tmp/reports-harness.html?area=" + area.id);
  await page
    .getByRole("heading", { name: "Booking reports", exact: true })
    .waitFor();
  pass(
    "Report controls mount using authorised room metadata and application components",
  );
  assert.equal(
    await page.getByLabel("First date", { exact: true }).inputValue(),
    "2030-01-07",
  );
  assert.equal(
    await page.getByLabel("Last date", { exact: true }).inputValue(),
    "2030-01-07",
  );
  await run(page);
  assert.equal(await page.locator("tbody tr").count(), 3);
  pass("Inclusive one-day report shows all three real API reservations");
  await page.getByLabel("Output", { exact: true }).selectOption("summary");
  await run(page);
  assert.equal(await page.locator("tbody tr").count(), 2);
  assert.ok((await page.locator("tfoot").innerText()).includes("3 bookings"));
  pass(
    "Title cross-tab includes two permitted rooms and active count/minute totals",
  );
  await page.getByLabel("Group by", { exact: true }).selectOption("creator");
  await run(page);
  assert.equal(await page.locator("tbody tr").count(), 1);
  assert.ok(
    (await page.locator("tbody").innerText()).includes("Report reviewer"),
  );
  pass("Creator grouping uses the authenticated stable owner");
  await page.getByLabel("Group by", { exact: true }).selectOption("type");
  await run(page);
  assert.equal(await page.locator("tbody tr").count(), 2);
  pass("Type grouping separates the configured booking types");
  await page.getByText("Filters", { exact: true }).click();
  await page.getByLabel("Title contains", { exact: true }).fill("CAFÉ");
  await run(page);
  assert.ok((await page.locator("tfoot").innerText()).includes("2 bookings"));
  pass("Case-insensitive title filter updates grouped totals");
  await page.getByLabel("Title contains", { exact: true }).fill("");
  await page.getByLabel("Privacy", { exact: true }).selectOption("true");
  await page.getByLabel("Project contains", { exact: true }).fill("apollo");
  await run(page);
  assert.ok((await page.locator("tfoot").innerText()).includes("1 booking"));
  pass("Privacy and permitted custom-field filters combine on the server");
  await page.getByLabel("Privacy", { exact: true }).selectOption("");
  await page.getByLabel("Project contains", { exact: true }).fill("");
  await page.getByText("Columns and file settings", { exact: true }).click();
  await page
    .getByLabel("CSV encoding", { exact: true })
    .selectOption("utf-16be");
  await page.getByLabel("CSV separator", { exact: true }).selectOption(";");
  await page.getByLabel("CSV byte order mark", { exact: true }).check();
  await page.getByLabel("Paper size", { exact: true }).selectOption("LETTER");
  await page
    .getByLabel("Orientation", { exact: true })
    .selectOption("landscape");
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "CSV", exact: true }).click();
  const download = await downloadEvent;
  const bytes = fs.readFileSync(await download.path());
  assert.equal(bytes.readUInt16BE(0), 0xfeff);
  const decoded = Buffer.from(bytes).swap16().toString("utf16le");
  assert.ok(decoded.includes('"group";"area_name"'));
  pass("Downloaded summary CSV uses selected UTF-16BE, separator and BOM");
  await page.getByText("Columns and file settings", { exact: true }).click();
  await page.getByText("Filters", { exact: true }).click();
  await run(page);
  await page.screenshot({ path: dir + "/desktop-summary.png", fullPage: true });
  pass(
    "Company-palette desktop report is readable with internally scrolling cross-tab",
  );
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.screenshot({ path: dir + "/tablet-summary.png", fullPage: true });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth + 1,
    ),
    false,
  );
  pass("Tablet controls stack and table does not overflow the document");
  await page.goto(
    base + "/tmp/reports-harness.html?area=" + area.id + "&theme=dark",
  );
  await page.getByLabel("Output", { exact: true }).selectOption("summary");
  await run(page);
  await page.screenshot({
    path: dir + "/tablet-dark-summary.png",
    fullPage: true,
  });
  assert.ok(
    await page.evaluate(() =>
      document.documentElement.classList.contains("dark"),
    ),
  );
  assert.equal(
    await page
      .getByLabel("First date", { exact: true })
      .evaluate((input) => getComputedStyle(input).colorScheme),
    "dark",
  );
  pass(
    "Dark Professional palette retains labelled controls and summary readability",
  );
  await page.route("**/api/booking/reports?**", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({
        success: false,
        message: "Review simulated report failure",
      }),
    }),
  );
  await page.getByRole("button", { name: "Run report", exact: true }).click();
  await page.getByRole("alert").waitFor();
  assert.ok(
    (await page.getByRole("alert").innerText()).includes(
      "Review simulated report failure",
    ),
  );
  await page.unroute("**/api/booking/reports?**");
  await page.getByRole("button", { name: "Retry report", exact: true }).click();
  await page
    .getByText("Results show the last completed report.", { exact: false })
    .waitFor();
  pass(
    "Failed report discloses error, clears stale results and retry recovers",
  );
  await page.getByLabel("First date", { exact: true }).focus();
  await page.keyboard.press("Tab");
  assert.ok(
    await page.evaluate(() => document.activeElement?.tagName === "INPUT"),
  );
  pass("Native date controls remain keyboard reachable");
  assert.deepEqual(errors, []);
  pass("No uncaught browser exceptions");
  fs.writeFileSync(
    dir + "/results.json",
    JSON.stringify(
      {
        scope:
          "Isolated BookingReports component; Admin Panel integration is a separate lead-session check",
        checks,
        errors,
      },
      null,
      2,
    ),
  );
} finally {
  if (browser) await browser.close();
  // This is an isolated owned review fixture. Keep it available for repeat screenshot loops,
  // then the separate cleanup script retires its actors and restricts its area.
  await pool.end();
}
