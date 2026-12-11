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
const s = require("../src/booking/service"),
  { importCalendar } = require("../src/booking/calendar-import");
let admin, user, other, area, server, base;
const app = express();
app.use(express.json());
app.use("/api/booking", require("../src/booking/routes").router);
before(async () => {
  const actors = [];
  for (const role of ["admin", "user", "user"]) {
    const id = randomUUID(),
      email = id + "@example.invalid";
    await query(
      "INSERT INTO users (id,email,name,password,role,status) VALUES (?,?,?,?,?,?)",
      [id, email, "Series review", "series-test-only", role, "active"],
    );
    actors.push({ id, email, role });
  }
  [admin, user, other] = actors;
  area = randomUUID();
  await query(
    "INSERT INTO booking_areas (id,name,site,policy) VALUES (?,?,?,?)",
    [area, "Series integrity review", "Local review", "{}"],
  );
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = "http://127.0.0.1:" + server.address().port + "/api/booking";
});
after(async () => {
  await query(
    "UPDATE booking_reservations b JOIN booking_rooms r ON r.id=b.room_id SET b.status='cancelled' WHERE r.area_id=?",
    [area],
  );
  await query("UPDATE users SET status='inactive' WHERE id IN (?,?,?)", [
    admin.id,
    user.id,
    other.id,
  ]);
  await new Promise((r) => server.close(r));
  await pool.end();
});
async function room() {
  const id = randomUUID();
  await query(
    "INSERT INTO booking_rooms (id,area_id,name,equipment,policy) VALUES (?,?,?,?,?)",
    [
      id,
      area,
      "Series test room",
      "[]",
      '{"open":"00:00","close":"24:00","allowMultiDay":true,"maxDurationMinutes":null}',
    ],
  );
  return id;
}
async function mixed() {
  const r = await room(),
    uid = randomUUID(),
    calendar = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Series Test//EN\r\nBEGIN:VEVENT\r\nUID:${uid}\r\nDTSTART;TZID=Africa/Johannesburg:20270910T090000\r\nDTEND;TZID=Africa/Johannesburg:20270910T100000\r\nRRULE:FREQ=DAILY;COUNT=2\r\nORGANIZER:mailto:${other.email}\r\nSUMMARY:Other owner private root\r\nDESCRIPTION:Other owner private notes\r\nCLASS:PRIVATE\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:${uid}\r\nRECURRENCE-ID;TZID=Africa/Johannesburg:20270911T090000\r\nDTSTART;TZID=Africa/Johannesburg:20270911T090000\r\nDTEND;TZID=Africa/Johannesburg:20270911T100000\r\nORGANIZER:mailto:${user.email}\r\nSUMMARY:Own exception\r\nDESCRIPTION:Own notes\r\nCLASS:PRIVATE\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
  await importCalendar(admin, { room_id: r, calendar }, true);
  const rows = await query(
    "SELECT * FROM booking_reservations WHERE room_id=? ORDER BY start_utc_ms",
    [r],
  );
  return {
    r,
    own: rows.find((row) => row.owner_id === user.id),
    others: rows.filter((row) => row.owner_id !== user.id),
  };
}
test("a recurring request cannot overlap its own occurrences, while adjacent full days remain valid", async () => {
  const r = await room(),
    body = {
      room_id: r,
      title: "Overlapping daily series",
      start: "2027-09-20T09:00",
      end: "2027-09-22T09:00",
      recurrence: { frequency: "daily", count: 3 },
    };
  await assert.rejects(
    s.writeBooking(user, body),
    (e) => e.status === 409 && e.conflicts.length === 3,
  );
  assert.equal(
    Number(
      (
        await query(
          "SELECT COUNT(*) n FROM booking_reservations WHERE room_id=?",
          [r],
        )
      )[0].n,
    ),
    0,
  );
  const adjacent = await s.writeBooking(user, {
    ...body,
    title: "Adjacent full days",
    end: "2027-09-21T09:00",
  });
  assert.equal(adjacent.ids.length, 3);
});
test("whole-series approval rejects overlaps even in pre-existing source data", async () => {
  const r = await room(),
    series = randomUUID(),
    ids = [randomUUID(), randomUUID()];
  await query("INSERT INTO booking_series (id,owner_id,rule) VALUES (?,?,?)", [
    series,
    user.id,
    "{}",
  ]);
  for (let i = 0; i < 2; i++)
    await query(
      "INSERT INTO booking_reservations (id,room_id,owner_id,series_id,start_utc_ms,end_utc_ms,title,notes,status,fields) VALUES (?,?,?,?,?,?,?,?,?,?)",
      [
        ids[i],
        r,
        user.id,
        series,
        Date.parse("2027-09-25T07:00:00Z") + i * 1800000,
        Date.parse("2027-09-25T08:00:00Z") + i * 1800000,
        "Synthetic source overlap",
        "",
        "pending",
        "{}",
      ],
    );
  await assert.rejects(
    s.actionBooking(admin, ids[0], "approve", { scope: "series", revision: 1 }),
    (e) => e.status === 409,
  );
  assert.ok(
    (
      await query("SELECT status FROM booking_reservations WHERE series_id=?", [
        series,
      ])
    ).every((row) => row.status === "pending"),
  );
});
test("reading an owned imported exception cannot disclose another owner through raw series metadata", async () => {
  const fixture = await mixed(),
    response = await fetch(base + "/reservations/" + fixture.own.id, {
      headers: {
        Authorization:
          "Bearer " + jwt.sign({ userId: user.id }, process.env.JWT_SECRET),
      },
    }),
    body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.data.title, "Own exception");
  assert.ok(!JSON.stringify(body).includes("Other owner private"));
  assert.ok(!JSON.stringify(body).includes(other.email));
});
test("owning one imported occurrence does not grant editing or cancellation of other owners in its series", async () => {
  const fixture = await mixed();
  await assert.rejects(
    s.writeBooking(
      user,
      {
        room_id: fixture.r,
        title: "Unauthorised series rewrite",
        start: "2027-09-10T09:00",
        end: "2027-09-10T10:00",
        scope: "series",
        revision: 1,
        recurrence: { frequency: "daily", count: 2 },
      },
      fixture.own.id,
    ),
    (e) => e.status === 403,
  );
  await assert.rejects(
    s.actionBooking(user, fixture.own.id, "cancel", {
      scope: "series",
      revision: 1,
    }),
    (e) => e.status === 403,
  );
  assert.ok(
    (
      await query("SELECT status FROM booking_reservations WHERE room_id=?", [
        fixture.r,
      ])
    ).every((row) => row.status === "approved"),
  );
});
