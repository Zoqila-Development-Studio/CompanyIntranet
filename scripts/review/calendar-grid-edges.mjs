import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { DateTime } from "luxon";
const root = process.env.REVIEW_API || "http://localhost:3188/api",
  base = process.env.REVIEW_URL || "http://127.0.0.1:5188";
for (const url of [root, base])
  if (!["localhost", "127.0.0.1"].includes(new URL(url).hostname))
    throw Error("Use loopback review services");
const dir = path.resolve(
  process.env.REVIEW_OUTPUT || "tmp/phase-review/calendar-grid-edges",
);
if (
  !dir.toLowerCase().startsWith((path.resolve("tmp") + path.sep).toLowerCase())
)
  throw Error("Keep artifacts under tmp");
fs.mkdirSync(dir, { recursive: true });
fs.mkdirSync(path.join(dir, "browser-temp"), { recursive: true });
process.env.TEMP = path.join(dir, "browser-temp");
process.env.TMP = process.env.TEMP;
async function login(email, password) {
  const x = await fetch(root + "/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  }).then((r) => r.json());
  assert.ok(x.success);
  return x.data;
}
const admin = await login("admin@company.com", "admin123"),
  user = await login("user@company.com", "user123"),
  other = await login("editor@company.com", "editor123");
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
  assert.ok(
    x.success,
    JSON.stringify({ status: r.status, message: x.message }),
  );
  return x.data;
}
const date = DateTime.now()
    .setZone("Africa/Johannesburg")
    .plus({ weeks: 6 })
    .startOf("week"),
  tag = Date.now(),
  areas = [];
async function area(name, policy) {
  const a = await api("/areas", admin, "POST", {
    name: name + " " + tag,
    site: "Local calendar edge review",
    policy: { maxAdvanceDays: 3660, ...policy },
  });
  areas.push({ ...a, name: name + " " + tag });
  const r = await api("/rooms", admin, "POST", {
    name: name + " room " + tag,
    area_id: a.id,
  });
  return { a, r };
}
const night = await area("Overnight", {
    open: "22:00",
    close: "03:00",
    slotMinutes: 30,
    forceSlots: true,
  }),
  pending = await area("Approval", {
    open: "07:00",
    close: "17:30",
    approvals: true,
  });
await api("/rooms/" + night.r.id + "/grants", admin, "PUT", {
  scope: "room",
  grants: [
    { subject_type: "user", subject_id: user.user.id, permission: "details" },
  ],
});
async function make(r, title, from, to, actor = user, extra = {}) {
  return api("/reservations", actor, "POST", {
    room_id: r.id,
    title,
    start: DateTime.fromISO(from, { zone: "Africa/Johannesburg" })
      .toUTC()
      .toISO(),
    end: DateTime.fromISO(to, { zone: "Africa/Johannesburg" }).toUTC().toISO(),
    type: "Internal",
    ...extra,
  });
}
await make(
  night.r,
  "After midnight reservation",
  date.plus({ days: 1 }).toISODate() + "T01:00",
  date.plus({ days: 1 }).toISODate() + "T02:00",
);
await make(
  night.r,
  "After-hours search result",
  date.toISODate() + "T04:00",
  date.toISODate() + "T05:00",
  admin,
  { kind: "maintenance" },
);
await make(
  pending.r,
  "Public pending request",
  date.toISODate() + "T09:00",
  date.toISODate() + "T10:00",
);
await make(
  pending.r,
  "Hidden recurring subject",
  date.toISODate() + "T11:00",
  date.toISODate() + "T12:00",
  other,
  {
    private: true,
    recurrence: { frequency: "weekly", interval: 1, count: 2, weekdays: [1] },
  },
);
const browser = await chromium.launch({
    downloadsPath: path.join(dir, "downloads"),
    tracesDir: path.join(dir, "traces"),
  }),
  p = await browser.newPage({ viewport: { width: 1440, height: 1100 } }),
  checks = [],
  errors = [],
  requests = [];
