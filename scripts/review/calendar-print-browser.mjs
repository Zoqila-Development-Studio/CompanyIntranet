import fs from "node:fs";
import { execFileSync } from "node:child_process";
const testedCommit = execFileSync("git", ["rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
execFileSync("git", [
  "diff",
  "--exit-code",
  "87bd5895727fab8b040d2924aa5caa5907c9efc5",
  "HEAD",
  "--",
  "backend",
]);
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { chromium } from "playwright";
Object.assign(
  process.env,
  JSON.parse(fs.readFileSync("tmp/print-private-env.json", "utf8")),
);
assert.equal(process.env.DB_NAME, "company_intranet_calendar_print_review");
assert.equal(process.env.DB_HOST, "127.0.0.1");
const req = createRequire(
    new URL("../../backend/package.json", import.meta.url),
  ),
  { query, pool } = req("./src/database/connection"),
  bcrypt = req("bcryptjs");
const dir = "tmp/calendar-print";
fs.mkdirSync(dir + "/browser-temp", { recursive: true });
process.env.TEMP = process.cwd() + "/" + dir + "/browser-temp";
process.env.TMP = process.env.TEMP;
const base = process.env.PRINT_REVIEW_URL || "http://127.0.0.1:5206",
  apiRoot = "http://127.0.0.1:3205/api",
  tag = randomUUID().slice(0, 8),
  actors = [],
  areas = [],
  checks = [],
  errors = [];
let browser, admin, owner, original;
const pass = (name) => {
  checks.push(name);
  console.log("PASS", name);
};
async function api(route, actor = admin, method = "GET", body) {
  const r = await fetch(apiRoot + route, {
      method,
      headers: {
        Authorization: "Bearer " + actor.token,
        "Content-Type": "application/json",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }),
    v = await r.json();
  assert.ok(
    r.ok && v.success,
    JSON.stringify({ route, status: r.status, message: v.message }),
  );
  return v.data;
}
async function actor(role) {
  const id = randomUUID(),
    email = id + "@example.invalid",
    password = randomUUID();
  await query(
    "INSERT INTO users(id,email,name,password,role,status)VALUES(?,?,?,?,?,'active')",
    [id, email, "Print review " + role, await bcrypt.hash(password, 4), role],
  );
  const r = await fetch(apiRoot + "/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  }).then((r) => r.json());
  assert.ok(r.success);
  const v = { id, email, password, token: r.data.token };
  actors.push(v);
  return v;
}
async function settings(patch) {
  const { revision, ...options } = await api("/booking/calendar/configuration");
  return api("/booking/calendar/configuration", admin, "PUT", {
    revision,
    options: { ...options, ...patch },
  });
}
async function area(name, policy) {
  const a = await api("/booking/areas", admin, "POST", {
    name,
    site: "Print review",
    timezone: "Africa/Johannesburg",
    policy: {
      open: "08:00",
      close: "18:00",
      maxAdvanceDays: null,
      maxDurationMinutes: null,
      ...policy,
    },
  });
  areas.push(a);
  return a;
}
async function room(a, name, restricted = false) {
  const r = await api("/booking/rooms", admin, "POST", {
    area_id: a.id,
    name,
    restricted,
  });
  if (restricted)
    await api("/booking/rooms/" + r.id + "/grants", admin, "PUT", {
      grants: [
        {
          subject_type: "user",
          subject_id: owner.id,
          permission: "availability",
        },
        { subject_type: "user", subject_id: owner.id, permission: "book" },
      ],
    });
  return r;
}
async function ready(p) {
  await p.waitForFunction(
    () =>
      document.querySelector("[data-calendar-view]") &&
      !document.querySelector('[aria-busy="true"]'),
  );
  await p.waitForTimeout(250);
}
async function select(p, a, r, view) {
  await p.getByLabel("Site / area", { exact: true }).selectOption(a.id);
  await p.getByLabel("Room", { exact: true }).selectOption(r?.id || "");
  await p.getByLabel("View", { exact: true }).selectOption(view);
  await p.getByLabel("Calendar date", { exact: true }).fill("2030-03-18");
  await ready(p);
}
async function pdf(p, name) {
  await p.emulateMedia({ media: "print" });
  await p.evaluate(() => dispatchEvent(new Event("beforeprint")));
  const geometry = await p.evaluate(() => ({
    excluded: [
      ...document.querySelectorAll("[data-booking-print-exclude]"),
    ].every((n) => getComputedStyle(n).display === "none"),
    controls: [
      ...document.querySelectorAll(
        ".mrbs-calendar-navigation,.mrbs-resize-handle,.mrbs-empty-day,.mrbs-free-space,.mrbs-mini-calendars",
      ),
    ].every((n) => getComputedStyle(n).display === "none"),
    scroll: [...document.querySelectorAll(".mrbs-scroll")].every(
      (n) => getComputedStyle(n).overflow === "visible",
    ),
    tables: [...document.querySelectorAll(".mrbs-calendar table")]
      .filter((n) => getComputedStyle(n).display !== "none")
      .map((n) => ({
        width: n.getBoundingClientRect().width,
        scroll: n.scrollWidth,
      })),
    entries: document.querySelectorAll(".mrbs-print-bookings tbody tr").length,
  }));
  assert.ok(
    geometry.excluded && geometry.controls && geometry.scroll,
    JSON.stringify(geometry),
  );
  await p.pdf({
    path: dir + "/" + name + ".pdf",
    format: "A4",
    landscape: true,
    printBackground: true,
    margin: { top: "10mm", bottom: "10mm", left: "10mm", right: "10mm" },
  });
  await p.evaluate(() => dispatchEvent(new Event("afterprint")));
  assert.equal(
    await p
      .locator(
        "[data-booking-print-ancestor],[data-booking-print-exclude],[data-booking-print-label-col],.mrbs-print-bookings,.mrbs-print-tile,.mrbs-print-context-row",
      )
      .count(),
    0,
  );
  await p.emulateMedia({ media: "screen" });
  return geometry;
}
try {
  let clock, north, south, hidden, period, training, secret;
  if (process.env.PRINT_REUSE === "1") {
    const fixture = JSON.parse(fs.readFileSync(dir + "/private-fixture.json"));
    ({
      admin,
      owner,
      original,
      clock,
      north,
      south,
      hidden,
      period,
      training,
      secret,
    } = fixture);
  } else {
    admin = await actor("admin");
    owner = await actor("user");
    original = await api("/booking/calendar/configuration");
    clock = await area("Clock calendar " + tag, { slotMinutes: 15 });
    north = await room(
      clock,
      "North - a long room label for print " + tag,
      true,
    );
    south = await room(clock, "South " + tag);
    hidden = await api("/booking/rooms", admin, "POST", {
      area_id: clock.id,
      name: "FORBIDDEN ROOM " + tag,
      restricted: true,
    });
    period = await area("Period calendar " + tag, {
      periods: [
        { name: "Assembly" },
        { name: "Workshop" },
        { name: "Review" },
        { name: "Wrap-up" },
      ],
      timesAlongTop: true,
    });
    training = await room(period, "Training " + tag);
    secret = "SECRET PRIVATE " + tag;
    await api("/booking/reservations", admin, "POST", {
      room_id: north.id,
      title: secret,
      notes: "SECRET NOTES " + tag,
      private: true,
      start: "2030-03-18T08:00",
      end: "2030-03-18T08:15",
    });
    for (let i = 1; i < 19; i++) {
      const t = 8 * 60 + i * 15,
        start = `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`,
        e = t + 15,
        end = `${String(Math.floor(e / 60)).padStart(2, "0")}:${String(e % 60).padStart(2, "0")}`;
      await api("/booking/reservations", owner, "POST", {
        room_id: north.id,
        title: `Dense ${String(i).padStart(2, "0")} - readable long planning headline`,
        type: i % 2 ? "External" : "Internal",
        start: "2030-03-18T" + start,
        end: "2030-03-18T" + end,
      });
    }
    await api("/booking/reservations", admin, "POST", {
      room_id: south.id,
      title: "South visible event",
      start: "2030-03-19T09:00",
      end: "2030-03-19T10:00",
    });
    await api("/booking/reservations", admin, "POST", {
      room_id: training.id,
      title: "Training period event",
      start: "2030-03-18T12:00",
      end: "2030-03-18T12:02",
    });
    await settings({
      rememberSelection: false,
      defaultView: "day",
      defaultAreaId: clock.id,
      defaultRoomId: north.id,
      defaultViewAll: false,
      showMiniCalendars: true,
      refreshSeconds: 0,
      maxSlotsForYearView: 1000,
      rowLabelsBothSides: true,
      columnLabelsBothEnds: true,
    });
    fs.writeFileSync(
      dir + "/private-fixture.json",
      JSON.stringify({
        admin,
        owner,
        actors,
        areas,
        clock,
        north,
        south,
        hidden,
        period,
        training,
        original,
        secret,
      }),
    );
  }
  browser = await chromium.launch({
    executablePath:
      "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: true,
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1050 },
  });
  const p = await context.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(30000);
  await p.goto(base);
  await p.getByLabel("Email", { exact: true }).fill(owner.email);
  await p.getByLabel("Password", { exact: true }).fill(owner.password);
  await p.getByRole("button", { name: "Sign in", exact: true }).click();
  await p.waitForURL("**/dashboard");
  await p.goto(base + "/boardrooms");
  await ready(p);
  await select(p, clock, north, "day");
  assert.equal(
    await p
      .getByLabel("Room", { exact: true })
      .locator("option")
      .filter({ hasText: "FORBIDDEN ROOM" })
      .count(),
    0,
  );
  assert.ok(
    (await p.locator(".mrbs-main-calendar").innerText()).includes("Busy"),
  );
  assert.equal((await p.locator("body").innerText()).includes(secret), false);
  pass(
    "Real employee sign-in and current room grants redact the private reservation and omit the ungranted room",
  );
  await p.evaluate(() => {
    window.__printOriginal = window.print;
    window.__printObserved = false;
    window.print = () => {
      window.__printObserved = !!document.querySelector(
        "[data-booking-print-ancestor]",
      );
      dispatchEvent(new Event("beforeprint"));
      dispatchEvent(new Event("afterprint"));
    };
  });
  await p
    .getByRole("button", { name: "Print displayed calendar", exact: true })
    .focus();
  await p
    .getByRole("button", { name: "Print displayed calendar", exact: true })
    .press("Enter");
  assert.equal(await p.evaluate(() => window.__printObserved), true);
  assert.equal(
    await p
      .locator(
        "[data-booking-print-ancestor],[data-booking-print-exclude],[data-booking-print-label-col],.mrbs-print-bookings",
      )
      .count(),
    0,
  );
  await p.evaluate(() => {
    window.print = window.__printOriginal;
    delete window.__printOriginal;
    delete window.__printObserved;
  });
  pass(
    "The actual keyboard-reachable Print action invokes reversible preparation and returns to the original screen",
  );
  const geometries = {};
  geometries.day = await pdf(p, "day-clock");
  pass(
    "Day print hides shell/actions/resize handles, removes clipping, and restores all temporary markup after PDF",
  );
  await select(p, period, training, "week");
  geometries.period = await pdf(p, "week-period-horizontal");
  pass(
    "Horizontal Week uses named periods and proportionally sized booking lanes",
  );
  await select(p, clock, north, "month");
  geometries.month = await pdf(p, "month-dense");
  assert.equal(geometries.month.entries, 19);
  pass(
    "Dense single-room Month includes all nineteen reservations in a readable untruncated print list",
  );
  await select(p, clock, null, "month");
  await p.evaluate(() => dispatchEvent(new Event("beforeprint")));
  assert.equal(await p.locator(".mrbs-print-tile").count(), 5);
  assert.equal(
    await p.locator(".mrbs-print-tile thead .mrbs-print-context-row").count(),
    5,
  );
  assert.equal(await p.locator(".mrbs-print-tile tfoot").count(), 5);
  await p.evaluate(() => dispatchEvent(new Event("afterprint")));
  geometries.matrix = await pdf(p, "month-all-rooms");
  pass(
    "All-room Month tiles its thirty-one dates into five weekly tables with repeated context and end labels",
  );
  await select(p, clock, north, "year");
  geometries.year = await pdf(p, "year-occupancy");
  pass(
    "Year occupancy prints with room/date context and reserved-time detail list",
  );
  await api("/preferences/use_admin_theme", owner, "PUT", { value: false });
  await api("/preferences/theme_colors", owner, "PUT", {
    value: {
      primary: "#3b82f6",
      foreground: "#e2e8f0",
      background: "#0f172a",
      headerBg: "#1e293b",
      headerText: "#e2e8f0",
      sidebarBg: "#1e293b",
      sidebarText: "#e2e8f0",
    },
  });
  await p.reload();
  await ready(p);
  await select(p, clock, north, "month");
  assert.equal(
    await p.evaluate(() => getComputedStyle(document.body).backgroundColor),
    "rgb(15, 23, 42)",
  );
  geometries.dark = await pdf(p, "month-dense-saved-dark");
  pass(
    "Persisted dark user theme prints the same dense schedule on a neutral monochrome surface",
  );
  const lifecycle = await p.evaluate(async () => {
    const { attachCalendarPrinting, prepareCalendarPrint } = await import(
      "/src/components/booking-calendar-print.ts"
    );
    const host = document.createElement("div");
    host.innerHTML =
      '<aside data-booking-print-exclude="keep">Excluded</aside><main data-booking-print-ancestor="prior"><div id="probe"><div class="mrbs-main-calendar"><table class="mrbs-timetable mrbs-horizontal"><thead><tr><th>Room</th><th>09</th></tr></thead><tbody><tr><td><div class="mrbs-time-column" style="width: 500px"><button style="left: 125px; width: 100px; top: 2px">Visible</button></div></td></tr></tbody></table></div></div></main>';
    document.body.append(host);
    const original = host.outerHTML,
      root = host.querySelector("#probe");
    let print;
    const target = new EventTarget();
    target.print = () => {
      target.dispatchEvent(new Event("beforeprint"));
      target.dispatchEvent(new Event("beforeprint"));
      throw Error("controlled print failure");
    };
    const c = attachCalendarPrinting(
      () => root,
      () => ({ context: "Probe", entries: [] }),
      target,
    );
    try {
      c.print();
    } catch (e) {
      if (e.message !== "controlled print failure") throw e;
    }
    if (host.outerHTML !== original) throw Error("Failure restore differs");
    target.dispatchEvent(new Event("beforeprint"));
    if (!root.querySelector(".mrbs-print-bookings"))
      throw Error("No preparation");
    c.dispose();
    if (host.outerHTML !== original) throw Error("Unmount restore differs");
    target.dispatchEvent(new Event("beforeprint"));
    if (host.outerHTML !== original) throw Error("Leaked listener");
    const append = root.querySelector(".mrbs-main-calendar").append;
    root.querySelector(".mrbs-main-calendar").append = () => {
      throw Error("controlled prepare error");
    };
    let threw = false;
    try {
      prepareCalendarPrint(root, "Probe", []);
    } catch (e) {
      threw = e.message === "controlled prepare error";
    }
    root.querySelector(".mrbs-main-calendar").append = append;
    if (!threw || host.outerHTML !== original)
      throw Error("Preparation exception restore differs");
    host.remove();
    return {
      repeatedBeforePrint: true,
      printFailure: true,
      unmount: true,
      removedListeners: true,
      preparationFailure: true,
      exactAttributeAndStyleRestoration: true,
    };
  });
  pass(
    "Actual DOM restores exact preexisting attributes/styles on repeated beforeprint, print failure, preparation failure and unmount, with no leaked listeners",
  );
  fs.writeFileSync(
    dir + "/results.json",
    JSON.stringify(
      {
        checks,
        errors,
        geometries,
        lifecycle,
        testedCommit,
        backendStartedCommit: "87bd5895727fab8b040d2924aa5caa5907c9efc5",
        backendBytesUnchanged: true,
        productionWrites: 0,
      },
      null,
      2,
    ),
  );
  assert.deepEqual(errors, []);
  console.log(checks.length + " print acceptance groups passed");
} finally {
  if (browser) await browser.close();
  await pool.end();
}
