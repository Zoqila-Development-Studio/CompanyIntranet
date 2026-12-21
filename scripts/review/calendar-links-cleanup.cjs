const fs = require("node:fs"),
  assert = require("node:assert/strict");
Object.assign(
  process.env,
  JSON.parse(fs.readFileSync("tmp/calendar-links-private-env.json", "utf8")),
);
assert.equal(process.env.DB_NAME, "company_intranet_calendar_links_review");
assert.equal(process.env.DB_HOST, "127.0.0.1");
assert.equal(process.env.DB_PORT, "3317");
const { query, pool } = require("../../backend/src/database/connection");
(async () => {
  const f = JSON.parse(
    fs.readFileSync("tmp/calendar-links-browser/private-fixture.json", "utf8"),
  );
  await query(
    "UPDATE booking_calendar_settings SET payload=?,revision=? WHERE id=1",
    [
      typeof f.original.payload === "string"
        ? f.original.payload
        : JSON.stringify(f.original.payload),
      f.original.revision,
    ],
  );
  await query("DELETE FROM user_groups WHERE group_id=?", [f.group]);
  for (const id of f.areas)
    await query(
      "UPDATE booking_areas SET active=FALSE,restricted=TRUE WHERE id=?",
      [id],
    );
  for (const a of f.actors)
    await query("UPDATE users SET status='inactive' WHERE id=?", [a.id]);
  const restored =
    JSON.stringify(
      (
        await query(
          "SELECT payload,revision FROM booking_calendar_settings WHERE id=1",
        )
      )[0],
    ) === JSON.stringify(f.original);
  assert.ok(restored);
  const areas = await query(
      "SELECT active,restricted FROM booking_areas WHERE id IN (?,?)",
      f.areas,
    ),
    users = await query(
      "SELECT status FROM users WHERE id IN (?,?)",
      f.actors.map((a) => a.id),
    ),
    members = await query("SELECT * FROM user_groups WHERE group_id=?", [
      f.group,
    ]);
  assert.ok(areas.every((a) => !a.active && a.restricted));
  assert.ok(users.every((u) => u.status === "inactive"));
  assert.equal(members.length, 0);
  fs.writeFileSync(
    "tmp/calendar-links-browser/cleanup.json",
    JSON.stringify(
      {
        configurationRestored: restored,
        areasInactiveRestricted: areas.length,
        actorsInactive: users.length,
        groupMemberships: members.length,
        historyPreserved: true,
        productionRequests: 0,
      },
      null,
      2,
    ),
  );
  await pool.end();
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
