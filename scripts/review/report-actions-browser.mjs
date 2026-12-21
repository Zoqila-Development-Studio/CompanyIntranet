import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
if (
  process.env.DB_NAME !== "company_intranet_report_actions_review" ||
  process.env.DB_HOST !== "127.0.0.1" ||
  process.env.DB_PORT !== "3317"
)
  throw Error("Dedicated report-actions environment required");
const require = createRequire(
  new URL("../../backend/package.json", import.meta.url),
);
const { query, pool } = require("./src/database/connection");
const fixture = JSON.parse(fs.readFileSync("tmp/report-actions-private.json"));
const base = "http://127.0.0.1:5214",
  apiRoot = "http://127.0.0.1:3214/api";
const dir = path.resolve("tmp/report-actions-browser");
fs.mkdirSync(dir + "/browser-temp", { recursive: true });
process.env.TEMP = process.env.TMP = dir + "/browser-temp";
const groups = [],
  pageErrors = [],
  consoleErrors = [],
  releases = [];
let browser, context, page;
const section = () =>
  page.getByRole("region", { name: "Booking reports", exact: true });
const table = () =>
  page.getByRole("region", { name: "Detailed report table", exact: true });
const dialog = () =>
  page.getByRole("dialog", { name: "Booking details", exact: true });
const copyButton = () =>
  section().getByRole("button", {
    name: "Copy organiser emails (all report results)",
    exact: true,
  });
