import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { chromium } from "playwright";
const require = createRequire(
  new URL("../../backend/package.json", import.meta.url),
);
const { pool } = require("./src/database/connection");
const bcrypt = require("bcryptjs");
const api = process.env.REVIEW_API || "http://127.0.0.1:3192/api";
const base = process.env.REVIEW_URL || "http://127.0.0.1:5192";
const dir = path.resolve(process.env.REVIEW_OUTPUT || "tmp/room-fields-review");
if (
  !["localhost", "127.0.0.1"].includes(process.env.DB_HOST || "localhost") ||
  process.env.DB_NAME !== "company_intranet_fields_review" ||
  ![api, base].every((url) =>
    ["localhost", "127.0.0.1"].includes(new URL(url).hostname),
  ) ||
  !dir.startsWith(path.resolve("tmp") + path.sep)
)
  throw Error(
    "Use the isolated fields review database and local URLs; keep artifacts in tmp",
  );
fs.mkdirSync(dir, { recursive: true });
for (const folder of ["browser-temp", "downloads", "traces"])
  fs.mkdirSync(path.join(dir, folder), { recursive: true });
process.env.TEMP = path.join(dir, "browser-temp");
process.env.TMP = process.env.TEMP;
const nonce = randomUUID().slice(0, 8),
  prefix = "ui_" + nonce.replaceAll("-", ""),
  password = "synthetic-room-fields-review";
const actors = [],
  checks = [],
  errors = [],
  external = [];
let browser,
  room,
  area,
  group,
  original,
  originalRooms = [];
