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
const app = express();
app.use(express.json());
app.use("/api/booking", require("../src/booking/routes").router);
let server, base, admin, owner, approver, other, area, room, group;
const api = async (path, actor, method = "GET", data) => {
  const r = await fetch(base + path, {
    method,
    headers: {
      Authorization:
        "Bearer " + jwt.sign({ userId: actor.id }, process.env.JWT_SECRET),
      "Content-Type": "application/json",
    },
    ...(data ? { body: JSON.stringify(data) } : {}),
  });
  return { status: r.status, ...(await r.json()) };
};
before(async () => {
  const actors = [];
  for (const role of ["admin", "user", "editor", "user"]) {
    const id = randomUUID();
    await query(
      "INSERT INTO users (id,email,name,password,role,status) VALUES (?,?,?,?,?,?)",
      [
        id,
        id + "@example.invalid",
        "Approval review",
        "approval-test-only",
        role,
        "active",
      ],
    );
    actors.push({ id, role });
  }
  [admin, owner, approver, other] = actors;
  area = randomUUID();
  room = randomUUID();
  group = randomUUID();
  await query(
    "INSERT INTO booking_areas (id,name,site,policy) VALUES (?,?,?,?)",
    [area, "Approval review", "Local review", "{}"],
  );
  await query(
    "INSERT INTO booking_rooms (id,area_id,name,equipment,policy) VALUES (?,?,?,?,?)",
    [room, area, "Approval room", "[]", '{"approvals":true}'],
  );
  await query("INSERT INTO `groups` (id,name) VALUES (?,?)", [
    group,
    "Approvers " + group,
  ]);
  for (const permission of ["approve", "details"])
    await query(
      "INSERT INTO booking_grants (id,scope_type,scope_id,subject_type,subject_id,permission) VALUES (?,'room',?,'group',?,?)",
      [randomUUID(), room, group, permission],
    );
  await query("INSERT INTO user_groups (user_id,group_id) VALUES (?,?)", [
    approver.id,
    group,
  ]);
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = "http://127.0.0.1:" + server.address().port + "/api/booking";
});
after(async () => {
  await query("UPDATE users SET status='inactive' WHERE id IN (?,?,?,?)", [
    admin.id,
    owner.id,
    approver.id,
    other.id,
  ]);
  await new Promise((r) => server.close(r));
  await pool.end();
});
test("approval information requests and owner responses are private, revisioned and room-scoped", async () => {
  const made = await api("/reservations", owner, "POST", {
    room_id: room,
    title: "Private approval example",
    private: true,
    start: "2027-03-01T09:00",
    end: "2027-03-01T10:00",
  });
  assert.equal(made.status, 200);
  const id = made.data.ids[0];
  assert.equal(
    (
      await api("/reservations/" + id + "/more_info", other, "POST", {
        revision: 1,
        reason: "Unauthorised question",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await api("/reservations/" + id + "/more_info", approver, "POST", {
        revision: 1,
        reason: "Please explain equipment requirements.",
      })
    ).status,
    200,
  );
  const detail = await api("/reservations/" + id, owner);
  assert.equal(detail.data.status, "pending");
  assert.equal(detail.data.revision, 2);
  assert.equal(
    detail.data.approval_messages[0].body,
    "Please explain equipment requirements.",
  );
  const hidden = await api("/reservations/" + id, other);
  assert.equal(hidden.data.title, "Busy");
  assert.equal(hidden.data.approval_messages, undefined);
  assert.equal(
    (
      await api("/reservations/" + id + "/respond", other, "POST", {
        revision: 2,
        reason: "Not my booking",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await api("/reservations/" + id + "/respond", owner, "POST", {
        revision: 2,
        reason: "A screen and two microphones.",
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await api("/reservations/" + id + "/approve", approver, "POST", {
        revision: 2,
      })
    ).status,
    409,
  );
  await query("DELETE FROM user_groups WHERE user_id=? AND group_id=?", [
    approver.id,
    group,
  ]);
  assert.equal(
    (
      await api("/reservations/" + id + "/approve", approver, "POST", {
        revision: 3,
      })
    ).status,
    403,
  );
  assert.equal(
    (await api("/reservations/" + id, approver)).data.approval_messages,
    undefined,
  );
  assert.equal(
    (
      await api("/reservations/" + id + "/approve", admin, "POST", {
        revision: 3,
        reason: "Equipment confirmed.",
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await api("/reservations/" + id + "/respond", owner, "POST", {
        revision: 4,
        reason: "Too late",
      })
    ).status,
    409,
  );
  const audit = await api("/rooms/" + room + "/audit", admin);
  assert.ok(
    ["more_info", "respond", "approve"].every((action) =>
      audit.data.some((x) => x.action === action),
    ),
  );
});
test("reminder eligibility counts working days and the API rejects premature reminders", async () => {
  const r = {
    timezone: "Africa/Johannesburg",
    policy: { ...s.defaults, reminderIntervalMinutes: 2880 },
  };
  const row = {
    status: "pending",
    last_reminded_ms: Date.parse("2030-01-11T09:00:00+02:00"),
  };
  assert.equal(
    s.canRemind(row, r, Date.parse("2030-01-14T09:00:00+02:00")),
    false,
  );
  assert.equal(
    s.canRemind(row, r, Date.parse("2030-01-15T09:00:00+02:00")),
    true,
  );
  const made = await api("/reservations", owner, "POST", {
    room_id: room,
    title: "Reminder example",
    start: "2027-03-02T09:00",
    end: "2027-03-02T10:00",
  });
  const id = made.data.ids[0];
  assert.equal(
    (
      await api("/reservations/" + id + "/remind", owner, "POST", {
        revision: 1,
      })
    ).status,
    409,
  );
  await query("UPDATE booking_reservations SET last_reminded_ms=? WHERE id=?", [
    Date.now() - 7 * 86400000,
    id,
  ]);
  assert.equal(
    (
      await api("/reservations/" + id + "/remind", owner, "POST", {
        revision: 1,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await api("/reservations/" + id + "/remind", owner, "POST", {
        revision: 1,
      })
    ).status,
    409,
  );
});
test("approved-immutable policy protects owner cancellation, while a manager retains control", async () => {
  const made = await s.writeBooking(owner, {
    room_id: room,
    title: "Locked approval",
    start: "2027-03-03T09:00",
    end: "2027-03-03T10:00",
  });
  const id = made.ids[0];
  await s.actionBooking(admin, id, "approve", { revision: 1 });
  await query("UPDATE booking_rooms SET policy=? WHERE id=?", [
    '{"approvals":true,"approvedImmutable":true}',
    room,
  ]);
  await assert.rejects(
    s.actionBooking(owner, id, "cancel", { revision: 2 }),
    (e) => e.status === 403,
  );
  await s.actionBooking(admin, id, "cancel", { revision: 2 });
});
