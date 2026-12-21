const fs = require("node:fs");
const path = require("node:path");
const { randomUUID, randomBytes } = require("node:crypto");
const backendRequire = require("node:module").createRequire(path.resolve("backend/package.json"));
const bcrypt = backendRequire("bcryptjs");
if (process.env.DB_NAME !== "company_intranet_quick_access_review" || !["127.0.0.1", "localhost"].includes(process.env.DB_HOST) || String(process.env.DB_PORT) !== "3317") throw Error("Dedicated local Quick Access database required");
const { query, pool } = require("../../backend/src/database/connection");
const fixturePath = path.resolve("tmp/quick-access-fixture.json");
async function run() {
  if (process.argv[2] === "cleanup") {
    const fixture = JSON.parse(fs.readFileSync(fixturePath));
    for (const actor of Object.values(fixture.actors)) await query("UPDATE users SET status='inactive' WHERE id=?", [actor.id]);
    await query("DELETE FROM user_groups WHERE group_id=?", [fixture.group]);
    const actors = Object.values(fixture.actors);
    const statuses = await query("SELECT status FROM users WHERE id IN (" + actors.map(() => "?").join(",") + ")", actors.map(actor => actor.id));
    const memberships = await query("SELECT COUNT(*) AS total FROM user_groups WHERE group_id=?", [fixture.group]);
    if (statuses.length !== actors.length || statuses.some(row => row.status !== "inactive") || Number(memberships[0].total) !== 0) throw Error("Cleanup readback did not match");
    console.log(JSON.stringify({ cleanup: true, actorsInactive: actors.length, membershipsRemoved: true, readback: true }));
    return;
  }
  if (fs.existsSync(fixturePath)) throw Error("Existing fixture preserved; choose cleanup or a fresh dedicated database");
  const fixture = { password: randomBytes(20).toString("hex"), actors: {}, group: randomUUID(), publicCategory: randomUUID(), restrictedCategory: randomUUID(), links: [] };
  await query("INSERT INTO `groups`(id,name) VALUES (?,?)", [fixture.group, "Quick Access Review Group"]);
  for (const role of ["admin", "editor", "user", "second"]) {
    const actor = { id: randomUUID(), email: `quick-${role}-${randomUUID()}@example.invalid` };
    fixture.actors[role] = actor;
    await query("INSERT INTO users(id,email,password,name,role,status) VALUES (?,?,?,?,?,'active')", [actor.id, actor.email, await bcrypt.hash(fixture.password, 4), role === "user" ? "Jamie Review" : `Quick Access ${role}`, role === "second" ? "user" : role]);
    if (["admin", "user"].includes(role)) await query("INSERT INTO user_groups(user_id,group_id) VALUES (?,?)", [actor.id, fixture.group]);
  }
  for (const [id, name, sort] of [[fixture.publicCategory, "Employee Resources", 0], [fixture.restrictedCategory, "Restricted Resources", 1]]) await query("INSERT INTO url_categories(id,name,icon,sort_order) VALUES (?,?,?,?)", [id, name, "BookOpen", sort]);
  await query("INSERT INTO url_category_groups(url_category_id,group_id) VALUES (?,?)", [fixture.restrictedCategory, fixture.group]);
  for (const [index, title] of ["Staff Directory", "Policies", "IT Helpdesk", "Holiday Calendar", "Restricted Benefits", "Restricted Reports"].entries()) {
    const link = { id: randomUUID(), title, restricted: index >= 4 };
    fixture.links.push(link);
    await query("INSERT INTO url_links(id,category_id,title,url,description,sort_order,icon) VALUES (?,?,?,?,?,?,?)", [link.id, link.restricted ? fixture.restrictedCategory : fixture.publicCategory, title, `https://resource-${index}.example.invalid`, `Open ${title}`, index, ["Users", "FileText", "HelpCircle", "Calendar", "Shield", "Folder"][index]]);
  }
  const settings = { site_name: "Company Portal", welcome_message: "Welcome to your workspace", show_welcome: true, quick_access_resource_ids: null };
  for (const [key, value] of Object.entries(settings)) await query("INSERT INTO settings(id,setting_key,setting_value,setting_type) VALUES (?,?,?,?)", [randomUUID(), key, JSON.stringify(value), typeof value === "boolean" ? "boolean" : "json"]);
  fs.writeFileSync(fixturePath, JSON.stringify(fixture, null, 2));
  console.log(JSON.stringify({ fixtureCreated: true, actors: 4, resources: fixture.links.length, database: process.env.DB_NAME }));
}
run().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => pool.end());
