const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const express = require("express"),
  jwt = require("jsonwebtoken");
if (
  !/test|review/.test(process.env.DB_NAME || "") ||
  !["localhost", "127.0.0.1"].includes(process.env.DB_HOST || "localhost")
)
  throw Error("Use an isolated local review database");
const { pool, query } = require("../src/database/connection");
const admin = { id: randomUUID(), role: "admin" },
  user = { id: randomUUID(), role: "user" },
  group = randomUUID();
let server, url;
before(async () => {
  for (const actor of [admin, user])
    await query(
      "INSERT INTO users(id,email,name,password,role,status) VALUES (?,?,?,?,?,'active')",
      [
        actor.id,
        actor.id + "@example.invalid",
        "Group input review",
        "local-review-only",
        actor.role,
      ],
    );
  await query("INSERT INTO `groups`(id,name,color) VALUES (?,?,?)", [
    group,
    "Group input review " + group,
    "#2563eb",
  ]);
  const app = express();
  app.use(express.json());
  app.use("/groups", require("../src/routes/groups"));
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  url = "http://127.0.0.1:" + server.address().port;
});
after(async () => {
  await query("DELETE FROM user_groups WHERE group_id=?", [group]);
  await query("DELETE FROM `groups` WHERE id=?", [group]);
  for (const actor of [admin, user])
    await query("UPDATE users SET status='inactive' WHERE id=?", [actor.id]);
  await new Promise((r) => server.close(r));
  await pool.end();
});
test("group membership rejects malformed/missing references without SQL failures and preserves valid administrator-only operations", async () => {
  async function add(id, body, actor = admin) {
    return fetch(url + "/groups/" + id + "/members", {
      method: "POST",
      headers: {
        Authorization:
          "Bearer " + jwt.sign({ userId: actor.id }, process.env.JWT_SECRET),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  }
  for (const body of [{}, { user_id: user.id }, { userId: "not-a-user" }])
    assert.equal((await add(group, body)).status, 400);
  assert.equal((await add("invalid", { userId: user.id })).status, 400);
  assert.equal((await add(randomUUID(), { userId: user.id })).status, 404);
  assert.equal((await add(group, { userId: randomUUID() })).status, 404);
  assert.equal((await add(group, { userId: user.id }, user)).status, 403);
  assert.equal(
    (
      await query("SELECT COUNT(*) AS n FROM user_groups WHERE group_id=?", [
        group,
      ])
    )[0].n,
    0,
  );
  assert.equal((await add(group, { userId: user.id })).status, 200);
  assert.equal((await add(group, { userId: user.id })).status, 400);
  assert.equal(
    (
      await query("SELECT COUNT(*) AS n FROM user_groups WHERE group_id=?", [
        group,
      ])
    )[0].n,
    1,
  );
});