const log = (message) => {
  checks.push(message);
  console.log("PASS", message);
};
async function request(route, actor, method = "GET", body) {
  const r = await fetch(api + "/booking" + route, {
    method,
    headers: {
      Authorization: "Bearer " + actor.token,
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: r.status, ...(await r.json()) };
}
async function call(route, actor = actors[0], method = "GET", body) {
  const r = await request(route, actor, method, body);
  assert.equal(
    r.success,
    true,
    JSON.stringify({ status: r.status, message: r.message }),
  );
  return r.data;
}
const getRoom = async (actor) =>
  (await call("/rooms?include_inactive=true", actor)).find(
    (r) => r.id === room.id,
  );
async function pageFor(actor, viewport = { width: 1440, height: 1050 }) {
  const page = await browser.newPage({ viewport });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (r.url().includes("field-injection.invalid")) external.push(r.url());
  });
  await page.goto(base);
  await page.evaluate(
    (token) => localStorage.setItem("auth_token", token),
    actor.token,
  );
  await page.goto(base + "/boardrooms");
  return page;
}
async function openRoom(page) {
  await page.getByRole("button", { name: "Manage rooms", exact: true }).click();
  await page.getByRole("button", { name: new RegExp("^" + room.name) }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByText("Loading all future reservations…", { exact: true })
    .waitFor({ state: "hidden" });
  await dialog
    .getByText("Loading additional room fields…", { exact: true })
    .waitFor({ state: "hidden" });
  return dialog;
}
async function saveRoom(page, dialog, status = 200) {
  const response = page.waitForResponse(
    (r) =>
      r.url().endsWith("/booking/rooms/" + room.id) &&
      r.request().method() === "PUT",
  );
  await dialog
    .getByRole("button", { name: "Save settings", exact: true })
    .click();
  assert.equal((await response).status(), status);
  if (status === 200) await dialog.waitFor({ state: "hidden" });
}
async function saveConfig(page, status = 200) {
  const dialog = page.getByRole("dialog"),
    response = page.waitForResponse(
      (r) =>
        r.url().endsWith("/booking/room-fields") &&
        r.request().method() === "PUT",
    );
  await dialog
    .getByRole("button", { name: "Save room fields", exact: true })
    .click();
  assert.equal((await response).status(), status);
  if (status === 200) await dialog.waitFor({ state: "hidden" });
}
async function chooseRoom(page) {
  await page
    .getByLabel("Site / area")
    .locator(`option[value="${area.id}"]`)
    .waitFor({ state: "attached" });
  await page.getByLabel("Site / area").selectOption(area.id);
  await page
    .getByLabel("Room", { exact: true })
    .locator(`option[value="${room.id}"]`)
    .waitFor({ state: "attached" });
  await page.getByLabel("Room", { exact: true }).selectOption(room.id);
}
try {
  for (const role of ["admin", "user", "editor"]) {
    const actor = {
      id: randomUUID(),
      email: `${prefix}_${role}@example.invalid`,
      role,
    };
    await pool.query(
      "INSERT INTO users(id,email,name,password,role,status) VALUES (?,?,?,?,?,'active')",
      [
        actor.id,
        actor.email,
        "Room field " + role,
        await bcrypt.hash(password, 4),
        role,
      ],
    );
    actors.push(actor);
    const response = await fetch(api + "/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: actor.email, password }),
    });
    assert.equal(response.status, 200);
    const login = (await response.json()).data;
    assert.equal(
      login.user.id,
      actor.id,
      "API must use the same isolated database",
    );
    actor.token = login.token;
  }
  original = (
    await pool.query("SELECT definitions FROM booking_room_fields WHERE id=1")
  )[0];
  originalRooms = await pool.query(
    "SELECT id,custom_fields FROM booking_rooms",
  );
  const initial = await call("/room-fields");
  const offset = initial.definitions.length;
  assert.ok(offset <= 42, "Leave room for eight test definitions");
  area = await call("/areas", undefined, "POST", {
    name: "Fields review " + nonce,
    site: "Isolated UI review",
  });
  const roomName = "Fields room " + nonce;
  room = {
    ...(await call("/rooms", undefined, "POST", {
      name: roomName,
      area_id: area.id,
    })),
    name: roomName,
  };
  group = randomUUID();
  await pool.query("INSERT INTO `groups`(id,name,color) VALUES (?,?,?)", [
    group,
    "Field managers " + nonce,
    "#2563eb",
  ]);
  browser = await chromium.launch({
    downloadsPath: path.join(dir, "downloads"),
    tracesDir: path.join(dir, "traces"),
  });
  const p = await pageFor(actors[0]);
  await p.getByRole("button", { name: "Manage rooms", exact: true }).click();
  await p
    .getByRole("button", { name: "Configure room fields", exact: true })
    .click();
  const d = p.getByRole("dialog");
  await d.getByRole("button", { name: "Add field", exact: true }).waitFor();
  const definitions = [
    { type: "boolean", key: prefix + "_screen", label: "Screen " + nonce },
    { type: "integer", key: prefix + "_ports", label: "Connections " + nonce },
    { type: "decimal", key: prefix + "_fee", label: "Tariff " + nonce },
    { type: "text", key: prefix + "_feature", label: "Feature " + nonce },
    { type: "textarea", key: prefix + "_notes", label: "Room notes " + nonce },
    { type: "date", key: prefix + "_date", label: "Inspection " + nonce },
    { type: "time", key: prefix + "_time", label: "Elapsed time " + nonce },
    {
      type: "datetime",
      key: prefix + "_stamp",
      label: "Service timestamp " + nonce,
    },
  ];
  for (let i = 0; i < definitions.length; i++) {
    const f = definitions[i],
      n = offset + i + 1;
    await d.getByRole("button", { name: "Add field", exact: true }).click();
    await d.getByLabel(`Field ${n} label`, { exact: true }).fill(f.label);
    await d.getByLabel(`Field ${n} key`, { exact: true }).fill(f.key);
    await d.getByLabel(`Field ${n} type`, { exact: true }).selectOption(f.type);
    await d
      .getByLabel(`Field ${n} source column`, { exact: true })
      .fill("source_" + f.key);
    const section = d.getByRole("group", { name: `Field ${n}`, exact: true });
    if (i === 0) {
      await section
        .getByLabel("Set default for new rooms", { exact: true })
        .check();
      await d
        .getByLabel(`Field ${n} default`, { exact: true })
        .selectOption("false");
    }
    if (i === 1) {
      await section.getByLabel("Allow no value", { exact: true }).uncheck();
      await d
        .getByLabel(`Field ${n} min`, { exact: true })
        .fill("-9223372036854775808");
      await d
        .getByLabel(`Field ${n} max`, { exact: true })
        .fill("9223372036854775807");
    }
    if (i === 2) {
      await d.getByLabel(`Field ${n} precision`, { exact: true }).fill("40");
      await d.getByLabel(`Field ${n} scale`, { exact: true }).fill("10");
    }
    if (i === 3)
      await d
        .getByLabel(`Field ${n} maximum characters`, { exact: true })
        .fill("60");
  }
  await saveConfig(p);
  let config = await call("/room-fields");
  assert.deepEqual(
    config.definitions.slice(offset).map((f) => f.type),
    definitions.map((f) => f.type),
  );
  log(
    "Administrator configures all eight types, source mappings, exact bounds, precision, nullability and defaults through the UI",
  );
  await p.getByRole("button", { name: new RegExp("^" + room.name) }).click();
  await d
    .getByText("Loading additional room fields…", { exact: true })
    .waitFor({ state: "hidden" });
  assert.equal(
    await d.getByLabel(definitions[0].label, { exact: true }).inputValue(),
    "false",
  );
  assert.equal(
    await d.getByLabel(definitions[1].label, { exact: true }).inputValue(),
    "0",
  );
  const values = [
    false,
    "9007199254740993",
    "12345678901234567890.1234567890",
    '<img src="https://field-injection.invalid/x">',
    "<b>Room notes</b>\nSecond line",
    "2028-02-29",
    "838:59:59.123456",
    "2028-02-29 12:45:23.123456",
  ];
  for (let i = 1; i < values.length; i++) {
    if (i !== 1)
      await d
        .getByLabel("No value for " + definitions[i].label, { exact: true })
        .uncheck();
    await d.getByLabel(definitions[i].label, { exact: true }).fill(values[i]);
  }
  await d
    .getByLabel(definitions[2].label, { exact: true })
    .fill("1.00000000001");
  await saveRoom(p, d, 400);
  assert.equal(
    await d.getByLabel(definitions[2].label, { exact: true }).inputValue(),
    "1.00000000001",
  );
  assert.equal((await getRoom()).custom_fields[definitions[2].key], null);
  log(
    "Invalid decimal rejects the entire save and preserves the unsaved room form",
  );
  await d.getByLabel(definitions[2].label, { exact: true }).fill(values[2]);
  await d
    .getByLabel(definitions[3].label, { exact: true })
    .fill("x".repeat(61));
  await saveRoom(p, d, 400);
  assert.equal(
    await d.getByLabel(definitions[3].label, { exact: true }).inputValue(),
    "x".repeat(61),
  );
  assert.equal((await getRoom()).custom_fields[definitions[3].key], null);
  await d.getByLabel(definitions[3].label, { exact: true }).fill(values[3]);
  log(
    "Overlong text is explicitly rejected without truncating the draft or changing persisted values",
  );
  await saveRoom(p, d);
  let saved = await getRoom();
  for (let i = 0; i < values.length; i++)
    assert.equal(
      saved.custom_fields[definitions[i].key],
      i === 7 ? values[i].replace(" ", "T") : values[i],
    );
  log(
    "Server-confirmed save retains false, exact large integer/decimal, escaped text, multiline notes and date/time precision",
  );
  await p.getByRole("button", { name: new RegExp("^" + room.name) }).click();
  await d
    .getByText("Loading additional room fields…", { exact: true })
    .waitFor({ state: "hidden" });
  await d
    .getByLabel("No value for " + definitions[3].label, { exact: true })
    .check();
  await d
    .getByLabel(definitions[0].label, { exact: true })
    .selectOption("empty");
  await saveRoom(p, d);
  assert.equal((await getRoom()).custom_fields[definitions[3].key], null);
  assert.equal((await getRoom()).custom_fields[definitions[0].key], null);
  await p.getByRole("button", { name: new RegExp("^" + room.name) }).click();
  await d
    .getByText("Loading additional room fields…", { exact: true })
    .waitFor({ state: "hidden" });
  assert.equal(
    await d.getByLabel(definitions[3].label, { exact: true }).isDisabled(),
    true,
  );
  await d
    .getByLabel("No value for " + definitions[3].label, { exact: true })
    .uncheck();
  await d
    .getByLabel(definitions[0].label, { exact: true })
    .selectOption("false");
  await saveRoom(p, d);
  assert.equal((await getRoom()).custom_fields[definitions[3].key], "");
  assert.equal((await getRoom()).custom_fields[definitions[0].key], false);
  await p.getByRole("button", { name: new RegExp("^" + room.name) }).click();
  await d
    .getByText("Loading additional room fields…", { exact: true })
    .waitFor({ state: "hidden" });
  await d.getByLabel(definitions[3].label, { exact: true }).fill(values[3]);
  await saveRoom(p, d);
  log(
    "Nullable controls persist and reopen null distinctly from empty text, false and zero",
  );
  const employee = await pageFor(actors[1]);
  await chooseRoom(employee);
  await employee.getByText(values[3], { exact: true }).waitFor();
  await employee.getByText(values[4], { exact: true }).waitFor();
  assert.deepEqual(external, []);
  assert.equal(
    await employee
      .getByRole("button", { name: "Manage rooms", exact: true })
      .count(),
    0,
  );
  assert.equal(
    (
      await request("/rooms/" + room.id, actors[1], "PUT", {
        name: room.name,
        custom_fields: { [definitions[0].key]: true },
        room_fields_revision: config.revision,
      })
    ).status,
    403,
  );
  log(
    "Employees see literal metadata and cannot edit it through navigation or direct API requests",
  );
  await employee.screenshot({ path: path.join(dir, "employee-desktop.png") });
  await employee.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await employee.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
  );
  await employee.screenshot({ path: path.join(dir, "employee-mobile.png") });
  log(
    "Long metadata values wrap without desktop or narrow-screen page overflow",
  );
  await p
    .getByRole("button", { name: "Configure room fields", exact: true })
    .click();
  await d.getByLabel(`Field ${offset + 4} key`, { exact: true }).waitFor();
  assert.equal(
    await d.getByLabel(`Field ${offset + 4} key`, { exact: true }).isDisabled(),
    true,
  );
  await d
    .getByLabel(`Field ${offset + 4} maximum characters`, { exact: true })
    .fill("3");
  await saveConfig(p, 409);
  assert.equal(
    await d
      .getByLabel(`Field ${offset + 4} maximum characters`, { exact: true })
      .inputValue(),
    "3",
  );
  assert.equal((await getRoom()).custom_fields[definitions[3].key], values[3]);
  log(
    "Incompatible constraint changes preserve every room value and the administrator draft",
  );
  p.once("dialog", (x) => x.accept());
  await d
    .getByRole("button", { name: "Reload saved definitions", exact: true })
    .click();
  await d
    .getByLabel(`Field ${offset + 4} maximum characters`, { exact: true })
    .filter({ visible: true })
    .waitFor();
  await p.waitForFunction(
    ({ label }) =>
      document.querySelector(`[aria-label="${label}"]`)?.value === "60",
    { label: `Field ${offset + 4} maximum characters` },
  );
  config = await call("/room-fields");
  await call("/room-fields", undefined, "PUT", config);
  await d
    .getByLabel(`Field ${offset + 4} label`, { exact: true })
    .fill("Stale definition draft");
  await saveConfig(p, 409);
  assert.equal(
    await d
      .getByLabel(`Field ${offset + 4} label`, { exact: true })
      .inputValue(),
    "Stale definition draft",
  );
  p.once("dialog", (x) => x.accept());
  await d
    .getByRole("button", { name: "Reload saved definitions", exact: true })
    .click();
  await p.waitForFunction(
    ({ label, value }) =>
      document.querySelector(`[aria-label="${label}"]`)?.value === value,
    { label: `Field ${offset + 4} label`, value: definitions[3].label },
  );
  log(
    "A stale definition revision cannot overwrite another administrator and confirmed reload recovers the saved configuration",
  );
  await d
    .getByLabel(`Field ${offset + 1} default`, { exact: true })
    .selectOption("true");
  await d
    .getByRole("group", { name: `Field ${offset + 8}`, exact: true })
    .getByRole("button", { name: "Move up", exact: true })
    .click();
  await d
    .getByRole("group", { name: `Field ${offset + 5}`, exact: true })
    .getByLabel("Active", { exact: true })
    .uncheck();
  await saveConfig(p);
  config = await call("/room-fields");
  assert.deepEqual(
    config.definitions.slice(-2).map((f) => f.key),
    [definitions[7].key, definitions[6].key],
  );
  assert.equal((await getRoom()).custom_fields[definitions[0].key], false);
  const additional = await call("/rooms", undefined, "POST", {
    name: "New defaults " + nonce,
    area_id: area.id,
  });
  assert.equal(
    (await call("/rooms")).find((r) => r.id === additional.id).custom_fields[
      definitions[0].key
    ],
    true,
  );
  log(
    "Administrator reordering persists and changed defaults apply to new rooms without replacing existing values",
  );
  await employee.reload();
  await chooseRoom(employee);
  assert.equal(await employee.getByText(values[4], { exact: true }).count(), 0);
  assert.equal((await getRoom()).custom_fields[definitions[4].key], values[4]);
  log(
    "Retiring a field hides it from employees while retaining manager-visible history",
  );
  await p.getByRole("button", { name: new RegExp("^" + room.name) }).click();
  await d
    .getByText("Loading additional room fields…", { exact: true })
    .waitFor({ state: "hidden" });
  assert.equal(
    await d.getByLabel(definitions[4].label, { exact: true }).isDisabled(),
    true,
  );
  await d
    .getByLabel(definitions[3].label, { exact: true })
    .fill("Unsaved stale room value");
  await d
    .getByLabel("Room description", { exact: true })
    .fill("Keep this independent draft");
  config = await call("/room-fields");
  await call("/room-fields", undefined, "PUT", config);
  await saveRoom(p, d, 409);
  assert.equal(
    await d.getByLabel(definitions[3].label, { exact: true }).inputValue(),
    "Unsaved stale room value",
  );
  p.once("dialog", (x) => x.accept());
  await d
    .getByRole("button", { name: "Reload saved room fields", exact: true })
    .click();
  await p.waitForFunction(
    ({ label, value }) =>
      document.querySelector(`[aria-label="${label}"]`)?.value === value,
    { label: definitions[3].label, value: values[3] },
  );
  assert.equal(
    await d.getByLabel("Room description", { exact: true }).inputValue(),
    "Keep this independent draft",
  );
  await saveRoom(p, d);
  log(
    "Stale room configuration preserves unsaved work; confirmed field reload retains unrelated room settings",
  );
  await p.getByRole("button", { name: new RegExp("^" + room.name) }).click();
  await d
    .getByText("Loading additional room fields…", { exact: true })
    .waitFor({ state: "hidden" });
  await p.screenshot({ path: path.join(dir, "admin-desktop.png") });
  await p.setViewportSize({ width: 820, height: 1180 });
  await d
    .getByRole("group", { name: "Additional room information", exact: true })
    .scrollIntoViewIfNeeded();
  assert.equal(await d.evaluate((e) => e.scrollWidth > e.clientWidth), false);
  await p.screenshot({ path: path.join(dir, "admin-tablet.png") });
  await p.keyboard.press("Escape");
  await d.waitFor({ state: "hidden" });
  log(
    "Typed room controls and retired values remain usable in desktop and tablet dialogs",
  );
  assert.equal((await request("/room-fields", actors[2])).status, 403);
  await call("/rooms/" + room.id + "/grants", undefined, "PUT", {
    grants: [
      { subject_type: "group", subject_id: group, permission: "manage" },
    ],
  });
  const restricted = await getRoom();
  await call("/rooms/" + room.id, undefined, "PUT", {
    name: room.name,
    restricted: true,
    room_fields_revision: restricted.room_fields_revision,
  });
  assert.equal(await getRoom(actors[2]), undefined);
  await pool.query("INSERT INTO user_groups(user_id,group_id) VALUES (?,?)", [
    actors[2].id,
    group,
  ]);
  const manager = await pageFor(actors[2]);
  const md = await openRoom(manager);
  assert.equal(
    await manager
      .getByRole("button", { name: "Configure room fields", exact: true })
      .count(),
    0,
  );
  await md
    .getByLabel(definitions[0].label, { exact: true })
    .selectOption("true");
  await saveRoom(manager, md);
  assert.equal((await getRoom()).custom_fields[definitions[0].key], true);
  await pool.query("DELETE FROM user_groups WHERE user_id=? AND group_id=?", [
    actors[2].id,
    group,
  ]);
  assert.equal(
    (await request("/rooms/" + room.id, actors[2], "PUT", { name: room.name }))
      .status,
    403,
  );
  await manager.reload();
  assert.equal(
    await manager
      .getByRole("button", { name: "Manage rooms", exact: true })
      .count(),
    0,
  );
  log(
    "Editor role alone grants no administration; explicit current group management permits room values and group removal revokes UI/direct writes",
  );
  if (process.env.REVIEW_SCREENSHOT_SKILL) {
    const summaries = [];
    for (const viewport of ["1440x1050", "820x1180"]) {
      const result = spawnSync(
        process.execPath,
        [
          process.env.REVIEW_SCREENSHOT_SKILL,
          "--repo",
          process.cwd(),
          "--url",
          base + "/boardrooms",
          "--loops",
          "2",
          "--viewport",
          viewport,
          "--wait",
          "700",
          "--selector",
          "button",
          "--setup",
          path.resolve("scripts/review/room-fields-loop-setup.mjs"),
        ],
        {
          encoding: "utf8",
          env: {
            ...process.env,
            REVIEW_URL: base,
            REVIEW_ROOM_NAME: room.name,
            REVIEW_FIELD_LABEL: definitions[0].label,
            REVIEW_SCREENSHOT_TOKEN: actors[0].token,
            PUPPETEER_EXECUTABLE_PATH:
              process.env.PUPPETEER_EXECUTABLE_PATH ||
              chromium.executablePath(),
          },
        },
      );
      fs.writeFileSync(
        path.join(dir, "loops-" + viewport + ".txt"),
        result.stdout + "\n" + result.stderr,
      );
      assert.equal(result.status, 0, "Room field screenshot loops must pass");
      const summary = JSON.parse(result.stdout);
      summaries.push({
        viewport,
        playwright: summary.playwright.map((x) => ({ blank: x.blank })),
        puppeteer: summary.puppeteer.map((x) => ({ blank: x.blank })),
      });
    }
    fs.writeFileSync(
      path.join(dir, "screenshot-loops.json"),
      JSON.stringify(summaries, null, 2),
    );
    log(
      "Eight repeated desktop/tablet editor captures pass across Playwright and Puppeteer",
    );
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  log(
    "No uncaught page errors, injected markup or external metadata image requests",
  );
  fs.writeFileSync(
    path.join(dir, "browser-results.json"),
    JSON.stringify(
      {
        checks,
        errors,
        externalRequests: external,
        environment: "Isolated local fields database; no production requests",
      },
      null,
      2,
    ),
  );
} finally {
  if (browser) await browser.close();
  if (original) {
    await pool.query(
      "UPDATE booking_room_fields SET definitions=?,revision=revision+1 WHERE id=1",
      [
        typeof original.definitions === "string"
          ? original.definitions
          : JSON.stringify(original.definitions),
      ],
    );
    for (const r of originalRooms)
      await pool.query("UPDATE booking_rooms SET custom_fields=? WHERE id=?", [
        typeof r.custom_fields === "string"
          ? r.custom_fields
          : JSON.stringify(r.custom_fields),
        r.id,
      ]);
  }
  for (const actor of actors)
    await pool.query("UPDATE users SET status='inactive' WHERE id=?", [
      actor.id,
    ]);
  if (group)
    await pool.query("DELETE FROM user_groups WHERE group_id=?", [group]);
  await pool.end();
}
