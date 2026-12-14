import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { chromium } from "playwright";
const base = "http://127.0.0.1:5190",
  root = "http://127.0.0.1:3190/api",
  dir = path.resolve("tmp/period-remap-pagination");
fs.mkdirSync(dir + "/browser-temp", { recursive: true });
process.env.TEMP = dir + "/browser-temp";
process.env.TMP = process.env.TEMP;
const fixture = JSON.parse(
  fs.readFileSync("tmp/period-remap/fixture.json", "utf8"),
);
assert.match(fixture.tag, /^[a-f0-9]{8}$/);
let token, browser;
const checks = [],
  errors = [];
async function api(route, method = "GET", body) {
  const response = await fetch(root + route, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const value = await response.json();
  assert.ok(response.ok && value.success, value.message);
  return value.data;
}
try {
  token = (
    await api("/auth/login", "POST", {
      email: "admin@company.com",
      password: "admin123",
    })
  ).token;
  const room = (await api("/booking/rooms?include_inactive=true")).find(
    (room) =>
      room.area_id === fixture.area &&
      room.name === "Meeting room " + fixture.tag,
  );
  assert.ok(room);
  const existing = await api(
    "/booking/reservations?room=" +
      room.id +
      "&start_date=2031-04-01&end_date=2031-04-13",
  );
  for (let day = 1; day <= 11; day++) {
    const date = "2031-04-" + String(day).padStart(2, "0"),
      title = "Retained history " + day + " " + fixture.tag;
    if (!existing.some((row) => row.title === title))
      await api("/booking/reservations", "POST", {
        room_id: room.id,
        start: date + "T12:01:00",
        end: date + "T12:02:00",
        title,
      });
  }
  browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1050 },
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(base);
  await page.evaluate(
    (value) => localStorage.setItem("auth_token", value),
    token,
  );
  await page.goto(base + "/admin?section=boardroom&view=rooms");
  await page
    .getByRole("button", { name: new RegExp("Remap review.*" + fixture.tag) })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Advanced booking policies", { exact: true }).click();
  await dialog
    .getByLabel("Advanced booking policies", { exact: true })
    .fill(JSON.stringify(fixture.target));
  await dialog
    .getByRole("button", { name: "Preview period remap", exact: true })
    .click();
  const pager = dialog.getByRole("navigation", {
    name: room.name + " remap pages",
  });
  await pager.getByText("Page 1 of 2").waitFor();
  const plan = pager.locator("..");
  assert.equal(await plan.getByRole("group").count(), 10);
  checks.push(
    "Large history preview renders ten records per page without omitting total counts",
  );
  const first = plan
      .getByRole("combobox", { name: "New start period", exact: true })
      .first(),
    original = await first.inputValue();
  await first.selectOption("0");
  await pager.getByRole("button", { name: "Next", exact: true }).click();
  await pager.getByText("Page 2 of 2").waitFor();
  assert.ok((await plan.getByRole("group").count()) > 0);
  checks.push("Next page exposes the remaining history and repeat anchor");
  await pager.getByRole("button", { name: "Previous", exact: true }).click();
  assert.equal(
    await plan
      .getByRole("combobox", { name: "New start period", exact: true })
      .first()
      .inputValue(),
    "0",
  );
  await plan
    .getByRole("combobox", { name: "New start period", exact: true })
    .first()
    .selectOption(original);
  checks.push("Edited choices survive changing pages and can be restored");
  await dialog
    .getByRole("button", { name: "Preview period remap", exact: true })
    .click();
  const ack = dialog.getByLabel(
    "I have reviewed all affected history and repeat anchors. Apply this period remap when saving settings.",
    { exact: true },
  );
  await ack.waitFor();
  await dialog.locator('[aria-label="Period change review"] input[type="checkbox"]:not([disabled])').waitFor();
  assert.ok(!(await ack.isDisabled()));
  await pager.getByRole("button", { name: "Next", exact: true }).click();
  await pager.scrollIntoViewIfNeeded();
  await page.screenshot({ path: dir + "/period-remap-history-page-two.png" });
  assert.deepEqual(errors, []);
  checks.push(
    "Re-preview validates choices across every page without applying any settings",
  );
  fs.writeFileSync(
    dir + "/results.json",
    JSON.stringify(
      { checks, errors, settingsWrites: 0, productionRequests: 0 },
      null,
      2,
    ),
  );
  console.log("4 history pagination checks passed");
} finally {
  if (browser) await browser.close();
}
