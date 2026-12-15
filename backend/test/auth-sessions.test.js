const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const express = require("express");
const bcrypt = require("bcryptjs");
if (
  !/test|review/.test(process.env.DB_NAME || "") ||
  !["localhost", "127.0.0.1"].includes(process.env.DB_HOST || "localhost")
)
  throw Error("Use an isolated loopback review database");
const { query, pool } = require("../src/database/connection");
const jwt = require("jsonwebtoken");
const actor = { id: randomUUID(), email: randomUUID() + "@example.invalid" },
  password = "synthetic-local-review";
let server, base;
before(async () => {
  await query(
    "INSERT INTO users(id,email,name,password,role,status) VALUES (?,?,?,?,?,'active')",
    [
      actor.id,
      actor.email,
      "Concurrent login review",
      await bcrypt.hash(password, 4),
      "user",
    ],
  );
  const app = express();
  app.use(express.json());
  app.use("/api/auth", require("../src/routes/auth"));
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  base = "http://127.0.0.1:" + server.address().port + "/api/auth";
});
after(async () => {
  await query("DELETE FROM sessions WHERE user_id=?", [actor.id]);
  await query("UPDATE users SET status='inactive' WHERE id=?", [actor.id]);
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});
test("simultaneous same-second sign-ins create independent sessions for the same stable user", async (t) => {
  const fixed = Date.now();
  t.mock.method(Date, "now", () => fixed);
  const errorCodes = [];
  t.mock.method(console, "error", (...args) => {
    errorCodes.push(args[1]?.code || "unknown");
  });
  const login = async () => {
    const r = await fetch(base + "/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: actor.email, password }),
    });
    return { status: r.status, body: await r.json() };
  };
  const attempts = await Promise.all([login(), login()]);
  assert.deepEqual(
    attempts.map((a) => a.status),
    [200, 200],
    "Concurrent valid credentials must both succeed; only HTTP statuses are reported",
  );
  assert.equal(errorCodes.length, 0, "Login must not produce a database error");
  const tokens = attempts.map((a) => a.body.data.token);
  assert.ok(
    tokens[0] !== tokens[1],
    "Separate sign-ins need separate opaque tokens",
  );
  assert.ok(
    tokens.every(
      (token) => jwt.verify(token, process.env.JWT_SECRET).userId === actor.id,
    ),
    "Ownership must remain the same stable user",
  );
  for (const token of tokens)
    assert.equal(
      (
        await fetch(base + "/me", {
          headers: { Authorization: "Bearer " + token },
        })
      ).status,
      200,
      "Each independently minted token must pass the current-user middleware",
    );
  assert.equal(
    (
      await query("SELECT COUNT(*) n FROM sessions WHERE user_id=?", [actor.id])
    )[0].n,
    2,
  );
  const logout = await fetch(base + "/logout", {
    method: "POST",
    headers: { Authorization: "Bearer " + tokens[0] },
  });
  assert.equal(logout.status, 200);
  assert.equal(
    (
      await query("SELECT COUNT(*) n FROM sessions WHERE user_id=?", [actor.id])
    )[0].n,
    1,
  );
  const retained = await query(
    "SELECT user_id FROM sessions WHERE user_id=? AND token=?",
    [actor.id, tokens[1]],
  );
  assert.equal(retained.length, 1);
  assert.equal(
    (
      await fetch(base + "/me", {
        headers: { Authorization: "Bearer " + tokens[1] },
      })
    ).status,
    200,
    "Signing out one browser must preserve the other browser session",
  );
});
