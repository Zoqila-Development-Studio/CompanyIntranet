import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { chromium } from "playwright";
// Run from the CompanyIntranet checkout root against an isolated seeded review API.
if (!fs.existsSync(path.resolve("src/pages/Dashboard.tsx")))
  throw Error("Run this review from the CompanyIntranet checkout root");
const tmpRoot = path.resolve("tmp");
const dir = path.resolve(
  process.env.REVIEW_OUTPUT || "tmp/phase-review/phase-2-calendar-freshness",
);
if (!dir.toLowerCase().startsWith((tmpRoot + path.sep).toLowerCase()))
  throw Error("Review artifacts must stay under this checkout tmp directory");
fs.mkdirSync(dir, { recursive: true });
const temp = path.join(dir, "browser-temp");
fs.mkdirSync(temp, { recursive: true });
process.env.TEMP = temp;
process.env.TMP = temp;
const root = (process.env.REVIEW_API || "http://localhost:3188/api").replace(
    /\/$/,
    "",
  ),
  base = (process.env.REVIEW_URL || "http://127.0.0.1:5188").replace(/\/$/, "");
for (const value of [root, base]) {
  const url = new URL(value);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  )
    throw Error("Use an isolated loopback review instance");
}
async function login(email, password) {
  const x = await fetch(root + "/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  }).then((r) => r.json());
  assert.ok(x.success);
  return x.data;
}
const admin = await login(
    process.env.REVIEW_ADMIN_EMAIL || "admin@company.com",
    process.env.REVIEW_ADMIN_PASSWORD || "admin123",
  ),
  user = await login(
    process.env.REVIEW_USER_EMAIL || "user@company.com",
    process.env.REVIEW_USER_PASSWORD || "user123",
  );
const date = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Africa/Johannesburg",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date(Date.now() + 30 * 86400000));
async function api(url, actor = admin, method = "GET", body) {
  const r = await fetch(root + "/booking" + url, {
    method,
    headers: {
      Authorization: "Bearer " + actor.token,
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const x = await r.json();
  assert.ok(x.success, r.status + " " + x.message);
  return x.data;
}
const area = await api("/areas", admin, "POST", {
    name: "Freshness review " + Date.now(),
    site: "Local review",
    policy: { maxAdvanceDays: 3660 },
  }),
  rooms = [];
for (const name of ["A", "B", "Empty"])
  rooms.push(
    await api("/rooms", admin, "POST", {
      name: "Freshness " + name + " " + Date.now(),
      area_id: area.id,
    }),
  );
await api("/reservations", user, "POST", {
  room_id: rooms[0].id,
  title: "Fresh schedule A",
  start: date + "T09:00",
  end: date + "T10:00",
});
await api("/reservations", user, "POST", {
  room_id: rooms[1].id,
  title: "Fresh schedule B",
  start: date + "T11:00",
  end: date + "T12:00",
});
const browser = await chromium.launch({
    downloadsPath: path.join(dir, "downloads"),
    tracesDir: path.join(dir, "traces"),
  }),
  p = await browser.newPage({ viewport: { width: 1440, height: 1000 } }),
  errors = [];
p.setDefaultTimeout(45000);
p.on("pageerror", (e) => errors.push(e.message));
const holds = [],
  allHolds = [],
  checks = [];
let failureRoom = "";
function hold(room) {
  let started, release, completed;
  const value = {
    room,
    started: new Promise((r) => (started = r)),
    release: () => release(),
    completed: new Promise((r) => (completed = r)),
    waiting: new Promise((r) => (release = r)),
    markStarted: () => started(),
    markCompleted: () => completed(),
  };
  holds.push(value);
  allHolds.push(value);
  return value;
}
try {
  await p.route(
    (url) => url.pathname === "/api/booking/reservations",
    async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      const id = new URL(route.request().url()).searchParams.get("room");
      if (id === failureRoom) {
        failureRoom = "";
        return route.fulfill({
          status: 503,
          headers: {
            "content-type": "application/json",
            "access-control-allow-origin": base,
            "access-control-allow-credentials": "true",
          },
          body: JSON.stringify({
            success: false,
            message: "Review availability request failed",
          }),
        });
      }
      const index = holds.findIndex((item) => item.room === id);
      if (index < 0) return route.continue();
      const value = holds.splice(index, 1)[0];
      const response = await route.fetch();
      value.markStarted();
      await value.waiting;
      await route.fulfill({ response });
      value.markCompleted();
    },
  );
  await p.goto(base);
  await p.evaluate((t) => localStorage.setItem("auth_token", t), user.token);
  await p.goto(base + "/boardrooms");
  await p
    .getByLabel("Site / area")
    .locator('option[value="' + area.id + '"]')
    .waitFor({ state: "attached" });
  await p.getByLabel("Site / area").selectOption(area.id);
  await p.getByLabel("Room", { exact: true }).selectOption(rooms[0].id);
  await p.getByLabel("View", { exact: true }).selectOption("day");
  await p.getByLabel("Calendar date").fill(date);
  await p.getByRole("button", { name: /^Fresh schedule A/ }).waitFor();
  const loading = hold(rooms[1].id);
  await p.getByLabel("Room", { exact: true }).selectOption(rooms[1].id);
  await loading.started;
  assert.equal(
    await p.getByRole("button", { name: /^Fresh schedule A/ }).isVisible(),
    false,
  );
  assert.equal(
    await p.getByRole("button", { name: /^Fresh schedule B/ }).count(),
    0,
  );
  await p.getByText("Loading availability…", { exact: true }).waitFor();
  await p.screenshot({ path: path.join(dir, "loading-new-room-desktop.png") });
  checks.push(
    "Changing room hides the prior schedule immediately while the new response is delayed",
  );
  loading.release();
  await loading.completed;
  await p.getByRole("button", { name: /^Fresh schedule B/ }).waitFor();
  checks.push(
    "Only the selected room appears after its delayed response completes",
  );
  const refresh = hold(rooms[1].id);
  await p
    .getByRole("button", { name: "Refresh availability", exact: true })
    .click();
  await refresh.started;
  await p.getByLabel("Room", { exact: true }).selectOption(rooms[0].id);
  await p.getByRole("button", { name: /^Fresh schedule A/ }).waitFor();
  refresh.release();
  await refresh.completed;
  await p.waitForTimeout(200);
  assert.equal(
    await p.getByRole("button", { name: /^Fresh schedule A/ }).isVisible(),
    true,
  );
  assert.equal(
    await p.getByRole("button", { name: /^Fresh schedule B/ }).isVisible(),
    false,
  );
  checks.push(
    "A late manual-refresh response cannot overwrite a newer room selection",
  );
  failureRoom = rooms[2].id;
  await p.getByLabel("Room", { exact: true }).selectOption(rooms[2].id);
  await p
    .getByText(
      "Availability could not be loaded. Retry the current selection.",
      { exact: true },
    )
    .waitFor();
  assert.equal(
    await p.getByRole("button", { name: /^Fresh schedule A/ }).isVisible(),
    false,
  );
  assert.equal(
    await p.getByText("No reservations", { exact: true }).isVisible(),
    false,
  );
  await p.setViewportSize({ width: 390, height: 844 });
  await p.screenshot({ path: path.join(dir, "failed-new-room-mobile.png") });
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    false,
  );
  checks.push(
    "A failed selection shows an explicit unknown state with neither stale entries nor an empty-availability claim",
  );
  await p.getByRole("button", { name: "Retry", exact: true }).click();
  await p.getByText("No reservations", { exact: true }).waitFor();
  assert.equal(
    await p.getByRole("button", { name: /^Fresh schedule A/ }).isVisible(),
    false,
  );
  assert.equal(
    await p.getByRole("button", { name: /^Fresh schedule B/ }).isVisible(),
    false,
  );
  checks.push(
    "Retry loads the current empty room and confirms its empty schedule",
  );
  assert.deepEqual(errors, []);
  checks.push("Desktop/mobile fit and no uncaught browser errors");
  fs.writeFileSync(
    path.join(dir, "browser-results.json"),
    JSON.stringify({ checks, errors }, null, 2),
  );
  console.log(checks.length + " calendar freshness browser checks passed");
} finally {
  for (const value of allHolds) value.release();
  await p.waitForTimeout(100).catch(() => {});
  await browser.close();
  // Retain fixture history without leaving new public rooms visible to later
  // permission/navigation review runs in the same isolated database.
  const currentArea = (await api("/areas")).find((item) => item.id === area.id);
  const future = await api("/areas/" + area.id + "/future");
  await api("/areas/" + area.id, admin, "PUT", {
    name: currentArea.name,
    restricted: true,
    ack_future: future.map((item) => item.id),
  });
}
