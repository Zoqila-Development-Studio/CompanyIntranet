const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("crypto");
const express = require("express"),
  jwt = require("jsonwebtoken");
if (
  !/test|review/.test(process.env.DB_NAME || "") ||
  !["localhost", "127.0.0.1"].includes(process.env.DB_HOST || "localhost")
)
  throw Error("Use an isolated local review database");
const { query, pool } = require("../src/database/connection");
const s = require("../src/booking/service");
let admin, user, manager, server, base;
const app = express();
app.use(express.json());
app.use("/api/booking", require("../src/booking/routes").router);
before(async () => {
  const actors = [];
  for (const role of ["admin", "user", "editor"]) {
    const id = randomUUID();
    await query(
      "INSERT INTO users (id,email,name,password,role,status) VALUES (?,?,?,?,?,'active')",
      [
        id,
        id + "@example.invalid",
        "Inactive review",
        "local-review-only",
        role,
      ],
    );
    actors.push({ id, role });
  }
  [admin, user, manager] = actors;
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = "http://127.0.0.1:" + server.address().port + "/api/booking";
});
after(async () => {
  await query("UPDATE users SET status='inactive' WHERE id IN (?,?,?)", [
    admin.id,
    user.id,
    manager.id,
  ]);
  await new Promise((r) => server.close(r));
  await pool.end();
});
async function request(path, actor = user, method = "GET", body) {
  const response = await fetch(base + path, {
    method,
    headers: {
      Authorization:
        "Bearer " + jwt.sign({ userId: actor.id }, process.env.JWT_SECRET),
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  return {
    status: response.status,
    body: response.headers.get("content-type")?.includes("application/json")
      ? JSON.parse(text)
      : text,
  };
}
async function fixture() {
  const area = randomUUID(),
    room = randomUUID(),
    other = randomUUID();
  await query(
    "INSERT INTO booking_areas (id,name,site,timezone,policy) VALUES (?,?,?,'Africa/Johannesburg',?)",
    [
      area,
      "Inactive " + area,
      "Local review",
      JSON.stringify({ open: "00:00", close: "24:00", maxAdvanceDays: null }),
    ],
  );
  for (const id of [room, other])
    await query(
      "INSERT INTO booking_rooms (id,area_id,name,equipment,policy) VALUES (?,?,?,'[]','{}')",
      [id, area, "Room " + id],
    );
  const booking = await s.writeBooking(user, {
    room_id: room,
    title: "Retained owner booking",
    start: "2030-01-14T09:00",
    end: "2030-01-14T10:00",
  });
  return { area, room, other, booking };
}
const range = "&start_date=2030-01-14&end_date=2030-01-15";
test("default employee resource lists hide inactive rooms and areas; explicit history and current managers retain authorised resources", async () => {
  const f = await fixture();
  await query("UPDATE booking_rooms SET active=0 WHERE id=?", [f.room]);
  assert.ok(!(await request("/rooms")).body.data.some((r) => r.id === f.room));
  assert.ok(
    (await request("/rooms?include_inactive=true")).body.data.some(
      (r) => r.id === f.room,
    ),
  );
  assert.ok(
    (await request("/rooms", admin)).body.data.some((r) => r.id === f.room),
  );
  assert.ok(
    !(await request("/rooms", manager)).body.data.some((r) => r.id === f.room),
  );
  await query(
    "INSERT INTO booking_grants (id,scope_type,scope_id,subject_type,subject_id,permission) VALUES (?,'room',?,'user',?,'manage')",
    [randomUUID(), f.room, manager.id],
  );
  assert.ok(
    (await request("/rooms", manager)).body.data.some((r) => r.id === f.room),
  );
  await query("UPDATE booking_areas SET active=0 WHERE id=?", [f.area]);
  assert.ok(
    !(await request("/rooms")).body.data.some((r) => r.area_id === f.area),
  );
  assert.ok(!(await request("/areas")).body.data.some((a) => a.id === f.area));
  assert.ok(
    (await request("/areas?include_inactive=true")).body.data.some(
      (a) => a.id === f.area,
    ),
  );
  assert.equal((await request("/rooms?include_inactive=maybe")).status, 400);
  assert.equal((await request("/areas?include_inactive[]=true")).status, 400);
});
test("inactive schedules disappear from default calendars for every role while My Bookings, reports and details retain history", async () => {
  const f = await fixture();
  await query("UPDATE booking_areas SET active=0 WHERE id=?", [f.area]);
  for (const actor of [user, admin]) {
    const path = "/reservations?room=" + f.room + range;
    assert.deepEqual((await request(path, actor)).body.data, []);
    assert.equal(
      (await request(path + "&include_history=true", actor)).body.data.length,
      1,
    );
    assert.equal(
      (await request("/reservations/" + f.booking.ids[0], actor)).status,
      200,
    );
  }
  assert.equal(
    (
      await request(
        "/reservations?mine=true&include_history=true&room=" + f.room + range,
      )
    ).body.data.length,
    1,
  );
  const report = await request("/reports?format=csv&room=" + f.room + range);
  assert.equal(report.status, 200);
  assert.ok(report.body.includes("Retained owner booking"));
  const row = (await request("/reservations/" + f.booking.ids[0])).body.data;
  assert.equal(
    (
      await request("/reservations/" + row.id + "/cancel", user, "POST", {
        revision: row.revision,
      })
    ).status,
    200,
  );
  assert.equal(
    (await request("/reservations/" + row.id)).body.data.status,
    "cancelled",
  );
});
test("including inactive history cannot bypass current group restrictions or reveal private titles in reports", async () => {
  const f = await fixture();
  const secret = await s.writeBooking(admin, {
    room_id: f.room,
    title: "Invisible private content",
    private: true,
    start: "2030-01-14T11:00",
    end: "2030-01-14T12:00",
  });
  await query("UPDATE booking_rooms SET active=0,restricted=1 WHERE id=?", [
    f.room,
  ]);
  const group = randomUUID();
  await query("INSERT INTO `groups` (id,name) VALUES (?,?)", [
    group,
    "Inactive access " + group,
  ]);
  await query("INSERT INTO user_groups (user_id,group_id) VALUES (?,?)", [
    user.id,
    group,
  ]);
  await query(
    "INSERT INTO booking_grants (id,scope_type,scope_id,subject_type,subject_id,permission) VALUES (?,'room',?,'group',?,'availability')",
    [randomUUID(), f.room, group],
  );
  const path = "/reservations?include_history=true&room=" + f.room + range;
  let rows = (await request(path)).body.data;
  assert.equal(rows.length, 2);
  assert.ok(rows.some((r) => r.title === "Busy"));
  assert.ok(!JSON.stringify(rows).includes("Invisible private"));
  let report = await request("/reports?format=csv&room=" + f.room + range);
  assert.ok(!report.body.includes("Invisible private"));
  await query("DELETE FROM user_groups WHERE user_id=? AND group_id=?", [
    user.id,
    group,
  ]);
  assert.ok(
    !(await request("/rooms?include_inactive=true")).body.data.some(
      (r) => r.id === f.room,
    ),
  );
  assert.deepEqual((await request(path)).body.data, []);
  assert.equal((await request("/reservations/" + secret.ids[0])).status, 403);
  report = await request("/reports?format=csv&room=" + f.room + range);
  assert.ok(!report.body.includes("Retained owner booking"));
});
test("inactivity rejects single, recurring, preview and multiroom creation even for administrators without removing history", async () => {
  const f = await fixture();
  await query("UPDATE booking_rooms SET active=0 WHERE id=?", [f.room]);
  const input = {
    room_id: f.room,
    title: "Forbidden inactive write",
    start: "2030-01-15T09:00",
    end: "2030-01-15T10:00",
  };
  for (const actor of [user, admin])
    for (const [path, data] of [
      ["/reservations", input],
      ["/preview", input],
      [
        "/reservations",
        { ...input, recurrence: { frequency: "daily", count: 3 } },
      ],
      [
        "/batch",
        {
          bookings: [f.other, f.room].map((room_id) => ({ ...input, room_id })),
        },
      ],
    ]) {
      const r = await request(path, actor, "POST", data);
      assert.equal(r.status, 409, JSON.stringify(r.body));
    }
  const count = await query(
    "SELECT COUNT(*) n FROM booking_reservations WHERE room_id IN (?,?)",
    [f.room, f.other],
  );
  assert.equal(Number(count[0].n), 1);
});
