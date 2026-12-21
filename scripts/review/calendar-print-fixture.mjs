import fs from "node:fs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const fixture = JSON.parse(
  fs.readFileSync("tmp/calendar-print/private-fixture.json", "utf8"),
);
Object.assign(
  process.env,
  JSON.parse(fs.readFileSync("tmp/print-private-env.json", "utf8")),
);
assert.equal(process.env.DB_NAME, "company_intranet_calendar_print_review");
assert.equal(process.env.DB_HOST, "127.0.0.1");
assert.equal(process.env.DB_PORT, "3317");
const mode = process.argv[2];
assert.ok(["company", "dark", "cleanup"].includes(mode));
async function api(route, method, body, actor = fixture.owner) {
  const r = await fetch("http://127.0.0.1:3205/api" + route, {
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
if (mode === "cleanup") {
  const { revision } = await api(
      "/booking/calendar/configuration",
      "GET",
      undefined,
      fixture.admin,
    ),
    { revision: ignored, ...options } = fixture.original;
  await api(
    "/booking/calendar/configuration",
    "PUT",
    { revision, options },
    fixture.admin,
  );
  const require = createRequire(
      new URL("../../backend/package.json", import.meta.url),
    ),
    { query, pool } = require("./src/database/connection");
  try {
    for (const actor of fixture.actors)
      await query("UPDATE users SET status='inactive' WHERE id=?", [actor.id]);
    for (const area of fixture.areas)
      await query("UPDATE booking_areas SET restricted=1,active=0 WHERE id=?", [
        area.id,
      ]);
  } finally {
    await pool.end();
  }
  fs.writeFileSync(
    "tmp/calendar-print/cleanup.json",
    JSON.stringify(
      {
        originalConfigurationRestored: true,
        actorsRetired: fixture.actors.length,
        areasDeactivated: fixture.areas.length,
        productionWrites: 0,
      },
      null,
      2,
    ),
  );
} else
  await api("/preferences/use_admin_theme", "PUT", {
    value: mode === "company",
  });
console.log("Owned print fixture " + mode + " complete");
