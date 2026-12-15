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

test("title-only edits preserve imported recurrence exceptions, UTC instants, per-date notes, custom metadata and registration references", async () => {
  const r = await room(),
    uid = randomUUID();
  const calendar = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Series Test//EN\r\nBEGIN:VEVENT\r\nUID:${uid}\r\nDTSTART;TZID=Africa/Johannesburg:20270301T090000\r\nDTEND;TZID=Africa/Johannesburg:20270301T100000\r\nRRULE:FREQ=MONTHLY;COUNT=3;BYDAY=MO,TU;BYSETPOS=1\r\nRDATE;TZID=Africa/Johannesburg:20270315T090000\r\nEXDATE;TZID=Africa/Johannesburg:20270405T090000\r\nORGANIZER:mailto:${user.email}\r\nSUMMARY:Complex imported series\r\nDESCRIPTION:Master notes\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:${uid}\r\nRECURRENCE-ID;TZID=Africa/Johannesburg:20270503T090000\r\nDTSTART;TZID=Africa/Johannesburg:20270504T110000\r\nDTEND;TZID=Africa/Johannesburg:20270504T123000\r\nORGANIZER:mailto:${user.email}\r\nSUMMARY:Complex imported series\r\nDESCRIPTION:Exception notes\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
  await importCalendar(admin, { room_id: r, calendar }, true);
  const before = await query(
    "SELECT * FROM booking_reservations WHERE room_id=? ORDER BY start_utc_ms",
    [r],
  );
  assert.equal(before.length, 3);
  const registrationId = randomUUID();
  await query("UPDATE booking_reservations SET fields=? WHERE id=?", [
    JSON.stringify({
      retained: "Image/source metadata",
      __registration: { enabled: true, limit: 10 },
    }),
    before[0].id,
  ]);
  await query(
    "INSERT INTO booking_registrations (id,reservation_id,user_id,registered_by) VALUES (?,?,?,?)",
    [registrationId, before[0].id, other.id, user.id],
  );
  const originalRule = (
    await query("SELECT rule FROM booking_series WHERE id=?", [
      before[0].series_id,
    ])
  )[0].rule;
  const value = await detail(before[0].id);
  assert.equal(value.recurrence, null);
  const payload = {
    room_id: r,
    title: "Renamed without rescheduling",
    start: value.start,
    end: value.end,
    scope: "series",
    preserve_schedule: true,
    series_revision: value.series_revision,
    revision: value.revision,
  };
  const preview = await s.writeBooking(user, payload, value.id, true);
  assert.equal(preview.occurrences.length, 3);
  assert.equal((await detail(value.id)).title, value.title);
  const result = await s.writeBooking(user, payload, value.id);
  assert.equal(result.preserved_schedule, true);
  const after = await query(
    "SELECT * FROM booking_reservations WHERE room_id=? ORDER BY start_utc_ms",
    [r],
  );
  assert.deepEqual(
    after.map((row) => [
      row.id,
      String(row.start_utc_ms),
      String(row.end_utc_ms),
      row.notes,
    ]),
    before.map((row) => [
      row.id,
      String(row.start_utc_ms),
      String(row.end_utc_ms),
      row.notes,
    ]),
  );
  assert.ok(
    after.every((row) => row.title === payload.title && row.revision === 2),
  );
  assert.equal(s.json(after[0].fields).retained, "Image/source metadata");
  assert.equal(s.json(after[0].fields).__registration.limit, 10);
  assert.equal(
    (
      await query(
        "SELECT id FROM booking_registrations WHERE reservation_id=?",
        [before[0].id],
      )
    )[0].id,
    registrationId,
  );
  assert.deepEqual(
    (
      await query("SELECT rule FROM booking_series WHERE id=?", [
        before[0].series_id,
      ])
    )[0].rule,
    originalRule,
  );
  const latest = await detail(value.id);
  await s.writeBooking(
    user,
    {
      ...payload,
      revision: latest.revision,
      series_revision: latest.series_revision,
    },
    value.id,
  );
  assert.equal(
    (await detail(value.id)).revision,
    latest.revision,
    "no-op preserves approval/revision",
  );
});

