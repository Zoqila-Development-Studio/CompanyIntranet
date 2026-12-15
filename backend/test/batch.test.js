const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("crypto");
if (
  !/test|review/.test(process.env.DB_NAME || "") ||
  !["localhost", "127.0.0.1"].includes(process.env.DB_HOST || "localhost")
)
  throw Error("Use an isolated local review database");
const { query, pool } = require("../src/database/connection");
const s = require("../src/booking/service"),
  { writeBatch, actionBatch } = require("../src/booking/batch");
let admin, user, area, rooms;
const booking = (room, day, extra = {}) => ({
  room_id: room,
  title: "Batch test",
  start: `2027-04-${String(day).padStart(2, "0")}T09:00`,
  end: `2027-04-${String(day).padStart(2, "0")}T10:00`,
  ...extra,
});
before(async () => {
  const actors = [];
  for (const role of ["admin", "user"]) {
    const id = randomUUID();
    await query(
      "INSERT INTO users (id,email,name,password,role,status) VALUES (?,?,?,?,?,?)",
      [
        id,
        id + "@example.invalid",
        "Batch review",
        "batch-test-only",
        role,
        "active",
      ],
    );
    actors.push({ id, role });
  }
  [admin, user] = actors;
  area = randomUUID();
  await query(
    "INSERT INTO booking_areas (id,name,site,policy) VALUES (?,?,?,?)",
    [area, "Batch area", "Local review", "{}"],
  );
  rooms = [randomUUID(), randomUUID()];
  for (const room of rooms)
    await query(
      "INSERT INTO booking_rooms (id,area_id,name,equipment,policy) VALUES (?,?,?,?,?)",
      [room, area, "Batch room " + room, "[]", "{}"],
    );
});
after(async () => {
  await query("UPDATE users SET status='inactive' WHERE id IN (?,?)", [
    admin.id,
    user.id,
  ]);
  await pool.end();
});
test("multiroom preview rolls back all reservations, audit records and mail", async () => {
  const count = async (table) =>
    Number(
      (
        await query(
          "SELECT COUNT(*) n FROM " +
            table +
            (table === "booking_mail_outbox"
              ? " WHERE recipient_id=?"
              : " WHERE room_id IN (?,?)"),
          table === "booking_mail_outbox" ? [user.id] : rooms,
        )
      )[0].n,
    );
  const before = await Promise.all(
    ["booking_reservations", "booking_audit", "booking_mail_outbox"].map(count),
  );
  const preview = await writeBatch(
    user,
    { bookings: rooms.map((room) => booking(room, 1)) },
    true,
  );
  assert.equal(preview.occurrences.length, 2);
  assert.deepEqual(
    await Promise.all(
      ["booking_reservations", "booking_audit", "booking_mail_outbox"].map(
        count,
      ),
    ),
    before,
  );
  const saved = await writeBatch(user, {
    bookings: rooms.map((room) => booking(room, 1)),
  });
  assert.equal(saved.ids.length, 2);
});
test("a conflict in one room rejects every room/date and reports the conflicting date", async () => {
  await s.writeBooking(user, booking(rooms[1], 3));
  await assert.rejects(
    writeBatch(user, {
      bookings: rooms.map((room) =>
        booking(room, 2, { recurrence: { frequency: "daily", count: 2 } }),
      ),
    }),
    (e) => e.status === 409 && e.conflicts[0].date === "2027-04-03",
  );
  assert.equal(
    Number(
      (
        await query(
          "SELECT COUNT(*) n FROM booking_reservations WHERE room_id=? AND start_utc_ms>=? AND start_utc_ms<?",
          [
            rooms[0],
            Date.parse("2027-04-02T00:00:00Z"),
            Date.parse("2027-04-04T00:00:00Z"),
          ],
        )
      )[0].n,
    ),
    0,
  );
});
test("opposite-order simultaneous batches serialize without double booking", async () => {
  const a = rooms.map((room) => booking(room, 5)),
    b = [...a].reverse();
  const attempts = await Promise.allSettled([
    writeBatch(user, { bookings: a }),
    writeBatch(user, { bookings: b }),
  ]);
  assert.equal(attempts.filter((x) => x.status === "fulfilled").length, 1);
});
test("room restrictions and room multiroom policy apply to every batch member", async () => {
  await query("UPDATE booking_rooms SET restricted=TRUE WHERE id=?", [
    rooms[1],
  ]);
  await assert.rejects(
    writeBatch(user, { bookings: rooms.map((room) => booking(room, 6)) }),
    (e) => e.status === 403,
  );
  await query("UPDATE booking_rooms SET restricted=FALSE,policy=? WHERE id=?", [
    '{"allowMultiRoom":false}',
    rooms[1],
  ]);
  await assert.rejects(
    writeBatch(user, { bookings: rooms.map((room) => booking(room, 6)) }),
    (e) => e.status === 403,
  );
  await query("UPDATE booking_rooms SET policy='{}' WHERE id=?", [rooms[1]]);
});
test("multiday reservations require explicit policy and validate every crossed date", async () => {
  const input = booking(rooms[0], 7, { end: "2027-04-08T10:00" });
  await assert.rejects(s.writeBooking(user, input), (e) => e.status === 400);
  await query("UPDATE booking_rooms SET policy=? WHERE id=?", [
    '{"allowMultiDay":true,"maxDurationMinutes":2880,"weekdays":[1,2,3,4,5]}',
    rooms[0],
  ]);
  const made = await s.writeBooking(user, input);
  assert.equal(made.ids.length, 1);
  await assert.rejects(
    s.writeBooking(user, booking(rooms[0], 9, { end: "2027-04-10T10:00" })),
    (e) => e.status === 400 && e.message.includes("closed date"),
  );
  await assert.rejects(
    s.writeBooking(
      user,
      booking(rooms[0], 12, {
        start: "2027-04-12T20:00",
        end: "2027-04-13T10:00",
      }),
    ),
    (e) => e.status === 400,
  );
});
test("slot boundaries are relative to opening time and DST gaps reject a recurring series", async () => {
  await query("UPDATE booking_rooms SET policy=? WHERE id=?", [
    '{"open":"07:15","close":"19:15","forceSlots":true,"slotMinutes":30}',
    rooms[1],
  ]);
  await s.writeBooking(
    user,
    booking(rooms[1], 14, {
      start: "2027-04-14T07:15",
      end: "2027-04-14T08:15",
    }),
  );
  await assert.rejects(
    s.writeBooking(
      user,
      booking(rooms[1], 14, {
        start: "2027-04-14T08:30",
        end: "2027-04-14T09:30",
      }),
    ),
    (e) => e.status === 400,
  );
  assert.throws(
    () =>
      s.expand(
        {
          start: "2027-03-21T01:30",
          end: "2027-03-21T02:00",
          recurrence: {
            frequency: "weekly",
            interval: 1,
            count: 2,
            exceptions: [],
          },
        },
        "Europe/London",
      ),
    (e) => e.status === 400 && e.message.includes("does not exist"),
  );
});
test("calendar date filters resolve each area midnight rather than the first room timezone", async () => {
  const a = randomUUID(),
    r = randomUUID();
  await query(
    "INSERT INTO booking_areas (id,name,site,timezone,policy) VALUES (?,?,?,?,?)",
    [
      a,
      "Date boundary review",
      "Local review",
      "Pacific/Kiritimati",
      '{"open":"00:00","close":"23:59"}',
    ],
  );
  await query(
    "INSERT INTO booking_rooms (id,area_id,name,equipment,policy) VALUES (?,?,?,?,?)",
    [r, a, "UTC+14 review room", "[]", "{}"],
  );
  await s.writeBooking(admin, {
    room_id: r,
    title: "Local January 14",
    start: "2030-01-14T00:30",
    end: "2030-01-14T01:30",
  });
  await s.transaction(async (conn) => {
    const local = await s.listBookings(conn, admin, {
      room: r,
      start_date: "2030-01-14",
      end_date: "2030-01-15",
    });
    assert.equal(local.length, 1);
    assert.equal(local[0].start, "2030-01-13T10:30:00.000Z");
    const utc = await s.listBookings(conn, admin, {
      room: r,
      start: "2030-01-14T00:00:00Z",
      end: "2030-01-15T00:00:00Z",
    });
    assert.equal(utc.length, 0);
  });
});
test("bulk approval and owner cancellation apply every revision in one transaction", async () => {
  await query("UPDATE booking_rooms SET policy=? WHERE id IN (?,?)", [
    '{"approvals":true}',
    ...rooms,
  ]);
  const made = await writeBatch(user, {
      bookings: rooms.map((room) => booking(room, 20)),
    }),
    items = made.ids.map((id) => ({ id, revision: 1 }));
  await assert.rejects(
    actionBatch(user, { action: "approve", items }),
    (e) => e.status === 403,
  );
  await actionBatch(admin, {
    action: "approve",
    items,
    reason: "Room plan approved",
  });
  const rows = await query(
    "SELECT status,revision FROM booking_reservations WHERE id IN (?,?)",
    made.ids,
  );
  assert.ok(
    rows.every((row) => row.status === "approved" && row.revision === 2),
  );
  await actionBatch(user, {
    action: "cancel",
    items: made.ids.map((id) => ({ id, revision: 2 })),
  });
  assert.ok(
    (
      await query(
        "SELECT status FROM booking_reservations WHERE id IN (?,?)",
        made.ids,
      )
    ).every((row) => row.status === "cancelled"),
  );
});
test("a stale revision or an unauthorised booking rolls back every earlier bulk change", async () => {
  const made = await writeBatch(user, {
    bookings: rooms.map((room) => booking(room, 21)),
  });
  await assert.rejects(
    actionBatch(admin, {
      action: "approve",
      items: [
        { id: made.ids[0], revision: 1 },
        { id: made.ids[1], revision: 2 },
      ],
    }),
    (e) => e.status === 409,
  );
  assert.ok(
    (
      await query(
        "SELECT status,revision FROM booking_reservations WHERE id IN (?,?)",
        made.ids,
      )
    ).every((row) => row.status === "pending" && row.revision === 1),
  );
  const other = await s.writeBooking(admin, booking(rooms[1], 22));
  await assert.rejects(
    actionBatch(user, {
      action: "cancel",
      items: [
        { id: made.ids[0], revision: 1 },
        { id: other.ids[0], revision: 1 },
      ],
    }),
    (e) => e.status === 403,
  );
  assert.equal(
    (
      await query("SELECT status FROM booking_reservations WHERE id=?", [
        made.ids[0],
      ])
    )[0].status,
    "pending",
  );
});
test("simultaneous opposite-order bulk decisions produce a single consistent winner", async () => {
  const made = await writeBatch(user, {
      bookings: rooms.map((room) => booking(room, 23)),
    }),
    items = made.ids.map((id) => ({ id, revision: 1 }));
  const attempts = await Promise.allSettled([
    actionBatch(admin, { action: "approve", items }),
    actionBatch(admin, { action: "cancel", items: [...items].reverse() }),
  ]);
  assert.equal(
    attempts.filter((result) => result.status === "fulfilled").length,
    1,
  );
  const rows = await query(
    "SELECT status,revision FROM booking_reservations WHERE id IN (?,?)",
    made.ids,
  );
  assert.equal(new Set(rows.map((row) => row.status)).size, 1);
  assert.ok(rows.every((row) => row.revision === 2));
});
