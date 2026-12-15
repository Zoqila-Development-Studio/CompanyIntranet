import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(new URL("../../backend/package.json", import.meta.url));
const { query, pool } = require("./src/database/connection");
if (process.env.DB_NAME !== "company_intranet_reports_review" || process.env.DB_HOST !== "127.0.0.1" || process.env.DB_PORT !== "3317") throw Error("Use dedicated local reports database");
try {
  const fixture = JSON.parse(fs.readFileSync("tmp/reports-browser/private-fixture.json"));
  await query("UPDATE users SET status='inactive' WHERE id=? AND name='Report reviewer'", [fixture.actor.id]);
  await query("UPDATE booking_areas SET restricted=TRUE WHERE id=? AND site='Local reports'", [fixture.area.id]);
  for (const room of fixture.rooms) await query("UPDATE booking_rooms SET restricted=TRUE WHERE id=? AND area_id=?", [room.id, fixture.area.id]);
  console.log("Owned report reviewer retired and fixture area/rooms restricted; booking history retained.");
} finally { await pool.end(); }
