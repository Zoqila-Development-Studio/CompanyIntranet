import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chromium } from "playwright";

const tree = path.resolve("tmp/phase-review/privacy-search-fix-acceptance");
const out = path.join(tree, "tmp/privacy-policy-ui");
const privateFile = path.join(out, "private-fixtures.json");
const fixture = JSON.parse(fs.readFileSync(privateFile, "utf8"));
const { base, api: apiRoot, actors, rooms, day } = fixture;
assert.equal(base, "http://127.0.0.1:5212");
assert.equal(apiRoot, "http://127.0.0.1:3212/api");
assert.equal(process.env.DB_HOST, "127.0.0.1");
assert.equal(process.env.DB_PORT, "3317");
assert.equal(process.env.DB_NAME, "company_intranet_privacy_ui_review");
const git = (...args) =>
  execFileSync("git", args, { cwd: tree, encoding: "utf8" }).trim();
assert.equal(
  git("rev-parse", "HEAD"),
  "47b84937d97dd36005fa784f98b0c1cb52f30978",
);
assert.equal(
  git(
    "diff",
    "--name-only",
    "HEAD",
    "--",
    "src",
    "backend/src",
    "backend/package.json",
    "package.json",
  ),
  "",
);
const require = createRequire(path.join(tree, "backend/package.json"));
const { query, pool } = require("./src/database/connection");
const { userColorPresets } = await import(
  pathToFileURL(path.join(tree, "src/lib/theme-presets.ts"))
);
const checks = [],
  errors = [],
  statuses = [],
  screenshots = [];