test("series cohort revisions reject a stale tab after a different occurrence changes", async () => {
  const r = await room(),
    made = await s.writeBooking(user, {
      room_id: r,
      title: "Cohort",
      start: "2027-06-01T09:00",
      end: "2027-06-01T10:00",
      recurrence: { frequency: "daily", count: 3 },
    });
  const first = await detail(made.ids[0]);
  await s.writeBooking(
    user,
    {
      room_id: r,
      title: "Different occurrence",
      start: "2027-06-02T11:00",
      end: "2027-06-02T12:00",
      revision: 1,
    },
    made.ids[1],
  );
  const payload = {
    room_id: r,
    title: "Stale series edit",
    start: first.start,
    end: first.end,
    revision: first.revision,
    scope: "series",
    preserve_schedule: true,
    series_revision: first.series_revision,
  };
  await assert.rejects(
    s.writeBooking(user, payload, first.id),
    (e) => e.status === 409 && /Series changed/.test(e.message),
  );
  assert.equal((await detail(first.id)).title, "Cohort");
  const fresh = await detail(first.id);
  await assert.rejects(
    s.writeBooking(
      user,
      {
        ...payload,
        series_revision: fresh.series_revision,
        start: "2027-06-01T12:00",
      },
      first.id,
    ),
    (e) => e.status === 400,
  );
  await assert.rejects(
    s.writeBooking(user, { ...payload, series_revision: undefined }, first.id),
    (e) => e.status === 409,
  );
});

test("series metadata changes still recheck room policies, approvals and current group membership", async () => {
  const r = await room(),
    made = await s.writeBooking(user, {
      room_id: r,
      title: "Policy series",
      start: "2027-06-10T09:00",
      end: "2027-06-10T10:00",
      recurrence: { frequency: "daily", count: 2 },
    });
  await query(
    "UPDATE booking_rooms SET policy=JSON_SET(policy,'$.approvals',true) WHERE id=?",
    [r],
  );
  const first = await detail(made.ids[0]);
  const payload = {
    room_id: r,
    title: "Needs renewed approval",
    start: first.start,
    end: first.end,
    revision: first.revision,
    scope: "series",
    preserve_schedule: true,
    series_revision: first.series_revision,
  };
  await s.writeBooking(user, payload, first.id);
  assert.ok(
    (
      await query("SELECT status FROM booking_reservations WHERE series_id=?", [
        made.series_id,
      ])
    ).every((row) => row.status === "pending"),
  );
  const fresh = await detail(first.id);
  const group = randomUUID();
  await query("INSERT INTO `groups` (id,name) VALUES (?,?)", [
    group,
    "Series access " + group,
  ]);
  for (const permission of ["availability", "book"])
    await query(
      "INSERT INTO booking_grants (id,scope_type,scope_id,subject_type,subject_id,permission) VALUES (?,'room',?,'group',?,?)",
      [randomUUID(), r, group, permission],
    );
  await query("INSERT INTO user_groups (user_id,group_id) VALUES (?,?)", [
    user.id,
    group,
  ]);
  await query("UPDATE booking_rooms SET restricted=1 WHERE id=?", [r]);
  assert.equal((await detail(first.id)).can_edit, true);
  await query("DELETE FROM user_groups WHERE user_id=? AND group_id=?", [
    user.id,
    group,
  ]);
  await assert.rejects(
    s.writeBooking(
      user,
      {
        ...payload,
        title: "After grant removal",
        revision: fresh.revision,
        series_revision: fresh.series_revision,
      },
      first.id,
    ),
    (e) => e.status === 403,
  );
});