p.on("pageerror", (e) => errors.push(e.message));
p.on("request", (r) => {
  if (r.url().includes("/booking/reservations?")) requests.push(r.url());
});
const pass = (x) => {
  checks.push(x);
  console.log("PASS", x);
};
async function choose(a, r) {
  await p
    .getByLabel("Site / area")
    .locator(`option[value="${a.id}"]`)
    .waitFor({ state: "attached" });
  await p.getByLabel("Site / area").selectOption(a.id);
  await p
    .getByLabel("Room", { exact: true })
    .locator(`option[value="${r.id}"]`)
    .waitFor({ state: "attached" });
  await p.getByLabel("Room", { exact: true }).selectOption(r.id);
  // Earlier reviews may have persisted another view for this account.
  await p.getByLabel("View", { exact: true }).selectOption("day");
  await p.getByLabel("Calendar date").fill(date.toISODate());
  await p
    .getByRole("table", { name: "Room availability by time", exact: true })
    .waitFor({ timeout: 30000 });
}
try {
  await p.goto(base);
  await p.evaluate(
    (token) => localStorage.setItem("auth_token", token),
    user.token,
  );
  await p.goto(base + "/boardrooms");
  await choose(night.a, night.r);
  const initialSavedDark = await p.evaluate(() =>
    document.documentElement.classList.contains("dark"),
  );
  if (process.env.REVIEW_REQUIRE_DARK === "1")
    assert.equal(initialSavedDark, true);
  await p
    .locator(".mrbs-time-column>.mrbs-reservation-position")
    .filter({ hasText: "After midnight reservation" })
    .waitFor();
  assert.ok(
    requests.some(
      (url) =>
        new URL(url).searchParams.get("end_date") ===
        date.plus({ days: 2 }).toISODate(),
    ),
  );
  pass(
    "Overnight day queries include reservations beginning after midnight in the final operating day",
  );
  const block = p
    .locator(".mrbs-time-column>.mrbs-reservation-position")
    .filter({ hasText: "After midnight reservation" });
  assert.equal(await block.evaluate((el) => el.style.top), "162px");
  assert.equal(await block.evaluate((el) => el.style.height), "54px");
  pass(
    "After-midnight blocks occupy the correct position in the preceding operating-day timetable",
  );
  const target = p.locator(".mrbs-time-column .mrbs-free-space").last();
  await target.click({ position: { x: 20, y: 40 } });
  const dialog = p.getByRole("dialog");
  await dialog
    .getByRole("heading", { name: "New booking", exact: true })
    .waitFor();
  assert.ok(
    (await dialog.getByLabel("start", { exact: true }).inputValue()).startsWith(
      date.plus({ days: 1 }).toISODate() + "T02:30",
    ),
  );
  assert.ok(
    (await dialog.getByLabel("end", { exact: true }).inputValue()).startsWith(
      date.plus({ days: 1 }).toISODate() + "T03:00",
    ),
  );
  await p.keyboard.press("Escape");
  pass(
    "Pointer selection snaps to a valid next-day slot without crossing the closing time",
  );
  await p.getByLabel("Search bookings").fill("After-hours search result");
  await p
    .getByLabel("Booking search results")
    .getByText("After-hours search result", { exact: true })
    .waitFor();
  assert.equal(await p.locator(".mrbs-free-space").count(), 0);
  pass(
    "Search retains out-of-hours history and never treats a filtered response as free availability",
  );
  await p.getByLabel("Search bookings").fill("");
  await p
    .getByRole("table", { name: "Room availability by time", exact: true })
    .waitFor();
  await p.screenshot({
    path: path.join(dir, "overnight-desktop.png"),
    fullPage: true,
  });
  await choose(pending.a, pending.r);
  const publicPending = p
    .locator(".mrbs-time-column .mrbs-reservation")
    .filter({ hasText: "Public pending request" });
  await publicPending.waitFor();
  assert.match(await publicPending.getAttribute("class"), /mrbs-tentative/);
  assert.equal(
    await publicPending.locator('[aria-label="Pending approval"]').count(),
    1,
  );
  pass(
    "Pending public requests retain an explicit question-mark label alongside their lighter type colour",
  );
  const busy = p
    .locator(".mrbs-time-column .mrbs-reservation")
    .filter({ hasText: "Busy" });
  await busy.waitFor();
  assert.equal(
    await busy
      .locator('[aria-label="Pending approval"], [aria-label="Recurring"]')
      .count(),
    0,
  );
  assert.doesNotMatch(await busy.getAttribute("class"), /tentative/);
  assert.doesNotMatch(
    await busy.getAttribute("aria-label"),
    /pending|recurring|Hidden/,
  );
  assert.equal(
    await p
      .locator(".mrbs-desktop-calendar")
      .getByText("Hidden recurring subject", { exact: true })
      .count(),
    0,
  );
  pass(
    "Private recurring/pending entries expose only Busy and time, without recurrence or approval markers",
  );
  await p.screenshot({
    path: path.join(dir, "approval-private-desktop.png"),
    fullPage: true,
  });
  if (!initialSavedDark)
    await p.evaluate(() => {
      document.documentElement.classList.add("dark");
      const style = document.documentElement.style;
      style.setProperty("--card", "222 47% 11%");
      style.setProperty("--card-foreground", "210 40% 98%");
      style.setProperty("--background", "222 47% 11%");
      style.setProperty("--foreground", "210 40% 98%");
    });
  const contrastFor = async (locator) =>
    locator.evaluate((el) => {
      const s = getComputedStyle(el),
        canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext("2d");
      const rgb = (css) => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = css;
        ctx.fillRect(0, 0, 1, 1);
        return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
      };
      const fg = rgb(s.color);
      let bg = rgb(s.backgroundColor);
      if (s.backgroundImage !== "none")
        bg = bg.map((c) => c * (1 - 0x55 / 255) + 255 * (0x55 / 255));
      const lum = (colour) =>
        colour
          .map((c) => c / 255)
          .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
          .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
      return (
        (Math.max(lum(fg), lum(bg)) + 0.05) /
        (Math.min(lum(fg), lum(bg)) + 0.05)
      );
    });
  const contrast = await contrastFor(publicPending),
    busyContrast = await contrastFor(busy);
  assert.ok(contrast >= 4.5, String(contrast));
  assert.ok(busyContrast >= 4.5, String(busyContrast));
  pass("Pending and Busy labels retain AA contrast under a dark card surface");
  await p.screenshot({
    path: path.join(dir, "approval-dark-surface.png"),
    fullPage: true,
  });
  assert.deepEqual(errors, []);
  pass("No uncaught browser errors");
  fs.writeFileSync(
    path.join(dir, "browser-results.json"),
    JSON.stringify(
      {
        checks,
        errors,
        darkPendingContrast: contrast,
        darkBusyContrast: busyContrast,
        initialSavedDark,
        darkSurfaceQualification: initialSavedDark
          ? "Persisted Dark Professional user palette loaded before browser checks; no inline surface overrides applied"
          : "Temporary browser CSS tokens; saved user palette persistence is verified separately in Phase 1",
      },
      null,
      2,
    ),
  );
} catch (error) {
  await p
    .screenshot({ path: path.join(dir, "failure.png"), fullPage: true })
    .catch(() => {});
  fs.writeFileSync(
    path.join(dir, "failure.json"),
    JSON.stringify({ error: error.message, checks, errors }, null, 2),
  );
  throw error;
} finally {
  await browser.close();
  for (const a of areas) {
    const future = await api("/areas/" + a.id + "/future");
    await api("/areas/" + a.id, admin, "PUT", {
      name: a.name,
      restricted: true,
      ack_future: future.map((row) => row.id),
    });
  }
}