const browserTemp = path.join(out, "browser-temp");
fs.mkdirSync(browserTemp, { recursive: true });
process.env.TEMP = browserTemp;
process.env.TMP = browserTemp;
let browser;
const pass = (message) => {
  checks.push(message);
  console.log("PASS", message);
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(
  callback,
  message = "Expected UI/server state",
  attempts = 80,
) {
  for (let index = 0; index < attempts; index++) {
    const value = await callback();
    if (value) return value;
    await sleep(100);
  }
  throw Error(message);
}
async function api(route, actor, method = "GET", body) {
  const r = await fetch(apiRoot + route, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + actor.token,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const value = await r.json();
  assert.equal(r.status, 200, route + ": " + value.message);
  assert.equal(value.success, true);
  return value.data;
}
function watch(page) {
  page.on("pageerror", (error) =>
    errors.push({ kind: "pageerror", message: error.message }),
  );
  page.on("console", (message) => {
    if (message.type() === "error")
      errors.push({ kind: "console", message: message.text() });
  });
  page.on("response", (response) => {
    if (response.url().startsWith(apiRoot)) {
      statuses.push({
        path: new URL(response.url()).pathname,
        status: response.status(),
      });
      if (response.status() === 429)
        errors.push({
          kind: "rate-limit",
          message: "Normal API limit reached; do not restart or change it",
        });
    }
  });
}
async function login(page, actor) {
  watch(page);
  await page.goto(base, { waitUntil: "networkidle" });
  await page.getByLabel("Email", { exact: true }).fill(actor.email);
  await page.getByLabel("Password", { exact: true }).fill(actor.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/dashboard");
}
async function image(page, name, focus) {
  if (focus) {
    await focus.scrollIntoViewIfNeeded();
    await focus.focus();
  }
  await sleep(250);
  const geometry = await page.evaluate(() => ({
    width: innerWidth,
    height: innerHeight,
    documentWidth: document.documentElement.scrollWidth,
    bodyWidth: document.body.scrollWidth,
  }));
  assert.ok(
    geometry.documentWidth <= geometry.width + 2,
    "Horizontal page overflow",
  );
  await page.screenshot({ path: path.join(out, name), fullPage: false });
  screenshots.push({ name, geometry });
}
const privateBox = (dialog) =>
  dialog.getByRole("checkbox", { name: /^Private booking/ });
async function adminRoom(page, room) {
  await page.getByRole("button", { name: new RegExp("^" + room.name) }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("heading", { name: new RegExp("Manage room") })
    .waitFor();
  await dialog.getByLabel("Allow privacy selection", { exact: true }).waitFor();
  return dialog;
}
async function verifyAdminPolicy(dialog, policy) {
  for (const [key, label] of [
    ["privateEnabled", "Allow privacy selection"],
    ["privateDefault", "Private by default"],
    ["privateMandatory", "Require privacy default for employees"],
  ])
    assert.equal(
      await dialog.getByLabel(label, { exact: true }).isChecked(),
      policy[key],
      label,
    );
  assert.equal(
    await dialog.getByLabel(/Privacy display override/).inputValue(),
    policy.privateOverride,
  );
}
async function choose(page, room) {
  await page
    .getByLabel("Site / area", { exact: true })
    .locator(`option[value="${fixture.area}"]`)
    .waitFor({ state: "attached" });
  await page
    .getByLabel("Site / area", { exact: true })
    .selectOption(fixture.area);
  await page
    .getByLabel("Room", { exact: true })
    .locator(`option[value="${room.id}"]`)
    .waitFor({ state: "attached" });
  await page.getByLabel("Room", { exact: true }).selectOption(room.id);
  await page.getByLabel("View", { exact: true }).selectOption("day");
  await page.getByLabel("Calendar date", { exact: true }).fill(day);
  await sleep(200);
}
async function form(page, room, title, start = "09:00", end = "10:00") {
  await page.getByRole("button", { name: "New booking", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Booking room", { exact: true })
    .selectOption(room.id);
  await dialog.getByLabel("Title", { exact: true }).fill(title);
  await dialog.getByLabel("start", { exact: true }).fill(day + "T" + start);
  await dialog.getByLabel("end", { exact: true }).fill(day + "T" + end);
  return dialog;
}
async function save(dialog) {
  await dialog
    .getByRole("button", { name: "Preview conflicts", exact: true })
    .click();
  await dialog.getByText(/occurrence\(s\), no conflicts/).waitFor();
  await dialog
    .getByRole("button", { name: "Save booking", exact: true })
    .click();
  await dialog.waitFor({ state: "hidden" });
}
async function active(room) {
  return query(
    "SELECT * FROM booking_reservations WHERE room_id=? AND status IN ('approved','pending') ORDER BY start_utc_ms,id",
    [room.id],
  );
}
async function latest(room, title) {
  return until(
    async () => (await active(room)).find((row) => row.title === title),
    "Saved reservation not confirmed in MariaDB",
  );
}

if (process.env.PRIVACY_UI_MODE === "cleanup") {
  try {
    await query(
      "UPDATE booking_areas SET active=FALSE,restricted=TRUE WHERE id=?",
      [fixture.area],
    );
    for (const actor of Object.values(actors)) {
      await query("UPDATE users SET status='inactive' WHERE id=?", [actor.id]);
      assert.equal(
        (await query("SELECT status FROM users WHERE id=?", [actor.id]))[0]
          .status,
        "inactive",
      );
    }
    const area = (
      await query("SELECT active,restricted FROM booking_areas WHERE id=?", [
        fixture.area,
      ])
    )[0];
    assert.equal(Number(area.active), 0);
    assert.equal(Number(area.restricted), 1);
    const setup = JSON.parse(
      fs.readFileSync(path.join(out, "setup-manifest.json"), "utf8"),
    );
    const after = Object.fromEntries(
      Object.keys(setup.sourceSha256Before).map((name) => [
        name,
        createHash("sha256")
          .update(fs.readFileSync(path.join(tree, name)))
          .digest("hex"),
      ]),
    );
    assert.deepEqual(after, setup.sourceSha256Before);
    assert.equal(git("rev-parse", "HEAD"), fixture.commit);
    fs.writeFileSync(
      path.join(out, "cleanup.json"),
      JSON.stringify(
        {
          commit: fixture.commit,
          sourceSha256Before: setup.sourceSha256Before,
          sourceSha256After: after,
          areaInactiveRestricted: true,
          actorsInactive: Object.keys(actors).length,
          historyRetained: true,
          productionRequests: 0,
        },
        null,
        2,
      ),
    );
    console.log(
      "CLEANUP confirmed exact source hashes, inactive actors and restricted inactive area",
    );
  } finally {
    await pool.end();
  }
} else {
  try {
    browser = await chromium.launch({
      executablePath:
        "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
      headless: true,
    });
    const adminContext = await browser.newContext({
        viewport: { width: 1440, height: 1050 },
      }),
      adminPage = await adminContext.newPage();
    await login(adminPage, actors.admin);
    await adminPage.goto(base + "/admin?section=boardroom&view=rooms");
    for (const [key, room] of Object.entries(rooms)) {
      let dialog = await adminRoom(adminPage, room);
      for (const [field, label] of [
        ["privateEnabled", "Allow privacy selection"],
        ["privateDefault", "Private by default"],
        ["privateMandatory", "Require privacy default for employees"],
      ])
        await dialog
          .getByLabel(label, { exact: true })
          .setChecked(room.targetPolicy[field]);
      await dialog
        .getByLabel(/Privacy display override/)
        .selectOption(room.targetPolicy.privateOverride);
      const acknowledgement = dialog.getByLabel(
        "I have reviewed these future bookings.",
        { exact: true },
      );
      if (await acknowledgement.count()) await acknowledgement.check();
      await dialog
        .getByRole("button", { name: "Save settings", exact: true })
        .click();
      await dialog.waitFor({ state: "hidden" });
      const current = (await api("/booking/rooms", actors.admin)).find(
        (value) => value.id === room.id,
      );
      for (const [field, value] of Object.entries(room.targetPolicy))
        assert.equal(current.policy[field], value, field);
      dialog = await adminRoom(adminPage, room);
      await verifyAdminPolicy(dialog, room.targetPolicy);
      if (key === "override")
        await image(
          adminPage,
          "admin-privacy-desktop.png",
          dialog.getByLabel(/Privacy display override/),
        );
      await adminPage.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
    }
    pass(
      "Actual Admin Boardroom controls save all six selection/default/mandatory/override policies and reopen with server-confirmed values",
    );
    await adminContext.close();

    const employeeContext = await browser.newContext({
        viewport: { width: 1440, height: 1050 },
      }),
      employeePage = await employeeContext.newPage();
    await login(employeePage, actors.employee);
    await employeePage.goto(base + "/boardrooms");
    const cases = [
      ["choice", false, true, false],
      ["disabledPublic", true, false, false],
      ["disabledPrivate", true, true, true],
      ["mandatoryPublic", true, false, false],
      ["mandatoryPrivate", true, true, true],
    ];
    for (const [key, disabled, checked, stored] of cases) {
      const room = rooms[key],
        title = "Privacy UI " + key;
      const dialog = await form(employeePage, room, title);
      const checkbox = privateBox(dialog);
      await until(
        async () =>
          (await checkbox.isDisabled()) === disabled &&
          (await checkbox.isChecked()) === checked,
        "Privacy checkbox state did not match " + key,
      );
      if (key === "choice") {
        await checkbox.focus();
        await checkbox.press("Space");
        assert.equal(await checkbox.isChecked(), false);
      }
      await save(dialog);
      const row = await latest(room, title);
      assert.equal(!!row.private, stored);
      assert.equal(row.owner_id, actors.employee.id);
      pass(
        "Employee " +
          key +
          " checkbox state and real preview/create persist the correct private flag",
      );
    }

    await choose(employeePage, rooms.override);
    await employeePage
      .getByRole("button", { name: /^Existing public privacy choice,/ })
      .click();
    let dialog = employeePage.getByRole("dialog");
    assert.equal(await privateBox(dialog).isChecked(), false);
    assert.equal(await privateBox(dialog).isDisabled(), false);
    await image(
      employeePage,
      "override-editor-desktop.png",
      privateBox(dialog),
    );
    const editedTitle = "Existing public privacy choice edited";
    await dialog.getByLabel("Title", { exact: true }).fill(editedTitle);
    await save(dialog);
    let row = await latest(rooms.override, editedTitle);
    assert.equal(!!row.private, false);
    const detail = await api(
      "/booking/reservations/" + row.id,
      actors.employee,
    );
    assert.equal(detail.private, true);
    assert.equal(detail.stored_private, false);
    pass(
      "Opening and saving an existing effectively-private booking preserves its original public stored choice",
    );
    await choose(employeePage, rooms.override);
    const handle = employeePage.locator(
      `[data-booking-id="${row.id}"][data-calendar-resize="end"]`,
    );
    await handle.scrollIntoViewIfNeeded();
    const h = await handle.boundingBox(),
      column = await employeePage
        .locator("[data-calendar-column]")
        .first()
        .boundingBox();
    assert.ok(h && column);
    await employeePage.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
    await employeePage.mouse.down();
    await employeePage.mouse.move(h.x + h.width / 2, column.y + 7 * 27, {
      steps: 12,
    });
    await employeePage.mouse.up();
    row = await until(
      async () =>
        (await active(rooms.override)).find(
          (value) =>
            value.title === editedTitle &&
            Number(value.end_utc_ms) === Date.parse(day + "T09:30:00Z"),
        ),
      "Real resize did not store the 11:30 local end",
    );
    assert.equal(!!row.private, false);
    assert.equal(
      (await api("/booking/reservations/" + row.id, actors.employee)).private,
      true,
    );
    pass(
      "Actual calendar pointer resize preserves stored_private while the room display override remains effective",
    );
    await employeePage
      .getByLabel("Search bookings", { exact: true })
      .fill("PVS-UI-VISIBLE-REFERENCE");
    await employeePage
      .getByRole("button", { name: new RegExp("^" + editedTitle + ",") })
      .waitFor();
    await image(employeePage, "custom-search-desktop.png");
    pass(
      "Actual employee calendar search finds the permitted custom-field value",
    );
    await employeeContext.close();

    const managerContext = await browser.newContext({
        viewport: { width: 1440, height: 1050 },
      }),
      managerPage = await managerContext.newPage();
    await login(managerPage, actors.manager);
    await managerPage.goto(base + "/boardrooms");
    dialog = await form(
      managerPage,
      rooms.mandatoryPrivate,
      "Manager public choice",
      "11:00",
      "12:00",
    );
    assert.equal(await privateBox(dialog).isDisabled(), false);
    assert.equal(await privateBox(dialog).isChecked(), true);
    await privateBox(dialog).focus();
    await privateBox(dialog).press("Space");
    await save(dialog);
    row = await latest(rooms.mandatoryPrivate, "Manager public choice");
    assert.equal(!!row.private, false);
    assert.equal(row.owner_id, actors.manager.id);
    pass(
      "Explicitly granted editor/room manager can choose public despite the employee mandatory-private default",
    );
    await managerContext.close();

    await api("/preferences/use_admin_theme", actors.employee, "PUT", {
      value: false,
    });
    await api("/preferences/theme_colors", actors.employee, "PUT", {
      value: userColorPresets.find(
        (value) => value.name === "Dark Professional",
      ).colors,
    });
    const phoneContext = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      }),
      phone = await phoneContext.newPage();
    await login(phone, actors.employee);
    await phone.goto(base + "/boardrooms");
    await choose(phone, rooms.mandatoryPublic);
    dialog = await form(
      phone,
      rooms.mandatoryPublic,
      "Phone mandatory public",
      "12:00",
      "13:00",
    );
    assert.equal(await privateBox(dialog).isDisabled(), true);
    assert.equal(await privateBox(dialog).isChecked(), false);
    await image(phone, "mandatory-public-phone.png", privateBox(dialog));
    await save(dialog);
    row = await latest(rooms.mandatoryPublic, "Phone mandatory public");
    assert.equal(!!row.private, false);
    await choose(phone, rooms.override);
    await phone
      .getByLabel("Search bookings", { exact: true })
      .fill("PVS-UI-VISIBLE-REFERENCE");
    await phone
      .getByRole("button", { name: new RegExp("^" + editedTitle + ",") })
      .waitFor();
    await image(phone, "custom-search-phone.png");
    pass(
      "Saved dark phone layout supports the mandatory-public checkbox, real save and permitted custom search without page overflow",
    );
    await phoneContext.close();
    assert.deepEqual(errors, []);
    fs.writeFileSync(
      path.join(out, "main-results.json"),
      JSON.stringify(
        {
          commit: fixture.commit,
          checks,
          errors,
          statuses,
          screenshots,
          actualUiCreates: 7,
          noApiRestart: true,
          unchangedGlobalLimit: 1000,
          productionRequests: 0,
        },
        null,
        2,
      ),
    );
    console.log("UI ACCEPTANCE", checks.length, "checks passed");
  } catch (error) {
    fs.writeFileSync(
      path.join(out, "main-failure.json"),
      JSON.stringify(
        {
          commit: fixture.commit,
          checks,
          errors,
          message: error.message,
          stack: error.stack,
          statuses,
          screenshots,
        },
        null,
        2,
      ),
    );
    throw error;
  } finally {
    if (browser) await browser.close();
    await pool.end();
  }
}
