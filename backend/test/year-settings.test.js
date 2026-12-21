const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const express = require("express");
const jwt = require("jsonwebtoken");
if (
  !/test|review/.test(process.env.DB_NAME || "") ||
  !["127.0.0.1", "localhost"].includes(process.env.DB_HOST)
)
  throw Error("Use an isolated local review database");
const { query, pool } = require("../src/database/connection");
const { optionsSchema } = require("../src/booking/calendar-settings");
const actors = ["admin", "editor", "user"].map((role) => ({
  id: randomUUID(),
  role,
}));
let server, base, original;
async function request(path, actor = actors[0], method = "GET", body) {
  const response = await fetch(base + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization:
        "Bearer " + jwt.sign({ userId: actor.id }, process.env.JWT_SECRET),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, ...(await response.json()) };
}
before(async () => {
  original = (
    await query("SELECT payload FROM booking_calendar_settings WHERE id=1")
  )[0].payload;
  for (const actor of actors)
    await query(
      "INSERT INTO users(id,email,name,password,role,status) VALUES(?,?,?,?,?,'active')",
      [
        actor.id,
        actor.id + "@example.invalid",
        "Year settings review",
        "review-only",
        actor.role,
      ],
    );
  const app = express();
  app.use(express.json());
  app.use("/", require("../src/booking/routes").router);
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  base = "http://127.0.0.1:" + server.address().port;
});
after(async () => {
  await query(
    "UPDATE booking_calendar_settings SET payload=?,revision=revision+1 WHERE id=1",
    [typeof original === "string" ? original : JSON.stringify(original)],
  );
  await query("DELETE FROM booking_calendar_settings_audit WHERE actor_id=?", [
    actors[0].id,
  ]);
  for (const actor of actors)
    await query("UPDATE users SET status='inactive' WHERE id=?", [actor.id]);
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});
test("Year link policy defaults to four normal daily slots and validates its full integer range", () => {
  assert.equal(optionsSchema.parse({}).maxSlotsForYearView, 4);
  for (const value of [0, 1, 4, 86400, 172800])
    assert.equal(
      optionsSchema.parse({ maxSlotsForYearView: value }).maxSlotsForYearView,
      value,
    );
  for (const value of [-1, 1.5, 172801, "4", null])
    assert.equal(
      optionsSchema.safeParse({ maxSlotsForYearView: value }).success,
      false,
    );
});
test("only administrators update audited Year navigation settings with revision checks", async () => {
  const first = (await request("/calendar/configuration")).data;
  const { revision, ...options } = first;
  for (const actor of actors.slice(1))
    assert.equal(
      (
        await request("/calendar/configuration", actor, "PUT", {
          revision,
          options: { ...options, maxSlotsForYearView: 0 },
        })
      ).status,
      403,
    );
  const saved = await request("/calendar/configuration", actors[0], "PUT", {
    revision,
    options: { ...options, maxSlotsForYearView: 0 },
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.data.maxSlotsForYearView, 0);
  assert.equal(
    (await request("/calendar/settings", actors[2])).data.maxSlotsForYearView,
    0,
  );
  const stale = await request("/calendar/configuration", actors[0], "PUT", {
    revision,
    options: { ...options, maxSlotsForYearView: 4 },
  });
  assert.equal(stale.status, 409);
  assert.equal(
    (await request("/calendar/configuration")).data.maxSlotsForYearView,
    0,
  );
  assert.equal(
    Number(
      (
        await query(
          "SELECT COUNT(*) n FROM booking_calendar_settings_audit WHERE actor_id=?",
          [actors[0].id],
        )
      )[0].n,
    ),
    1,
  );
});
