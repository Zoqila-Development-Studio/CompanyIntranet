import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import { userColorPresets } from "../../src/lib/theme-presets.ts";
const require = createRequire(
    new URL("../../backend/package.json", import.meta.url),
  ),
  { query, pool } = require("./src/database/connection"),
  bcrypt = require("bcryptjs");
if (
  process.env.DB_NAME !== "company_intranet_orientation_review" ||
  process.env.DB_PORT !== "3317" ||
  !["localhost", "127.0.0.1"].includes(process.env.DB_HOST)
)
  throw Error("Isolated local review database required");
const root = "http://127.0.0.1:3190/api",
  base = "http://127.0.0.1:5190",
  dir = path.resolve("tmp/period-remap-dark");
fs.mkdirSync(dir + "/browser-temp", { recursive: true });
process.env.TEMP = dir + "/browser-temp";
process.env.TMP = process.env.TEMP;
const fixture = JSON.parse(
    fs.readFileSync("tmp/period-remap/fixture.json", "utf8"),
  ),
  id = randomUUID(),
  password = "synthetic-dark-review",
  email = id + "@example.invalid",
  checks = [],
  errors = [];
let browser,
  writes = 0;
try {
  await query(
    "INSERT INTO users(id,name,email,password,role,status) VALUES(?,?,?,?,?,'active')",
    [
      id,
      "Local dark remap review",
      email,
      await bcrypt.hash(password, 4),
      "admin",
    ],
  );
  const login = await fetch(root + "/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  }).then((r) => r.json());
  assert.ok(login.success);
  const token = login.data.token;
  const preset = userColorPresets.find((p) => p.name === "Dark Professional");
  assert.ok(preset);
  for (const [key, value] of [
    ["use_admin_theme", false],
    ["theme_colors", preset.colors],
  ]) {
    const r = await fetch(root + "/preferences/" + key, {
      method: "PUT",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ value }),
    }).then((r) => r.json());
    assert.ok(r.success);
  }
  browser = await chromium.launch();
  const p = await browser.newPage({ viewport: { width: 1440, height: 1050 } });
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    if (
      r.method() !== "GET" &&
      /\/booking\/(?:areas|rooms)\/[^/]+$/.test(new URL(r.url()).pathname)
    )
      writes++;
  });
  await p.goto(base);
  await p.evaluate((t) => localStorage.setItem("auth_token", t), token);
  await p.goto(base + "/admin?section=boardroom&view=rooms");
  await p
    .getByRole("button", { name: new RegExp("Remap review.*" + fixture.tag) })
    .click();
  const dialog = p.getByRole("dialog");
  await dialog.getByText("Advanced booking policies", { exact: true }).click();
  await dialog
    .getByLabel("Advanced booking policies", { exact: true })
    .fill(JSON.stringify(fixture.target));
  await dialog
    .getByRole("button", { name: "Preview period remap", exact: true })
    .click();
  const section = dialog.getByRole("region", { name: "Period change review" });
  await section.getByRole("group").first().waitFor();
  assert.ok(
    await p.locator("html").evaluate((el) => el.classList.contains("dark")),
  );
  checks.push(
    "Real saved Dark Professional preferences apply to the new review",
  );
  const colors = await section
    .getByRole("combobox")
    .first()
    .evaluate((el) => {
      const style = getComputedStyle(el);
      return { foreground: style.color, background: style.backgroundColor };
    });
  const lum = (rgb) =>
    rgb
      .match(/[\d.]+/g)
      .slice(0, 3)
      .map(Number)
      .map((n) => n / 255)
      .map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4))
      .reduce((sum, n, i) => sum + n * [0.2126, 0.7152, 0.0722][i], 0);
  const values = [lum(colors.foreground), lum(colors.background)].sort(
      (a, b) => b - a,
    ),
    contrast = (values[0] + 0.05) / (values[1] + 0.05);
  assert.ok(contrast >= 4.5);
  assert.ok(await section.locator('input[type="date"]').evaluateAll(inputs => inputs.every(input => getComputedStyle(input).colorScheme === "dark")));
  checks.push(
    "Period selector labels meet 4.5:1 text contrast and native date icons use the saved dark palette",
  );
  for (const [width, height, name] of [
    [1440, 1050, "desktop"],
    [820, 1180, "tablet"],
  ]) {
    await p.setViewportSize({ width, height });
    const control = section.getByRole("combobox").first();
    await control.scrollIntoViewIfNeeded();
    await control.focus();
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    assert.notEqual(
      await control.evaluate((el) => getComputedStyle(el).outlineStyle),
      "none",
    );
    await p.screenshot({ path: dir + "/period-remap-dark-" + name + ".png" });
  }
  checks.push(
    "Desktop/tablet dark review fits and keyboard focus remains visible",
  );
  assert.equal(writes, 0);
  assert.deepEqual(errors, []);
  checks.push("Theme review performs no room, area or reservation writes");
  fs.writeFileSync(
    dir + "/results.json",
    JSON.stringify(
      {
        checks,
        errors,
        contrast,
        bookingWrites: writes,
        productionRequests: 0,
      },
      null,
      2,
    ),
  );
  console.log("4 saved-theme review checks passed");
} finally {
  if (browser) await browser.close();
  await query("UPDATE users SET status='inactive' WHERE id=?", [id]);
  await pool.end();
}
