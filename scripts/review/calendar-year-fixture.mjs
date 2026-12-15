import fs from "node:fs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { userColorPresets } from "../../src/lib/theme-presets.ts";
assert.equal(process.env.DB_NAME, "company_intranet_year_review");
assert.equal(process.env.DB_HOST, "127.0.0.1");
assert.equal(process.env.DB_PORT, "3317");
const fixture = JSON.parse(
  fs.readFileSync("tmp/calendar-year/private-fixture.json", "utf8"),
);
async function api(route, method = "GET", body) {
  const response = await fetch("http://127.0.0.1:3197/api" + route, {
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
if (process.env.YEAR_REVIEW_THEME === "cleanup") {
  const { revision } = await api("/booking/calendar/configuration");
  const { revision: ignored, ...options } = fixture.original;
  await api("/booking/calendar/configuration", "PUT", { revision, options });
  const require = createRequire(
    new URL("../../backend/package.json", import.meta.url),
  );
  const { query, pool } = require("./src/database/connection");
  try {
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
    console.log(
      "Restored review calendar configuration; retired owned actors and restricted owned rooms/areas; booking history preserved.",
    );
  } finally {
    await pool.end();
  }
} else {
  const company = process.env.YEAR_REVIEW_THEME !== "dark";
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
