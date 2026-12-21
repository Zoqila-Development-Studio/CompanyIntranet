import fs from "node:fs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { userColorPresets } from "../../src/lib/theme-presets.ts";
assert.equal(process.env.DB_NAME, "company_intranet_report_client_review");
assert.equal(process.env.DB_HOST, "127.0.0.1");
assert.equal(process.env.DB_PORT, "3317");
const dir = "tmp/report-client-browser";
const fixture = JSON.parse(
  fs.readFileSync(dir + "/private-fixture.json", "utf8"),
);
async function api(route, method = "GET", body) {
  const response = await fetch("http://127.0.0.1:3203/api" + route, {
    method,
    headers: {
      Authorization: "Bearer " + fixture.admin.token,
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const value = await response.json();
  assert.ok(
    response.ok && value.success,
    JSON.stringify({ route, status: response.status, message: value.message }),
  );
  return value.data;
}
if (process.env.REPORT_CLIENT_THEME === "cleanup") {
  const require = createRequire(
    new URL("../../backend/package.json", import.meta.url),
  );
  const { query, pool } = require("./src/database/connection");
  try {
    const [{ status }] = await query("SELECT status FROM users WHERE id=?", [
      fixture.admin.id,
    ]);
    if (status === "active") {
      const { revision } = await api("/booking/calendar/configuration");
      const { revision: ignored, ...options } = fixture.original;
      await api("/booking/calendar/configuration", "PUT", {
        revision,
        options,
      });
    }
    for (const actor of fixture.actors)
      await query("UPDATE users SET status='inactive' WHERE id=?", [actor.id]);
    for (const room of fixture.rooms)
      await query("UPDATE booking_rooms SET restricted=1 WHERE id=?", [
        room.id,
      ]);
    for (const area of fixture.areas)
      await query("UPDATE booking_areas SET restricted=1 WHERE id=?", [
        area.id,
      ]);
    const actors = await query(
      "SELECT id FROM users WHERE id IN (" +
        fixture.actors.map(() => "?").join(",") +
        ") AND status='active'",
      fixture.actors.map((actor) => actor.id),
    );
    assert.equal(actors.length, 0);
    const results = JSON.parse(fs.readFileSync(dir + "/results.json", "utf8"));
    results.cleanup = true;
    fs.writeFileSync(
      dir + "/results.json",
      JSON.stringify(results, null, 2) + "\n",
    );
    console.log(
      "Restored calendar configuration; retired owned actors, restricted owned rooms/areas, preserved historical bookings.",
    );
  } finally {
    await pool.end();
  }
} else {
  const company = process.env.REPORT_CLIENT_THEME !== "dark";
  await api("/preferences/use_admin_theme", "PUT", { value: company });
  if (!company)
    await api("/preferences/theme_colors", "PUT", {
      value: userColorPresets.find(
        (value) => value.name === "Dark Professional",
      ).colors,
    });
  console.log(
    company
      ? "Persisted company theme"
      : "Persisted Dark Professional user theme",
  );
}