test("two simultaneous series detail writes cannot overwrite each other through different occurrences", async () => {
  const r = await room(),
    made = await s.writeBooking(user, {
      room_id: r,
      title: "Concurrent series",
      start: "2027-06-25T09:00",
      end: "2027-06-25T10:00",
      recurrence: { frequency: "daily", count: 2 },
    });
  const details = await Promise.all(made.ids.map((id) => detail(id)));
  const results = await Promise.allSettled(
    details.map((value, index) =>
      s.writeBooking(
        user,
        {
          room_id: r,
          title: "Writer " + index,
          start: value.start,
          end: value.end,
          revision: value.revision,
          series_revision: value.series_revision,
          scope: "series",
          preserve_schedule: true,
        },
        value.id,
      ),
    ),
  );
  assert.equal(
    results.filter((value) => value.status === "fulfilled").length,
    1,
  );
  assert.equal(
    results.find((value) => value.status === "rejected").reason.status,
    409,
  );
  const rows = await query(
    "SELECT title,revision FROM booking_reservations WHERE series_id=?",
    [made.series_id],
  );
  assert.equal(new Set(rows.map((value) => value.title)).size, 1);
  assert.ok(rows.every((value) => value.revision === 2));
});

test("a details-only series edit preserves UTC reservations after the area's timezone changes", async () => {
  const r = await room(),
    made = await s.writeBooking(user, {
      room_id: r,
      title: "Timezone move review",
      start: "2027-07-01T09:00",
      end: "2027-07-01T10:00",
      recurrence: { frequency: "weekly", count: 3 },
    });
  const destination = randomUUID();
  await query(
    "INSERT INTO booking_areas (id,name,site,timezone,policy) VALUES (?,?,?,?,?)",
    [
      destination,
      "Timezone destination",
      "Local review",
      "Pacific/Auckland",
      "{}",
    ],
  );
  // Exercise the data state produced by an administrative move without claiming
  // the room-management move workflow is already implemented.
  await query("UPDATE booking_rooms SET area_id=? WHERE id=?", [
    destination,
    r,
  ]);
  try {
    const before = await query(
      "SELECT id,start_utc_ms,end_utc_ms FROM booking_reservations WHERE series_id=? ORDER BY start_utc_ms",
      [made.series_id],
    );
    const value = await detail(made.ids[1]);
    await s.writeBooking(
      user,
      {
        room_id: r,
        title: "Renamed in destination zone",
        start: value.start,
        end: value.end,
        revision: value.revision,
        series_revision: value.series_revision,
        scope: "series",
        preserve_schedule: true,
      },
      value.id,
    );
    assert.deepEqual(
      await query(
        "SELECT id,start_utc_ms,end_utc_ms FROM booking_reservations WHERE series_id=? ORDER BY start_utc_ms",
        [made.series_id],
      ),
      before,
    );
  } finally {
    await query("UPDATE booking_rooms SET area_id=? WHERE id=?", [area, r]);
  }
});

test("owning a maintenance closure does not bypass a removed management grant", async () => {
  const r = await room(),
    made = await s.writeBooking(admin, {
      room_id: r,
      title: "Maintenance",
      kind: "maintenance",
      start: "2027-06-20T09:00",
      end: "2027-06-20T10:00",
    });
  await query("UPDATE booking_reservations SET owner_id=? WHERE id=?", [
    user.id,
    made.ids[0],
  ]);
  const value = await detail(made.ids[0]);
  assert.equal(value.can_edit, false);
  await assert.rejects(
    s.writeBooking(
      user,
      {
        room_id: r,
        title: "Changed to normal booking",
        kind: "booking",
        start: value.start,
        end: value.end,
        revision: value.revision,
      },
      value.id,
    ),
    (e) => e.status === 403,
  );
  await assert.rejects(
    s.actionBooking(user, value.id, "cancel", { revision: value.revision }),
    (e) => e.status === 403,
  );
  assert.equal((await detail(value.id)).status, "approved");
});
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
