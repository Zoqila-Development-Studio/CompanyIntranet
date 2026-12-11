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
async function detail(id, actor = user) {
  const response = await fetch(base + "/reservations/" + id, {
    headers: {
      Authorization:
        "Bearer " + jwt.sign({ userId: actor.id }, process.env.JWT_SECRET),
    },
  });
  assert.equal(response.status, 200);
  return (await response.json()).data;
}
test("a native series retains its original start and duration when the first date is excluded", async () => {
  const r = await room(),
    made = await s.writeBooking(user, {
      room_id: r,
      title: "Excluded first date",
      start: "2027-09-01T09:00",
      end: "2027-09-01T10:30",
      recurrence: { frequency: "daily", count: 3, exceptions: ["2027-09-01"] },
    });
  assert.equal(made.ids.length, 2);
  const value = await detail(made.ids[0]);
  assert.equal(value.start, "2027-09-02T07:00:00.000Z");
  assert.equal(value.series_start, "2027-09-01T07:00:00.000Z");
  assert.equal(value.series_end, "2027-09-01T08:30:00.000Z");
  const updated = await s.writeBooking(
    user,
    {
      room_id: r,
      title: "Updated series title",
      start: value.series_start,
      end: value.series_end,
      scope: "series",
      revision: value.revision,
      recurrence: value.recurrence,
    },
    value.id,
  );
  const rows = await query(
    "SELECT start_utc_ms FROM booking_reservations WHERE series_id=? AND status='approved' ORDER BY start_utc_ms",
    [updated.series_id],
  );
  assert.deepEqual(
    rows.map((x) => Number(x.start_utc_ms)),
    [Date.parse("2027-09-02T07:00Z"), Date.parse("2027-09-03T07:00Z")],
  );
});
test("calendar UID updates replace the canonical series anchor rather than keeping cancelled source dates", async () => {
  const r = await room(),
    uid = randomUUID();
  const calendar = (day, sequence) =>
    `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Anchor Test//EN\r\nBEGIN:VEVENT\r\nUID:${uid}\r\nSEQUENCE:${sequence}\r\nDTSTART;TZID=Africa/Johannesburg:202709${day}T090000\r\nDTEND;TZID=Africa/Johannesburg:202709${day}T103000\r\nRRULE:FREQ=DAILY;COUNT=3\r\nEXDATE;TZID=Africa/Johannesburg:202709${day}T090000\r\nORGANIZER:mailto:${user.email}\r\nSUMMARY:Source series\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
  for (const [day, sequence] of [
    ["10", 0],
    ["20", 1],
  ]) {
    await importCalendar(
      admin,
      { room_id: r, calendar: calendar(day, sequence) },
      true,
    );
    const rows = await query(
      "SELECT id FROM booking_reservations WHERE room_id=? AND status='approved' ORDER BY start_utc_ms",
      [r],
    );
    const value = await detail(rows[0].id);
    assert.equal(value.series_start, `2027-09-${day}T07:00:00.000Z`);
    assert.equal(value.series_end, `2027-09-${day}T08:30:00.000Z`);
  }
});
test("monthly absolute and all supported forward/backward weekday ordinals retain their calendar meaning", () => {
  const base = {
    room_id: randomUUID(),
    title: "Pattern validation",
    start: "2030-01-01T09:00",
    end: "2030-01-01T10:00",
  };
  for (const nth of [-5, -4, -3, -2, -1, 1, 2, 3, 4, 5]) {
    const input = s.parse(s.bookingSchema, {
      ...base,
      recurrence: {
        frequency: "monthly",
        count: 3,
        nthWeekday: { day: 1, nth },
      },
    });
    const dates = s.expand(input, "Africa/Johannesburg");
    assert.equal(dates.length, 3);
    for (const date of dates) {
      const local = new Date(date.start + 2 * 3600000);
      assert.equal(local.getUTCDay(), 1);
      const mondays = [];
      for (let day = 1; day <= 31; day++) {
        const candidate = new Date(
          Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), day),
        );
        if (
          candidate.getUTCMonth() === local.getUTCMonth() &&
          candidate.getUTCDay() === 1
        )
          mondays.push(day);
      }
      assert.equal(
        local.getUTCDate(),
        nth > 0 ? mondays[nth - 1] : mondays[mondays.length + nth],
      );
    }
  }
  const secondLast = s.expand(
    s.parse(s.bookingSchema, {
      ...base,
      recurrence: {
        frequency: "monthly",
        count: 3,
        nthWeekday: { day: 1, nth: -2 },
      },
    }),
    "Africa/Johannesburg",
  );
  assert.deepEqual(
    secondLast.map((x) => new Date(x.start).toISOString().slice(0, 10)),
    ["2030-01-21", "2030-02-18", "2030-03-18"],
  );
  const absolute = s.expand(
    s.parse(s.bookingSchema, {
      ...base,
      recurrence: {
        frequency: "monthly",
        count: 3,
        monthDay: 31,
        overflow: "skip",
      },
    }),
    "Africa/Johannesburg",
  );
  assert.deepEqual(
    absolute.map((x) => new Date(x.start).toISOString().slice(0, 10)),
    ["2030-01-31", "2030-03-31", "2030-05-31"],
  );
});
test("MRBS monthly absolute dates use the final day of short months and recover the chosen day afterwards", () => {
  const input = s.parse(s.bookingSchema, {
    room_id: randomUUID(),
    title: "Short months",
    start: "2030-01-31T09:00",
    end: "2030-01-31T10:00",
    recurrence: { frequency: "monthly", count: 5 },
  });
  const dates = s.expand(input, "Africa/Johannesburg");
  assert.deepEqual(
    dates.map((x) => new Date(x.start).toISOString().slice(0, 10)),
    ["2030-01-31", "2030-02-28", "2030-03-31", "2030-04-30", "2030-05-31"],
  );
});
test("MRBS yearly leap-day repeats use February 28 in other years and recover leap day", () => {
  const input = s.parse(s.bookingSchema, {
    room_id: randomUUID(),
    title: "Leap year",
    start: "2028-02-29T09:00",
    end: "2028-02-29T10:00",
    recurrence: { frequency: "yearly", count: 5 },
  });
  const dates = s.expand(input, "Africa/Johannesburg");
  assert.deepEqual(
    dates.map((x) => new Date(x.start).toISOString().slice(0, 10)),
    ["2028-02-29", "2029-02-28", "2030-02-28", "2031-02-28", "2032-02-29"],
  );
});
test("recurrence rejects impossible dates and constraints from a different pattern", () => {
  const base = {
    room_id: randomUUID(),
    title: "Validation",
    start: "2027-01-01T09:00",
    end: "2027-01-01T10:00",
  };
  for (const recurrence of [
    { frequency: "daily", count: 2, until: "2030-02-30" },
    { frequency: "daily", count: 2, until: "bad" },
    { frequency: "daily", count: 2, exceptions: ["2030-02-30"] },
    { frequency: "daily", count: 2, weekdays: [1] },
    { frequency: "yearly", count: 2, monthDay: 20 },
    {
      frequency: "monthly",
      count: 2,
      monthDay: 20,
      nthWeekday: { day: 1, nth: 2 },
    },
  ])
    assert.throws(
      () => s.parse(s.bookingSchema, { ...base, recurrence }),
      (e) => e.status === 400,
    );
  const gap = s.parse(s.bookingSchema, {
    ...base,
    start: "2030-01-31T01:30",
    end: "2030-01-31T02:30",
    recurrence: { frequency: "monthly", count: 3 },
  });
  assert.throws(
    () => s.expand(gap, "Europe/London"),
    (e) => e.status === 400 && /does not exist/.test(e.message),
  );
  const precise = s.expand(
    {
      ...gap,
      start: "2030-01-31T09:00:00.125",
      end: "2030-01-31T10:00:00.375",
    },
    "Africa/Johannesburg",
  );
  assert.ok(
    precise.every(
      (value) => value.start % 1000 === 125 && value.end % 1000 === 375,
    ),
  );
});
test("a clamped February reservation participates in atomic series conflict checks", async () => {
  const r = await room();
  await s.writeBooking(user, {
    room_id: r,
    title: "February reserved",
    start: "2027-02-28T09:00",
    end: "2027-02-28T10:00",
  });
  await assert.rejects(
    s.writeBooking(user, {
      room_id: r,
      title: "Conflicting month end",
      start: "2027-01-31T09:00",
      end: "2027-01-31T10:00",
      recurrence: { frequency: "monthly", count: 3 },
    }),
    (e) => e.status === 409 && e.conflicts.some((c) => c.date === "2027-02-28"),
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
    1,
  );
});
test("existing native RFC-style series reopen and edit in skip mode without adding short-month reservations", async () => {
  const r = await room(),
    series = randomUUID(),
    days = ["2027-01-31", "2027-03-31", "2027-05-31"],
    ids = days.map(() => randomUUID());
  const rule = {
    frequency: "monthly",
    interval: 1,
    count: 3,
    monthDay: 31,
    exceptions: [],
    anchor: {
      start: "2027-01-31T07:00:00.000Z",
      end: "2027-01-31T08:00:00.000Z",
    },
  };
  await query("INSERT INTO booking_series (id,owner_id,rule) VALUES (?,?,?)", [
    series,
    user.id,
    JSON.stringify(rule),
  ]);
  for (let i = 0; i < days.length; i++)
    await query(
      "INSERT INTO booking_reservations (id,room_id,owner_id,series_id,start_utc_ms,end_utc_ms,title,notes,fields) VALUES (?,?,?,?,?,?,?,?,?)",
      [
        ids[i],
        r,
        user.id,
        series,
        Date.parse(days[i] + "T07:00Z"),
        Date.parse(days[i] + "T08:00Z"),
        "Legacy RFC series",
        "",
        "{}",
      ],
    );
  const value = await detail(ids[0]);
  assert.equal(value.recurrence.overflow, "skip");
  const changed = await s.writeBooking(
    user,
    {
      room_id: r,
      title: "Legacy title changed",
      start: value.series_start,
      end: value.series_end,
      recurrence: value.recurrence,
      scope: "series",
      revision: 1,
    },
    ids[0],
  );
  const rows = await query(
    "SELECT start_utc_ms FROM booking_reservations WHERE series_id=? AND status='approved' ORDER BY start_utc_ms",
    [changed.series_id],
  );
  assert.deepEqual(
    rows.map((x) =>
      new Date(Number(x.start_utc_ms)).toISOString().slice(0, 10),
    ),
    days,
  );
});
