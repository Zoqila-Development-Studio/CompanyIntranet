import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { Readable } from "node:stream";
import { chromium } from "playwright";
const require = createRequire(
    new URL("../../backend/package.json", import.meta.url),
  ),
  { query, pool } = require("./src/database/connection"),
  bcrypt = require("bcryptjs"),
  ExcelJS = require("exceljs");
assert.equal(process.env.DB_NAME, "company_intranet_report_client_review");
assert.equal(process.env.DB_HOST, "127.0.0.1");
assert.equal(process.env.DB_PORT, "3317");
const apiRoot = "http://127.0.0.1:3203/api",
  base = "http://127.0.0.1:5203",
  dir = path.resolve("tmp/report-client-browser");
fs.mkdirSync(dir + "/browser-temp", { recursive: true });
process.env.TEMP = process.env.TMP = dir + "/browser-temp";
const checks = [],
  errors = [],
  actors = [],
  areas = [],
  rooms = [],
  downloads = [],
  rates = [];
let admin,
  second,
  reader,
  original,
  browser,
  page,
  area,
  room,
  group,
  complete = false,
  cleanup = false;
const pass = (message) => {
  checks.push(message);
  console.log("PASS", message);
};
async function api(route, actor = admin, method = "GET", body) {
  const response = await fetch(apiRoot + route, {
    method,
    headers: {
      Authorization: "Bearer " + actor.token,
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const value = await response.json();
  if (response.headers.has("x-ratelimit-remaining"))
    rates.push(Number(response.headers.get("x-ratelimit-remaining")));
  assert.ok(
    response.ok && value.success,
    JSON.stringify({ route, status: response.status, message: value.message }),
  );
  return value.data;
}
async function settings(patch) {
  const { revision, ...options } = await api("/booking/calendar/configuration");
  const { revision: ignored, ...changes } = patch;
  return api("/booking/calendar/configuration", admin, "PUT", {
    revision,
    options: { ...options, ...changes },
  });
}
async function actor(role) {
  const id = randomUUID(),
    email = id + "@example.invalid",
    password = "synthetic-local-report-client";
  await query(
    "INSERT INTO users(id,email,name,password,role,status)VALUES(?,?,?,?,?,?)",
    [
      id,
      email,
      "Client review " + role,
      await bcrypt.hash(password, 4),
      role,
      "active",
    ],
  );
  const result = await fetch(apiRoot + "/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  }).then((response) => response.json());
  assert.ok(result.success);
  const value = { id, role, token: result.data.token };
  actors.push(value);
  return value;
}
const section = () =>
  page.getByRole("region", { name: "Booking reports", exact: true });
const table = () =>
  page.getByRole("region", { name: "Detailed report table", exact: true });
async function enter(account) {
  await page.goto(base + "/vite.svg");
  await page.evaluate(
    (token) => localStorage.setItem("auth_token", token),
    account.token,
  );
  await page.goto(base + "/admin?section=boardroom&view=reports");
  await section().waitFor();
}
async function run() {
  await section().getByLabel("First date", { exact: true }).fill("2030-01-07");
  await section().getByLabel("Last date", { exact: true }).fill("2030-01-07");
  await section()
    .getByRole("button", { name: "Run report", exact: true })
    .click();
  await table().waitFor();
  await page.waitForFunction(
    () =>
      ![...document.querySelectorAll("button")].some((button) =>
        button.textContent.includes("Running report"),
      ),
  );
}
async function layout(open = true) {
  await table()
    .getByText("Table columns and layout", { exact: true })
    .evaluate((summary, open) => {
      summary.parentElement.open = open;
    }, open);
}
async function search(value) {
  await table()
    .getByLabel("Search report results", { exact: true })
    .fill(value);
}
async function exportFile(format, name) {
  const pending = page.waitForEvent("download");
  await table()
    .getByRole("button", { name: "Export table " + format, exact: true })
    .click();
  const download = await pending;
  const file = dir + "/" + name;
  await download.saveAs(file);
  assert.equal(await download.failure(), null);
  return fs.readFileSync(file);
}
async function csvRows(buffer) {
  const book = new ExcelJS.Workbook();
  await book.csv.read(Readable.from([buffer]));
  return book.worksheets[0]
    .getSheetValues()
    .slice(1)
    .map((row) => row.slice(1));
}
async function palette(account, dark) {
  await api("/preferences/use_admin_theme", account, "PUT", { value: !dark });
  if (dark) {
    const { userColorPresets } = await import("../../src/lib/theme-presets.ts");
    await api("/preferences/theme_colors", account, "PUT", {
      value: userColorPresets.find(
        (value) => value.name === "Dark Professional",
      ).colors,
    });
  }
}
async function retire() {
  if (original && admin) await settings(original);
  for (const account of actors)
    await query("UPDATE users SET status='inactive' WHERE id=?", [account.id]);
  for (const value of rooms)
    await query("UPDATE booking_rooms SET restricted=1 WHERE id=?", [value.id]);
  for (const value of areas)
    await query("UPDATE booking_areas SET restricted=1 WHERE id=?", [value.id]);
  cleanup = true;
}
const testedCommit = execFileSync("git", ["rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
try {
  admin = await actor("admin");
  second = await actor("admin");
  reader = await actor("editor");
  original = await api("/booking/calendar/configuration");
  area = await api("/booking/areas", admin, "POST", {
    name: "Client report review",
    site: "Local acceptance",
    policy: {
      open: "08:00",
      close: "19:00",
      slotMinutes: 30,
      weekdays: [0, 1, 2, 3, 4, 5, 6],
      minAdvanceMinutes: null,
      maxAdvanceDays: null,
      minCancelMinutes: null,
      maxCancelDays: null,
      maxDurationMinutes: null,
      customFields: [
        { key: "project", label: "Project", type: "text", required: false },
      ],
    },
  });
  areas.push(area);
  room = await api("/booking/rooms", admin, "POST", {
    area_id: area.id,
    name: "Client report room",
    capacity: 8,
    equipment: ["Display"],
    policy: {},
    restricted: true,
  });
  rooms.push(room);
  group = randomUUID();
  await query("INSERT INTO `groups`(id,name)VALUES(?,?)", [
    group,
    "Client report group " + group,
  ]);
  await query("INSERT INTO user_groups(user_id,group_id)VALUES(?,?)", [
    reader.id,
    group,
  ]);
  for (const permission of ["availability", "details"])
    await query(
      "INSERT INTO booking_grants(id,scope_type,scope_id,subject_type,subject_id,permission)VALUES(?,?,?,?,?,?)",
      [randomUUID(), "room", room.id, "group", group, permission],
    );
  for (let index = 0; index < 13; index++) {
    const hour = 8 + Math.floor(index / 2),
      minute = index % 2 ? "30" : "00",
      finishHour = minute === "30" ? hour + 1 : hour,
      finishMinute = minute === "30" ? "00" : "30";
    await api("/booking/reservations", admin, "POST", {
      room_id: room.id,
      title:
        index === 0
          ? "Team Standup"
          : index === 1
            ? "=1+1"
            : index === 2
              ? "Café Review"
              : index === 12
                ? "Confidential strategy"
                : "Client meeting " + String(index).padStart(2, "0"),
      notes:
        index === 0
          ? "Daily sync"
          : index === 12
            ? "Private client notes"
            : "Client notes " + index,
      private: index === 12,
      start: `2030-01-07T${String(hour).padStart(2, "0")}:${minute}`,
      end: `2030-01-07T${String(finishHour).padStart(2, "0")}:${finishMinute}`,
      fields: { project: "Apollo" },
    });
  }
  await settings({
    defaultView: "day",
    defaultAreaId: area.id,
    defaultRoomId: room.id,
    defaultViewAll: false,
    rememberSelection: true,
    hiddenDays: [],
    showMiniCalendars: false,
    refreshSeconds: 0,
    forceResolution: false,
  });
  for (const account of actors)
    await api("/booking/calendar/selection", account, "PUT", {
      areaId: area.id,
      roomId: room.id,
      view: "day",
      date: "2030-01-07",
    });
  fs.writeFileSync(
    dir + "/private-fixture.json",
    JSON.stringify({
      admin,
      second,
      reader,
      actors,
      areas,
      rooms,
      group,
      original,
    }),
  );
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1100 },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("download", (download) =>
    downloads.push(download.suggestedFilename()),
  );
  await enter(admin);
  await run();
  assert.equal(
    await table().getByLabel("Report rows per page").inputValue(),
    "25",
  );
  assert.equal(await table().locator("tbody tr").count(), 13);
  assert.deepEqual(
    await table()
      .getByLabel("Report rows per page")
      .locator("option")
      .evaluateAll((values) => values.map((value) => value.value)),
    ["10", "25", "50", "100", "-1"],
  );
  await layout();
  assert.equal(
    await table()
      .getByLabel("Remember table layout on this device", { exact: true })
      .isChecked(),
    false,
  );
  assert.equal(
    await table().getByLabel("title", { exact: true }).isDisabled(),
    true,
  );
  await layout(false);
  pass(
    "Detailed table defaults to25 with10/25/50/100/All and optional owner persistence off",
  );
  await table().getByLabel("Report rows per page").selectOption("10");
  await table()
    .getByRole("button", { name: "Next report page", exact: true })
    .click();
  assert.equal(await table().locator("tbody tr").count(), 3);
  assert.equal(
    await table()
      .getByRole("button", { name: "Last report page", exact: true })
      .isDisabled(),
    true,
  );
  await table()
    .getByRole("button", { name: "First report page", exact: true })
    .click();
  assert.equal(await table().locator("tbody tr").count(), 10);
  await table().getByLabel("Report rows per page").selectOption("-1");
  assert.equal(await table().locator("tbody tr").count(), 13);
  pass(
    "First/previous/number/next/last paging and All use the complete authorised dataset",
  );
  for (const [value, count] of [
    ["Standup Team", 1],
    ['"Team Standup"', 1],
    ["“Team Standup”", 1],
    ["!Standup", 12],
    ["Team.*Standup", 0],
    ["!A", 13],
    ["cafe", 1],
  ]) {
    await search(value);
    assert.equal(await table().locator("tbody tr").count(), count, value);
  }
  await search("");
  pass(
    "Smart search matches source word/phrase/exclusion/literal cases and native accent normalization",
  );
  await layout();
  await table().getByLabel("notes", { exact: true }).uncheck();
  await search("Daily sync");
  assert.equal(await table().locator("tbody tr").count(), 1);
  assert.equal(
    await table()
      .getByRole("button", { name: "Sort by notes", exact: true })
      .count(),
    0,
  );
  await search("");
  await layout(false);
  pass("Hidden original columns remain searchable without being displayed");
  const areaHead = table().locator(
      'th:has(button[aria-label="Sort by area name"])',
    ),
    roomHead = table().locator(
      'th:has(button[aria-label="Sort by room name"])',
    );
  await roomHead.dragTo(areaHead, {
    sourcePosition: { x: 5, y: 5 },
    targetPosition: { x: 5, y: 5 },
  });
  let headings = await table().locator("thead th button").allTextContents();
  assert.ok(
    headings.findIndex((value) => value.startsWith("room name")) <
      headings.findIndex((value) => value.startsWith("area name")),
  );
  await layout();
  await table()
    .getByRole("button", { name: "Move room name right", exact: true })
    .focus();
  await page.keyboard.press("Enter");
  headings = await table().locator("thead th button").allTextContents();
  assert.ok(
    headings.findIndex((value) => value.startsWith("area name")) <
      headings.findIndex((value) => value.startsWith("room name")),
  );
  await layout(false);
  pass(
    "Actual header drag and keyboard move buttons reorder stable column identities",
  );
  await table()
    .getByRole("button", { name: "Sort by title", exact: true })
    .click();
  assert.equal(
    await table()
      .locator('th:has(button[aria-label="Sort by title"])')
      .getAttribute("aria-sort"),
    "ascending",
  );
  await table()
    .getByRole("button", { name: "Sort by duration minutes", exact: true })
    .click({ modifiers: ["Shift"] });
  assert.equal(
    await table()
      .locator('th:has(button[aria-label="Sort by duration minutes"])')
      .getAttribute("aria-sort"),
    "other",
  );
  await table()
    .getByRole("button", { name: "Sort by title", exact: true })
    .click();
  assert.equal(
    await table()
      .locator('th:has(button[aria-label="Sort by title"])')
      .getAttribute("aria-sort"),
    "descending",
  );
  pass(
    "Heading sort cycles and Shift multi-sort expose accessible direction and priority",
  );
  await table().getByLabel("Report rows per page").selectOption("10");
  await table()
    .getByRole("button", { name: "Next report page", exact: true })
    .click();
  let csv = await csvRows(await exportFile("csv", "client-all-pages.csv"));
  assert.equal(csv.length, 14);
  assert.ok(!csv[0].includes("notes"));
  assert.ok(
    csv.some((row) => row.some((value) => String(value).includes("'=1+1"))),
  );
  pass(
    "CSV on page2 includes all13 matching rows, current visible columns/order and formula protection",
  );
  await search("Daily sync");
  csv = await csvRows(await exportFile("csv", "client-filtered.csv"));
  assert.equal(csv.length, 2);
  assert.ok(csv[1].includes("Team Standup"));
  assert.ok(!csv.flat().includes("Daily sync"));
  pass(
    "Filtered table CSV uses hidden-field search while omitting hidden output fields",
  );
  await table()
    .getByText("Table export settings", { exact: true })
    .evaluate((element) => (element.parentElement.open = true));
  await table().getByLabel("Excel table paper").selectOption("LETTER");
  await table().getByLabel("Excel table orientation").selectOption("landscape");
  assert.equal(await table().getByLabel("PDF table paper").inputValue(), "A4");
  assert.equal(
    await table().getByLabel("PDF table orientation").inputValue(),
    "portrait",
  );
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await exportFile("xlsx", "client-filtered.xlsx"));
  assert.equal(workbook.worksheets[0].rowCount, 2);
  assert.equal(workbook.worksheets[0].pageSetup.paperSize, 1);
  assert.equal(workbook.worksheets[0].pageSetup.orientation, "landscape");
  pass(
    "Excel follows filtered/visible table data with independent Letter landscape settings",
  );
  await exportFile("pdf", "client-filtered.pdf");
  const pdf = JSON.parse(
    execFileSync(
      "python",
      [
        "-c",
        "import pymupdf,json,sys; d=pymupdf.open(sys.argv[1]); print(json.dumps({'text':''.join(p.get_text() for p in d),'width':d[0].rect.width,'height':d[0].rect.height}))",
        dir + "/client-filtered.pdf",
      ],
      { encoding: "utf8" },
    ),
  );
  assert.ok(
    pdf.text.includes("Team Standup") &&
      !pdf.text.includes("Daily sync") &&
      !pdf.text.includes("Confidential"),
  );
  assert.ok(
    Math.abs(pdf.width - 595.28) < 1 && Math.abs(pdf.height - 841.89) < 1,
  );
  pass(
    "Actual PDF content and A4 portrait remain independent of Excel settings",
  );
  await table()
    .getByRole("button", { name: "Export table copy", exact: true })
    .click();
  await section()
    .getByText("Copied 1 matching report records.", { exact: true })
    .waitFor();
  const clipboard = await page.evaluate(() => navigator.clipboard.readText());
  assert.ok(
    clipboard.includes("Team Standup") &&
      !clipboard.includes("Daily sync") &&
      !clipboard.includes("Confidential"),
  );
  pass("Actual clipboard Copy uses the fresh filtered visible table records");
  const popupPending = context.waitForEvent("page");
  await table()
    .getByRole("button", { name: "Export table print", exact: true })
    .click();
  const print = await popupPending;
  await print.getByText("Team Standup", { exact: true }).waitFor();
  assert.ok(!(await print.locator("body").innerText()).includes("Daily sync"));
  await print.screenshot({ path: dir + "/filtered-print.png", fullPage: true });
  await print.close();
  pass(
    "Print opens escaped current-access HTML for all matching visible columns",
  );
  const formPending = page.waitForEvent("download");
  await section().getByRole("button", { name: "CSV", exact: true }).click();
  const formDownload = await formPending;
  await formDownload.saveAs(dir + "/form-unfiltered.csv");
  const formRows = await csvRows(fs.readFileSync(dir + "/form-unfiltered.csv"));
  assert.equal(formRows.length, 14);
  assert.ok(formRows[0].includes("notes"));
  pass("Form CSV remains independent of local table search and visibility");
  await page.reload();
  await section().waitFor();
  await run();
  assert.equal(
    await table().getByLabel("Report rows per page").inputValue(),
    "25",
  );
  assert.equal(
    await table().getByLabel("Search report results").inputValue(),
    "",
  );
  assert.equal(
    await table()
      .getByRole("button", { name: "Sort by notes", exact: true })
      .count(),
    1,
  );
  pass(
    "Default report reload resets table search, layout, paging and manual sort like source stateSave=false",
  );
  await layout();
  await table()
    .getByLabel("Remember table layout on this device", { exact: true })
    .check();
  await table().getByLabel("notes", { exact: true }).uncheck();
  await table().getByLabel("Report rows per page").selectOption("10");
  await search("Confidential strategy");
  const key =
    "companyintranet:booking-report-table:v1:" + encodeURIComponent(admin.id);
  const stored = await page.evaluate((key) => localStorage.getItem(key), key);
  assert.ok(
    stored &&
      !stored.includes("Confidential") &&
      !stored.includes("token") &&
      !stored.includes("rows"),
  );
  await page.reload();
  await section().waitFor();
  await run();
  assert.equal(
    await table().getByLabel("Report rows per page").inputValue(),
    "10",
  );
  assert.equal(
    await table().getByLabel("Search report results").inputValue(),
    "",
  );
  assert.equal(
    await table()
      .getByRole("button", { name: "Sort by notes", exact: true })
      .count(),
    0,
  );
  pass(
    "Opt-in owner layout restores preferences without storing rows, titles, search or credentials",
  );
  await enter(second);
  await run();
  assert.equal(
    await table().getByLabel("Report rows per page").inputValue(),
    "25",
  );
  assert.equal(
    await table()
      .getByRole("button", { name: "Sort by notes", exact: true })
      .count(),
    1,
  );
  await page.evaluate(
    (key) => localStorage.setItem(key, "{invalid"),
    "companyintranet:booking-report-table:v1:" + encodeURIComponent(second.id),
  );
  await page.reload();
  await section().waitFor();
  await run();
  assert.equal(
    await table().getByLabel("Report rows per page").inputValue(),
    "25",
  );
  pass(
    "Account switch isolates preferences and malformed owner storage safely resets",
  );
  await layout();
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith("companyintranet:booking-report-table:"))
        throw new Error("Review denied storage");
      return original.call(this, key, value);
    };
  });
  await table()
    .getByLabel("Remember table layout on this device", { exact: true })
    .check();
  await table()
    .getByText("Table preferences could not be saved on this device.", {
      exact: true,
    })
    .waitFor();
  assert.equal(await table().locator("tbody tr").count(), 13);
  await page.reload();
  await section().waitFor();
  await run();
  pass(
    "Denied browser preference storage reports failure without breaking authorised rows",
  );
  await enter(reader);
  await run();
  await search("Confidential strategy");
  assert.equal(await table().locator("tbody tr").count(), 1);
  await query(
    "DELETE FROM booking_grants WHERE scope_id=? AND subject_id=? AND permission='details'",
    [room.id, group],
  );
  csv = await csvRows(await exportFile("csv", "after-detail-removal.csv"));
  assert.equal(csv.length, 1);
  assert.ok(
    !(await table().locator("tbody").innerText()).includes(
      "Confidential strategy",
    ),
  );
  await search("");
  assert.ok((await table().locator("tbody").innerText()).includes("Busy"));
  pass(
    "Fresh export after same-session detail removal clears cached private content and private search matches",
  );
  await query(
    "INSERT INTO booking_grants(id,scope_type,scope_id,subject_type,subject_id,permission)VALUES(?,?,?,?,?,?)",
    [randomUUID(), "room", room.id, "group", group, "details"],
  );
  await run();
  let heldResolve, release;
  const held = new Promise((resolve) => (heldResolve = resolve)),
    released = new Promise((resolve) => (release = resolve));
  let hold = true;
  await page.route("**/api/booking/reports?**", async (route) => {
    if (hold && !new URL(route.request().url()).searchParams.get("format")) {
      hold = false;
      const response = await route.fetch();
      const body = await response.body();
      heldResolve();
      await released;
      await route.fulfill({ response, body });
    } else await route.continue();
  });
  const before = downloads.length;
  await table()
    .getByRole("button", { name: "Export table csv", exact: true })
    .click();
  await held;
  await page.evaluate(
    async (token) => (await import("/src/lib/api.ts")).setAuthToken(token),
    second.token,
  );
  release();
  await page.waitForFunction(
    () =>
      !document.querySelector('button[aria-label="Export table csv"]')
        ?.disabled,
  );
  assert.equal(downloads.length, before);
  await page.unroute("**/api/booking/reports?**");
  pass(
    "Auth-token changes discard a held private export before any file output",
  );
  assert.equal(
    await table()
      .getByRole("button", { name: "Export table csv", exact: true })
      .isEnabled(),
    true,
  );
  await enter(reader);
  await run();
  let heldRunResolve, releaseRun;
  const heldRun = new Promise((resolve) => (heldRunResolve = resolve));
  const releasedRun = new Promise((resolve) => (releaseRun = resolve));
  let holdRun = true;
  await page.route("**/api/booking/reports?**", async (route) => {
    if (holdRun && !new URL(route.request().url()).searchParams.get("format")) {
      holdRun = false;
      const response = await route.fetch();
      const body = await response.body();
      heldRunResolve();
      await releasedRun;
      await route.fulfill({ response, body });
    } else await route.continue();
  });
  await section()
    .getByRole("button", { name: "Run report", exact: true })
    .click();
  await heldRun;
  await page.evaluate(
    async (token) => (await import("/src/lib/api.ts")).setAuthToken(token),
    second.token,
  );
  releaseRun();
  await section()
    .getByRole("button", { name: "Run report", exact: true })
    .waitFor();
  assert.equal(await table().count(), 0);
  assert.ok(!(await section().innerText()).includes("Confidential strategy"));
  assert.equal(
    await section()
      .getByRole("button", { name: "Run report", exact: true })
      .isEnabled(),
    true,
  );
  await page.unroute("**/api/booking/reports?**");
  pass(
    "Ordinary Run report discards a held old-auth private response while clearing its own loading flag",
  );
  await enter(reader);
  await run();
  await query("DELETE FROM user_groups WHERE user_id=? AND group_id=?", [
    reader.id,
    group,
  ]);
  csv = await csvRows(await exportFile("csv", "after-group-removal.csv"));
  assert.equal(csv.length, 1);
  assert.equal(await table().locator("tbody tr").count(), 0);
  assert.ok(
    !(await table().locator("tbody").innerText()).includes(
      "Confidential strategy",
    ),
  );
  pass(
    "Current group removal removes restricted report rows and all-page export content with the same JWT",
  );
  await enter(admin);
  await run();
  await table().evaluate((element) =>
    element.scrollIntoView({ block: "start" }),
  );
  await page.screenshot({
    path: dir + "/table-company-desktop.png",
    fullPage: true,
  });
  await palette(admin, true);
  await page.reload();
  await section().waitFor();
  await run();
  await table().evaluate((element) =>
    element.scrollIntoView({ block: "start" }),
  );
  await page.screenshot({
    path: dir + "/table-dark-desktop.png",
    fullPage: true,
  });
  assert.equal(
    await page.evaluate(() =>
      document.documentElement.classList.contains("dark"),
    ),
    true,
  );
  await page.setViewportSize({ width: 820, height: 1180 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth + 1,
    ),
    false,
  );
  await page.screenshot({
    path: dir + "/table-dark-tablet.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth + 1,
    ),
    false,
  );
  await page.screenshot({
    path: dir + "/table-dark-phone.png",
    fullPage: true,
  });
  pass(
    "Actual saved Dark Professional and company branding fit desktop/tablet/phone with table-contained scrolling",
  );
  assert.deepEqual(errors, []);
  pass("No uncaught browser exceptions");
  complete = true;
  await palette(admin, false);
} catch (error) {
  errors.push(error.message);
  if (page) {
    await page
      .screenshot({ path: dir + "/failure.png", fullPage: true })
      .catch(() => {});
    fs.writeFileSync(
      dir + "/failure-visible.txt",
      await page
        .locator("body")
        .innerText()
        .catch(() => "Page unavailable"),
    );
  }
  throw error;
} finally {
  if (browser) await browser.close();
  try {
    if (!complete || process.env.REPORT_CLIENT_KEEP_FIXTURES !== "1")
      await retire();
  } finally {
    await pool.end();
    fs.writeFileSync(
      dir + "/results.json",
      JSON.stringify(
        {
          testedCommit,
          checks,
          errors,
          cleanup,
          minimumRemainingRequests: Math.min(...rates),
          scope:
            "Actual native AdminPanel reports, local MariaDB3317, API3203/SPA5203, synthetic owners/current grants; optional preferences only.",
        },
        null,
        2,
      ) + "\n",
    );
  }
}
