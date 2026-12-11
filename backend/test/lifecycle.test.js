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
      "INSERT INTO users (id,email,name,password,role,status) VALUES (?,?,?,?,?,?)",
      [
        id,
        id + "@example.invalid",
        "Lifecycle review",
        "local-review-only",
        role,
        "active",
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
async function request(path, actor = admin, method = "GET", body, cookie) {
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(actor
        ? {
            Authorization:
              "Bearer " +
              jwt.sign({ userId: actor.id }, process.env.JWT_SECRET),
          }
        : {}),
      ...(cookie ? { cookie } : {}),
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return {
    status: response.status,
    body: await response.json(),
    headers: response.headers,
  };
}
async function makeArea(extra = {}) {
  const data = {
    name: "Lifecycle " + randomUUID(),
    site: "Local review",
    timezone: "Africa/Johannesburg",
    policy: { open: "00:00", close: "24:00", maxAdvanceDays: null },
    ...extra,
  };
  const r = await request("/areas", admin, "POST", data);
  assert.equal(r.status, 200);
  return { ...data, id: r.body.data.id };
}
async function makeRoom(area, extra = {}) {
  const data = {
    name: "Room " + randomUUID(),
    area_id: area.id,
    policy: {},
    ...extra,
  };
  const r = await request("/rooms", admin, "POST", data);
  assert.equal(r.status, 200);
  return { ...data, id: r.body.data.id };
}
const booking = (room, extra = {}) =>
  s.writeBooking(admin, {
    room_id: room.id,
    title: "Distant reservation",
    start: "2035-01-02T09:00",
    end: "2035-01-02T10:00",
    ...extra,
  });
test("future review includes every active reservation beyond one year, in area time, and denies other employees", async () => {
  const area = await makeArea(),
    room = await makeRoom(area);
  const made = await booking(room, {
    private: true,
    recurrence: { frequency: "daily", count: 2 },
  });
  const future = await request("/rooms/" + room.id + "/future");
  assert.equal(future.status, 200);
  assert.deepEqual(
    future.body.data.map((r) => r.id),
    made.ids,
  );
  assert.ok(
    future.body.data.every(
      (r) =>
        r.timezone === "Africa/Johannesburg" &&
        r.title === "Distant reservation",
    ),
  );
  assert.equal(
    (await request("/rooms/" + room.id + "/future", user)).status,
    403,
  );
  const areas = await request("/areas/" + area.id + "/future");
  assert.equal(areas.status, 200);
  assert.deepEqual(
    areas.body.data.map((r) => r.id),
    made.ids,
  );
  assert.equal(
    (await request("/areas/" + area.id + "/future", manager)).status,
    403,
  );
});
test("room moves require administrator authority and complete future review, preserve UTC/series IDs, and apply destination grants", async () => {
  const from = await makeArea(),
    to = await makeArea({ timezone: "Pacific/Auckland", restricted: true }),
    room = await makeRoom(from);
  const made = await s.writeBooking(user, {
    room_id: room.id,
    title: "Series to move",
    start: "2027-08-02T09:00",
    end: "2027-08-02T10:00",
    recurrence: { frequency: "weekly", count: 3 },
  });
  const device = (
    await request("/rooms/" + room.id + "/devices", admin, "POST", {
      name: "Move review tablet",
    })
  ).body.data;
  const pairing = await request("/display/" + room.id + "/pair", null, "POST", {
    code: device.code,
  });
  assert.equal(pairing.status, 200);
  const cookie = pairing.headers.get("set-cookie").split(";")[0];
  await query(
    "INSERT INTO booking_grants (id,scope_type,scope_id,subject_type,subject_id,permission) VALUES (?,'room',?,'user',?,'manage')",
    [randomUUID(), room.id, manager.id],
  );
  assert.equal(
    (
      await request("/rooms/" + room.id, manager, "PUT", {
        ...room,
        id: undefined,
        area_id: to.id,
      })
    ).status,
    403,
  );
  const blocked = await request("/rooms/" + room.id, admin, "PUT", {
    name: room.name,
    area_id: to.id,
  });
  assert.equal(blocked.status, 409);
  assert.equal(blocked.body.future.length, 3);
  const before = await query(
    "SELECT id,series_id,start_utc_ms,end_utc_ms FROM booking_reservations WHERE room_id=? ORDER BY start_utc_ms",
    [room.id],
  );
  assert.equal(
    (
      await request("/rooms/" + room.id, admin, "PUT", {
        name: room.name,
        area_id: to.id,
        ack_future: made.ids,
      })
    ).status,
    200,
  );
  assert.deepEqual(
    await query(
      "SELECT id,series_id,start_utc_ms,end_utc_ms FROM booking_reservations WHERE room_id=? ORDER BY start_utc_ms",
      [room.id],
    ),
    before,
  );
  const visible = await request("/rooms", user);
  assert.equal(
    visible.body.data.some((r) => r.id === room.id),
    false,
  );
  assert.equal(
    (await request("/reservations/" + made.ids[0], user)).status,
    403,
  );
  const status = await request(
    "/display/" + room.id + "/status",
    null,
    "GET",
    undefined,
    cookie,
  );
  assert.equal(status.status, 200);
  assert.equal(status.body.data.timezone, "Pacific/Auckland");
  assert.equal(device.display_path, "/boardroom-display/" + room.id);
  assert.equal(JSON.stringify(status.body).includes("Series to move"), false);
  const audit = await request("/rooms/" + room.id + "/audit");
  assert.ok(
    audit.body.data.some(
      (row) =>
        row.action === "room-moved" &&
        s.json(row.details).from_area === from.id &&
        s.json(row.details).to_area === to.id,
    ),
  );
});
test("area changes require all future rooms to be reviewed and reject a stale list after a new reservation", async () => {
  const area = await makeArea(),
    room = await makeRoom(area),
    made = await booking(room);
  const initial = await request("/areas/" + area.id + "/future");
  assert.equal(initial.body.data.length, 1);
  const second = await booking(room, {
    start: "2035-01-03T09:00",
    end: "2035-01-03T10:00",
  });
  const data = {
    name: area.name,
    site: area.site,
    timezone: "Europe/London",
    policy: area.policy,
    ack_future: made.ids,
  };
  assert.equal(
    (await request("/areas/" + area.id, admin, "PUT", data)).status,
    409,
  );
  assert.equal(
    (
      await request("/areas/" + area.id, admin, "PUT", {
        ...data,
        ack_future: [...made.ids, ...second.ids],
      })
    ).status,
    200,
  );
  const future = await request("/areas/" + area.id + "/future");
  assert.ok(future.body.data.every((r) => r.timezone === "Europe/London"));
  assert.equal(future.body.data[0].start, "2035-01-02T07:00:00.000Z");
});
test("room names must be unique within their destination area, including concurrent creates and moves", async () => {
  const area = await makeArea(),
    other = await makeArea(),
    name = "Unique destination";
  const requests = await Promise.all([
    request("/rooms", admin, "POST", { name, area_id: area.id }),
    request("/rooms", admin, "POST", {
      name: name.toLowerCase(),
      area_id: area.id,
    }),
  ]);
  assert.deepEqual(requests.map((r) => r.status).sort(), [200, 409]);
  const moved = await makeRoom(other, { name });
  assert.equal(
    (
      await request("/rooms/" + moved.id, admin, "PUT", {
        name,
        area_id: area.id,
      })
    ).status,
    409,
  );
});
test("deletion retains any booking history and requires an explicit confirmation for an eligible empty room", async () => {
  const area = await makeArea(),
    room = await makeRoom(area),
    made = await booking(room);
  await s.actionBooking(admin, made.ids[0], "cancel", { revision: 1 });
  assert.equal(
    (
      await request("/rooms/" + room.id, admin, "DELETE", {
        confirm_name: room.name,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await request("/areas/" + area.id, admin, "DELETE", {
        confirm_name: area.name,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await query("SELECT status FROM booking_reservations WHERE id=?", [
        made.ids[0],
      ])
    )[0].status,
    "cancelled",
  );
  const empty = await makeRoom(area);
  await query(
    "INSERT INTO booking_grants (id,scope_type,scope_id,subject_type,subject_id,permission) VALUES (?,'room',?,'user',?,'manage')",
    [randomUUID(), empty.id, manager.id],
  );
  await query(
    "INSERT INTO booking_devices (id,room_id,name,credential_hash) VALUES (?,?,?,?)",
    [randomUUID(), empty.id, "Review tablet", "a".repeat(64)],
  );
  await query(
    "INSERT INTO booking_calendar_tokens (id,owner_id,credential_hash,room_id) VALUES (?,?,?,?)",
    [randomUUID(), user.id, "b".repeat(64), empty.id],
  );
  assert.equal(
    (await request("/rooms/" + empty.id, manager, "DELETE")).status,
    400,
  );
  assert.equal(
    (
      await request("/rooms/" + empty.id, user, "DELETE", {
        confirm_name: empty.name,
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await request("/rooms/" + empty.id, manager, "DELETE", {
        confirm_name: empty.name,
      })
    ).status,
    200,
  );
  for (const table of ["booking_devices", "booking_calendar_tokens"])
    assert.equal(
      (await query("SELECT id FROM " + table + " WHERE room_id=?", [empty.id]))
        .length,
      0,
    );
  assert.ok(
    (await request("/rooms/" + empty.id + "/audit")).body.data.some(
      (row) => row.action === "room-deleted",
    ),
  );
  const emptyArea = await makeArea();
  assert.equal(
    (
      await request("/areas/" + emptyArea.id, manager, "DELETE", {
        confirm_name: emptyArea.name,
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await request("/areas/" + emptyArea.id, admin, "DELETE", {
        confirm_name: emptyArea.name,
      })
    ).status,
    200,
  );
});
test("simultaneous empty-room deletion and booking creation leave no orphan or lost reservation", async () => {
  const area = await makeArea(),
    room = await makeRoom(area);
  const results = await Promise.all([
    request("/rooms/" + room.id, admin, "DELETE", { confirm_name: room.name }),
    request("/reservations", user, "POST", {
      room_id: room.id,
      title: "Racing creation",
      start: "2027-08-20T09:00",
      end: "2027-08-20T10:00",
    }),
  ]);
  const [deleted, created] = results;
  assert.ok(
    (deleted.status === 200 && created.status === 404) ||
      (deleted.status === 409 && created.status === 200),
    JSON.stringify(results),
  );
  const rooms = await query("SELECT id FROM booking_rooms WHERE id=?", [
    room.id,
  ]);
  const reservations = await query(
    "SELECT id FROM booking_reservations WHERE room_id=?",
    [room.id],
  );
  assert.equal(reservations.length, created.status === 200 ? 1 : 0);
  assert.equal(rooms.length, created.status === 200 ? 1 : 0);
});
test("simultaneous area deletion and room creation resolve without a foreign-key server error", async () => {
  const area = await makeArea();
  const [deleted, created] = await Promise.all([
    request("/areas/" + area.id, admin, "DELETE", { confirm_name: area.name }),
    request("/rooms", admin, "POST", { name: "Racing room", area_id: area.id }),
  ]);
  assert.ok(
    (deleted.status === 200 && created.status === 404) ||
      (deleted.status === 409 && created.status === 200),
    JSON.stringify({ deleted, created }),
  );
});

test("a simultaneous room move and booking either rechecks destination access or demands a new future review", async () => {
  const from = await makeArea(),
    to = await makeArea({ restricted: true }),
    room = await makeRoom(from);
  const [moved, created] = await Promise.all([
    request("/rooms/" + room.id, admin, "PUT", {
      name: room.name,
      area_id: to.id,
      ack_future: [],
    }),
    request("/reservations", user, "POST", {
      room_id: room.id,
      title: "Booking during move",
      start: "2027-08-28T09:00",
      end: "2027-08-28T10:00",
    }),
  ]);
  assert.ok(
    (moved.status === 200 && created.status === 403) ||
      (moved.status === 409 && created.status === 200),
    JSON.stringify({ moved, created }),
  );
  const current = (
    await query("SELECT area_id FROM booking_rooms WHERE id=?", [room.id])
  )[0];
  const reservations = await query(
    "SELECT id,start_utc_ms,end_utc_ms FROM booking_reservations WHERE room_id=?",
    [room.id],
  );
  assert.equal(current.area_id, moved.status === 200 ? to.id : from.id);
  assert.equal(reservations.length, created.status === 200 ? 1 : 0);
  if (created.status === 200)
    assert.ok(moved.body.future.some((row) => row.id === reservations[0].id));
});

test("approval and metadata contention follows global-area-room lock order", async () => {
  const area = await makeArea(),
    room = await makeRoom(area, { policy: { approvals: true } });
  const made = await s.writeBooking(user, {
    room_id: room.id,
    title: "Pending lock review",
    start: "2027-08-25T09:00",
    end: "2027-08-25T10:00",
  });
  const metadata = await pool.getConnection(),
    approval = await pool.getConnection();
  let action;
  try {
    await metadata.beginTransaction();
    await metadata.query(
      "SELECT id FROM booking_global_policy WHERE id=1 FOR UPDATE",
    );
    await metadata.query("SELECT id FROM booking_areas WHERE id=? FOR UPDATE", [
      area.id,
    ]);
    await approval.beginTransaction();
    action = s
      .actionBooking(admin, made.ids[0], "approve", { revision: 1 }, approval)
      .then(
        (value) => ({ value }),
        (error) => ({ error }),
      );
    let waiting = false;
    for (let index = 0; index < 100; index++) {
      const state = await query(
        "SELECT INFO query_text FROM information_schema.PROCESSLIST WHERE ID=?",
        [approval.threadId],
      );
      if (
        state.some((row) => /booking_global_policy/.test(row.query_text || ""))
      ) {
        waiting = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert.equal(
      waiting,
      true,
      "approval must be queued behind metadata's lock",
    );
    await metadata.query("SELECT id FROM booking_rooms WHERE id=? FOR UPDATE", [
      room.id,
    ]);
    await metadata.commit();
    const result = await action;
    assert.equal(result.error, undefined);
    await approval.commit();
    assert.equal(
      (
        await query("SELECT status FROM booking_reservations WHERE id=?", [
          made.ids[0],
        ])
      )[0].status,
      "approved",
    );
  } finally {
    await metadata.rollback();
    if (action) await action;
    await approval.rollback();
    metadata.release();
    approval.release();
  }
});
