const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
if (process.env.DB_NAME !== "company_intranet_quick_access_review" || String(process.env.DB_PORT) !== "3317" || !["localhost", "127.0.0.1"].includes(process.env.DB_HOST)) throw Error("Guarded local review database required");
const { query, pool } = require("../../backend/src/database/connection");
const fixture = JSON.parse(fs.readFileSync(path.resolve("tmp/quick-access-fixture.json")));
const base = "http://127.0.0.1:3221/api", key = "quick_access_resource_ids", checks = [];
async function request(endpoint, token, body, method = body === undefined ? "GET" : "PUT") {
  const response = await fetch(base + endpoint, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: response.status, body: await response.json() };
}
async function run() {
  const tokens = {};
  for (const [role, actor] of Object.entries(fixture.actors)) {
    const response = await request("/auth/login", null, { email: actor.email, password: fixture.password }, "POST");
    assert.equal(response.status, 200); tokens[role] = response.body.data.token;
  }
  checks.push("Four persisted roles authenticate through the full application");
  const selection = [fixture.links[4].id, fixture.links[2].id, fixture.links[0].id];
  assert.equal((await request("/settings/" + key, tokens.admin, { value: selection, type: "json" })).status, 200);
  assert.deepEqual((await request("/settings", tokens.user)).body.data[key], selection);
  checks.push("Administrator company order persists and reads back as JSON");
  for (const role of ["editor", "user", "second"]) {
    assert.equal((await request("/settings/" + key, tokens[role], { value: [], type: "json" })).status, 403);
    assert.equal((await request("/settings/bulk", tokens[role], { settings: { [key]: [] } }, "POST")).status, 403);
  }
  assert.equal((await request("/settings/" + key, null, { value: [] })).status, 401);
  assert.deepEqual((await request("/settings", tokens.admin)).body.data[key], selection);
  checks.push("Direct single/bulk company writes reject editor, staff and anonymous actors without changes");
  assert.equal((await request("/preferences/" + key, tokens.user, { value: [], user_id: fixture.actors.second.id })).status, 200);
  assert.deepEqual((await request("/preferences", tokens.user)).body.data[key], []);
  assert.equal((await request("/preferences", tokens.second)).body.data[key], undefined);
  assert.equal((await request("/preferences/" + key, null, { value: [] })).status, 401);
  checks.push("Explicit-empty personal preferences persist only for the authenticated stable owner");
  assert.equal((await request("/preferences/" + key, tokens.user, { value: null })).status, 200);
  assert.equal((await request("/preferences", tokens.user)).body.data[key], null);
  checks.push("Personal reset persists null inheritance, distinct from explicit empty");
  assert.ok((await request("/url-categories?filterByUser=true", tokens.user)).body.data.some(category => category.id === fixture.restrictedCategory));
  await query("DELETE FROM user_groups WHERE user_id=? AND group_id=?", [fixture.actors.user.id, fixture.group]);
  try {
    assert.ok(!(await request("/url-categories?filterByUser=true", tokens.user)).body.data.some(category => category.id === fixture.restrictedCategory));
    assert.equal((await request("/url-categories/" + fixture.restrictedCategory + "?filterByUser=true", tokens.user)).status, 404);
  } finally { await query("INSERT INTO user_groups(user_id,group_id) VALUES (?,?)", [fixture.actors.user.id, fixture.group]); }
  checks.push("Same-session membership removal immediately removes restricted resource metadata and direct access");
  await query("UPDATE users SET role='editor' WHERE id=?", [fixture.actors.admin.id]);
  try { assert.equal((await request("/settings/" + key, tokens.admin, { value: [] })).status, 403); }
  finally { await query("UPDATE users SET role='admin' WHERE id=?", [fixture.actors.admin.id]); }
  checks.push("Server checks current administrator role rather than a stale token role");
  await request("/settings/" + key, tokens.admin, { value: null, type: "json" });
  await request("/preferences/" + key, tokens.user, { value: null });
  fs.writeFileSync("tmp/quick-access-api-results.json", JSON.stringify({ checks, passed: checks.length, failed: 0, fullApplication: true, database: process.env.DB_NAME, reset: true }, null, 2));
  console.log(JSON.stringify({ passed: checks.length, failed: 0, checks }));
}
run().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => pool.end());