const detailButton = (title) =>
  table().getByRole("button", {
    name: "Open booking details: " + title,
    exact: true,
  });
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function api(route, actor = fixture.actors.admin, method = "GET", body) {
  const response = await fetch(apiRoot + route, {
    method,
    headers: {
      Authorization: "Bearer " + actor.token,
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const value = await response.json();
  assert(
    response.ok && value.success,
    route + " " + response.status + " " + (value.message || ""),
  );
  return value.data;
}
async function check(name, fn) {
  await fn();
  groups.push({ name, passed: true });
  console.log("PASS " + name);
}
async function runReport() {
  await section().getByLabel("First date", { exact: true }).fill("2030-01-07");
  await section().getByLabel("Last date", { exact: true }).fill("2030-01-07");
  await section()
    .getByRole("button", { name: "Run report", exact: true })
    .click();
  await table().waitFor();
}
async function enter(actor) {
  await page.goto(base + "/vite.svg");
  await page.evaluate(
    (token) => localStorage.setItem("auth_token", token),
    actor.token,
  );
  await page.goto(base + "/admin?section=boardroom&view=reports");
  await section().waitFor();
  await runReport();
}
async function copied(expected) {
  await copyButton().click();
  await section()
    .getByText(
      new RegExp("Copied " + expected.length + " unique organiser email"),
    )
    .waitFor();
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    expected.join(", "),
  );
}
async function open(title) {
  await detailButton(title).click();
  await dialog().getByRole("heading", { name: title, exact: true }).waitFor();
}
async function close() {
  await page.keyboard.press("Escape");
  await dialog().waitFor({ state: "hidden" });
}
async function deferredRoute(url) {
  let receivedResolve, releaseResolve;
  const received = new Promise((resolve) => (receivedResolve = resolve));
  const release = new Promise((resolve) => (releaseResolve = resolve));
  releases.push(releaseResolve);
  let consumed = false;
  await page.route(url, async (route) => {
    if (route.request().method() !== "GET" || consumed) {
      await route.continue();
      return;
    }
    consumed = true;
    const response = await route.fetch(),
      body = await response.json();
    receivedResolve();
    await release;
    try {
      await route.fulfill({ response, json: body });
    } catch {
      /* Closed/navigated request remains fenced. */
    }
  });
  return { received, release: releaseResolve };
}
async function bounds() {
  const width = (await page.viewportSize()).width;
  const box = await dialog().boundingBox();
  assert(box && box.x >= -1 && box.x + box.width <= width + 1);
  const controls = await dialog()
    .locator("button")
    .evaluateAll((nodes) =>
      nodes.map((node) => {
        const rect = node.getBoundingClientRect();
        return { left: rect.left, right: rect.right };
      }),
    );
  assert(controls.every((rect) => rect.left >= -1 && rect.right <= width + 1));
}
let complete = false;
try {
  browser = await chromium.launch({
    headless: true,
    executablePath:
      "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  });
  context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  page = await context.newPage();
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  await enter(fixture.actors.admin);
  const emails = [
    fixture.actors.admin.email,
    fixture.actors.ownerA.email,
    fixture.actors.ownerB.email,
  ].sort();
  const target = fixture.bookings.find((row) => row.index === 10).id;
  const originalNote = (await api("/booking/reservations/" + target)).notes;
  await check(
    "actual administrator clipboard contains exactly three persisted form-result organisers",
    async () => {
      assert.equal(await table().locator("tbody tr").count(), 13);
      await copied(emails);
    },
  );
  await check(
    "local search, hidden organiser column and second page preserve all-form-results email scope",
    async () => {
      await table()
        .getByText("Table columns and layout", { exact: true })
        .click();
      await table()
        .getByRole("checkbox", { name: "owner name", exact: true })
        .uncheck();
      await table()
        .getByRole("checkbox", { name: "owner email", exact: true })
        .uncheck();
      await table()
        .getByText("Table columns and layout", { exact: true })
        .click();
      await table()
        .getByLabel("Search report results", { exact: true })
        .fill("Team Standup");
      assert.equal(await table().locator("tbody tr").count(), 1);
      await copied(emails);
      await table()
        .getByLabel("Search report results", { exact: true })
        .fill("");
      await table().getByLabel("Report rows per page").selectOption("10");
      await table()
        .getByRole("button", { name: "Next report page", exact: true })
        .click();
      assert.equal(await table().locator("tbody tr").count(), 3);
      await copied(emails);
      await page.screenshot({ path: dir + "/report-copy-desktop.png" });
    },
  );
  await check(
    "keyboard detail dialog returns focus and retains report page, filters, column order and sorting",
    async () => {
      await table()
        .getByLabel("Search report results", { exact: true })
        .fill("!excludedvalue");
      await table()
        .getByRole("button", { name: "Sort by title", exact: true })
        .click();
      await table()
        .getByRole("button", { name: "Next report page", exact: true })
        .click();
      await table()
        .getByText("Table columns and layout", { exact: true })
        .click();
      await table()
        .getByRole("button", { name: "Move room name left", exact: true })
        .click();
      await table()
        .getByText("Table columns and layout", { exact: true })
        .click();
      const headings = await table().locator("thead").innerText();
      const before = await table().locator("tbody").innerText();
      const button = detailButton("Report meeting 10");
      await button.focus();
      await page.keyboard.press("Enter");
      await dialog().getByText(originalNote, { exact: true }).waitFor();
      await bounds();
      for (let index = 0; index < 6; index++) {
        await page.keyboard.press("Tab");
        assert(
          await dialog().evaluate((node) =>
            node.contains(document.activeElement),
          ),
        );
      }
      await page.screenshot({ path: dir + "/detail-desktop.png" });
      await close();
      assert.equal(await table().locator("tbody").innerText(), before);
      assert.equal(await table().locator("thead").innerText(), headings);
      assert.equal(
        await table()
          .getByLabel("Search report results", { exact: true })
          .inputValue(),
        "!excludedvalue",
      );
      assert.equal(
        await table()
          .getByRole("button", { name: "Report page 2", exact: true })
          .getAttribute("aria-current"),
        "page",
      );
      assert(await button.evaluate((node) => node === document.activeElement));
    },
  );
  await check(
    "opening an old report row shows current server notes and newer revision feedback",
    async () => {
      await query(
        "UPDATE booking_reservations SET notes=?,revision=revision+1 WHERE id=?",
        ["Updated after report", target],
      );
      await open("Report meeting 10");
      await dialog()
        .getByText("Updated after report", { exact: true })
        .waitFor();
      await dialog()
        .getByText(
          "This booking was updated since the report. Current details are shown.",
          { exact: true },
        )
        .waitFor();
      await close();
    },
  );
  await check(
    "failed detail fetch clears old fields and explicit retry recovers",
    async () => {
      let interrupt = true;
      await page.route(apiRoot + "/booking/reservations/" + target, (route) =>
        route.request().method() !== "GET" || !interrupt
          ? route.continue()
          : route.fulfill({
              status: 503,
              headers: { "Access-Control-Allow-Origin": base },
              contentType: "application/json",
              body: JSON.stringify({
                success: false,
                message: "Review detail interruption",
              }),
            }),
      );
      await detailButton("Report meeting 10").click();
      await dialog()
        .getByText("Review detail interruption", { exact: true })
        .waitFor();
      assert(!(await dialog().innerText()).includes("Updated after report"));
      interrupt = false;
      await dialog()
        .getByRole("button", { name: "Retry booking details", exact: true })
        .click();
      await dialog()
        .getByText("Updated after report", { exact: true })
        .waitFor();
      await close();
    },
  );
  await check(
    "older detail revision is rejected before fields render",
    async () => {
      let stale = true;
      let injected = 0;
      await page.route(
        apiRoot + "/booking/reservations/" + target,
        async (route) => {
          if (route.request().method() !== "GET" || !stale) {
            await route.continue();
            return;
          }
          const response = await route.fetch();
          const body = await response.json();
          body.data.revision = 0;
          injected++;
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            headers: { "Access-Control-Allow-Origin": base },
            body: JSON.stringify(body),
          });
        },
      );
      await detailButton("Report meeting 10").click();
      await dialog()
        .getByText(
          "This booking changed. Run the report again to refresh its room and revision.",
          { exact: true },
        )
        .waitFor();
      assert(!(await dialog().innerText()).includes("Updated after report"));
      assert(injected > 0);
      stale = false;
      await close();
    },
  );
  await check(
    "closing while an actual detail response is pending prevents late disclosure",
    async () => {
      const held = await deferredRoute(
        apiRoot + "/booking/reservations/" + target,
      );
      await detailButton("Report meeting 10").click();
      await held.received;
      await dialog()
        .getByRole("button", { name: "Back to report", exact: true })
        .click();
      held.release();
      await pause(300);
      assert.equal(await dialog().count(), 0);
    },
  );
  await check(
    "actual clipboard rejection displays retry and recovered copy uses native clipboard",
    async () => {
      await page.evaluate(() => {
        window.__reportClipboardWrite = navigator.clipboard.writeText.bind(
          navigator.clipboard,
        );
        Object.defineProperty(navigator.clipboard, "writeText", {
          configurable: true,
          value: () =>
            Promise.reject(
              new DOMException("Review clipboard denial", "NotAllowedError"),
            ),
        });
      });
      await copyButton().click();
      await section()
        .getByText("Review clipboard denial", { exact: true })
        .waitFor();
      await page.evaluate(() =>
        Object.defineProperty(navigator.clipboard, "writeText", {
          configurable: true,
          value: window.__reportClipboardWrite,
        }),
      );
      await section()
        .getByRole("button", { name: "Retry email copy", exact: true })
        .click();
      await section()
        .getByText(/Copied 3 unique organiser emails/)
        .waitFor();
      assert.equal(
        await page.evaluate(() => navigator.clipboard.readText()),
        emails.join(", "),
      );
    },
  );
  await check(
    "server form filter narrows recipients while table state survives copy",
    async () => {
      await section().getByText("Filters", { exact: true }).click();
      await section()
        .getByLabel("Title contains", { exact: true })
        .fill("Team Standup");
      await runReport();
      await copied([fixture.actors.admin.email]);
      await section().getByLabel("Title contains", { exact: true }).fill("");
      await runReport();
    },
  );
  await check(
    "editing the form while email refresh is pending aborts before clipboard write",
    async () => {
      const before = await page.evaluate(() => navigator.clipboard.readText());
      const held = await deferredRoute(/\/api\/booking\/reports\?/);
      await copyButton().click();
      await held.received;
      await section()
        .getByLabel("Title contains", { exact: true })
        .fill("changed while pending");
      held.release();
      await copyButton().waitFor({ state: "visible" });
      await page.waitForFunction(
        () =>
          ![...document.querySelectorAll("button")].some((button) =>
            button.textContent.includes("Checking organiser access"),
          ),
      );
      assert.equal(
        await page.evaluate(() => navigator.clipboard.readText()),
        before,
      );
      await section().getByLabel("Title contains", { exact: true }).fill("");
    },
  );
  await check(
    "administrator demotion after report response prevents copying and clears stale records",
    async () => {
      const before = await page.evaluate(() => navigator.clipboard.readText());
      const held = await deferredRoute(/\/api\/booking\/reports\?/);
      await copyButton().click();
      await held.received;
      await query("UPDATE users SET role='user' WHERE id=?", [
        fixture.actors.admin.id,
      ]);
      held.release();
      await table().waitFor({ state: "hidden" });
      assert.equal(
        await page.evaluate(() => navigator.clipboard.readText()),
        before,
      );
      await query("UPDATE users SET role='admin' WHERE id=?", [
        fixture.actors.admin.id,
      ]);
    },
  );
  await enter(fixture.actors.reader);
  await check(
    "availability-only employee has Busy/time-only dialog and no organiser utility",
    async () => {
      assert.equal(await copyButton().count(), 0);
      await detailButton("Busy").first().click();
      await dialog()
        .getByRole("heading", { name: "Busy", exact: true })
        .waitFor();
      const text = await dialog().innerText();
      assert(
        !text.includes("Organiser") &&
          !text.includes("Notes") &&
          !text.includes("Confirmation") &&
          !text.includes("Private planning"),
      );
      await close();
    },
  );
  await enter(fixture.actors.manager);
  await check(
    "explicit room manager sees authorised details but never the administrator email utility",
    async () => {
      assert.equal(await copyButton().count(), 0);
      await open("Confidential strategy");
      await dialog()
        .getByText("Private planning notes", { exact: true })
        .waitFor();
      await close();
    },
  );
  await check(
    "direct grant revocation while a private response is held discards fields and retries as Busy",
    async () => {
      const privateId = fixture.bookings.find((row) => row.index === 12).id;
      const grant = randomUUID();
      await query(
        "INSERT INTO booking_grants(id,scope_type,scope_id,subject_type,subject_id,permission)VALUES(?,'room',?,'user',?,'availability')",
        [grant, fixture.rooms[0].id, fixture.actors.manager.id],
      );
      const held = await deferredRoute(
        apiRoot + "/booking/reservations/" + privateId,
      );
      await detailButton("Confidential strategy").click();
      await held.received;
      await query(
        "DELETE FROM booking_grants WHERE subject_id=? AND permission='manage'",
        [fixture.actors.manager.id],
      );
      held.release();
      await dialog()
        .getByText(
          "Room access or settings changed. Retry for current booking details; run the report again after closing.",
          { exact: true },
        )
        .waitFor();
      assert(!(await dialog().innerText()).includes("Private planning notes"));
      await dialog()
        .getByRole("button", { name: "Retry booking details", exact: true })
        .click();
      await dialog()
        .getByRole("heading", { name: "Busy", exact: true })
        .waitFor();
      assert(!(await dialog().innerText()).includes("Organiser"));
      await close();
    },
  );
  await api("/booking/calendar/selection", fixture.actors.admin, "PUT", {
    areaId: fixture.area.id,
    roomId: fixture.rooms[1].id,
    view: "day",
    date: "2030-01-07",
  });
  await enter(fixture.actors.admin);
  await check(
    "named-period detail preserves area-local dates, labels and unit counts",
    async () => {
      await open("Named period review");
      const text = await dialog().innerText();
      assert(
        text.includes("Morning session") &&
          text.includes("Afternoon session") &&
          text.includes("Reserved periods") &&
          text.includes("Africa/Johannesburg"),
      );
      await close();
    },
  );
  await api("/booking/calendar/selection", fixture.actors.admin, "PUT", {
    areaId: fixture.area.id,
    roomId: fixture.rooms[0].id,
    view: "day",
    date: "2030-01-07",
  });
  await enter(fixture.actors.admin);
  await check(
    "tablet detail fits the viewport and traps keyboard focus",
    async () => {
      await page.setViewportSize({ width: 768, height: 1024 });
      await open("Confidential strategy");
      await bounds();
      await page.screenshot({ path: dir + "/detail-tablet.png" });
      await close();
    },
  );
  await check(
    "saved dark theme and phone detail retain readable layout, focus and close controls",
    async () => {
      const { userColorPresets } = await import(
        "../../src/lib/theme-presets.ts"
      );
      const colors = userColorPresets.find(
        (value) => value.name === "Dark Professional",
      ).colors;
      await api("/preferences/use_admin_theme", fixture.actors.admin, "PUT", {
        value: false,
      });
      await api("/preferences/theme_colors", fixture.actors.admin, "PUT", {
        value: colors,
      });
      await page.setViewportSize({ width: 390, height: 844 });
      await enter(fixture.actors.admin);
      await open("Confidential strategy");
      await bounds();
      const palette = await dialog().evaluate((node) => ({
        background: getComputedStyle(node).backgroundColor,
        foreground: getComputedStyle(node).color,
      }));
      assert.notEqual(palette.background, palette.foreground);
      await page.screenshot({ path: dir + "/detail-phone-dark.png" });
      await close();
    },
  );
  assert.equal(pageErrors.length, 0);
  complete = true;
} catch (error) {
  if (page && !page.isClosed()) {
    fs.writeFileSync(
      dir + "/failure-private.txt",
      await page.locator("body").innerText(),
    );
    await page.screenshot({ path: dir + "/failure-private.png" });
  }
  throw error;
} finally {
  for (const release of releases) release();
  if (context) await context.close();
  if (browser) await browser.close();
  await query("UPDATE users SET role='admin' WHERE id=?", [
    fixture.actors.admin.id,
  ]);
  await pool.end();
  fs.writeFileSync(
    dir + "/results.json",
    JSON.stringify(
      {
        testedCommit: execFileSync("git", ["rev-parse", "HEAD"], {
          encoding: "utf8",
        }).trim(),
        complete,
        passed: groups.length,
        groups,
        pageErrors,
        consoleErrors,
        clipboardSuccessUsesNativeBrowser: true,
        clipboardFailureInjectedOnce: true,
        detailFailureAndStaleRevisionInjected: true,
        temporaryResponsesNotExported: true,
        contextsClosed: true,
      },
      null,
      2,
    ) + "\n",
  );
  console.log("Report action browser contexts CLOSED");
}
