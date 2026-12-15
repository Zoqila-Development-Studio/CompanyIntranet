const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("crypto");
const { gzipSync } = require("zlib");
const http = require("http");
const AdmZip = require("adm-zip");
if (
  !/review|test/.test(process.env.DB_NAME || "") ||
  !["localhost", "127.0.0.1"].includes(process.env.DB_HOST || "localhost")
)
  throw Error("Use an isolated local review/test database");
const { query, pool } = require("../src/database/connection");
const s = require("../src/booking/service");
const {
  decodeUpload,
  calendarEvents,
  importCalendar,
} = require("../src/booking/calendar-import");
const compressed = require("./fixtures/calendar-compression.json");
let admin, owner, editor, area, room, group;
const calendar = (
  uid,
  sequence = 0,
  extra = "",
  start = "20270321T090000",
  end = "20270321T100000",
) =>
  `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Native Test//EN\r\nBEGIN:VEVENT\r\nUID:${uid}\r\nSEQUENCE:${sequence}\r\nDTSTART;TZID=Europe/London:${start}\r\nDTEND;TZID=Europe/London:${end}\r\nSUMMARY:Imported private meeting\r\nDESCRIPTION:Private notes\r\nCLASS:CONFIDENTIAL\r\nORGANIZER:mailto:owner@example.invalid\r\n${extra}END:VEVENT\r\nEND:VCALENDAR\r\n`;
const body = (text, extra = {}) => ({
  room_id: room,
  calendar: text,
  owners: { "owner@example.invalid": owner.id },
  ...extra,
});
before(async () => {
  const actors = [];
  for (const role of ["admin", "user", "editor"]) {
    const id = randomUUID();
    await query(
      "INSERT INTO users (id,email,name,password,role,status) VALUES (?,?,?,?,?,?)",
      [
        id,
        id + "@example.invalid",
        "Calendar review",
        "service-test-only",
        role,
        "active",
      ],
    );
    actors.push({ id, role });
  }
  [admin, owner, editor] = actors;
  area = randomUUID();
  room = randomUUID();
  group = randomUUID();
  await query(
    "INSERT INTO booking_areas (id,name,site,timezone,policy) VALUES (?,?,?,?,?)",
    [area, "Calendar import review", "Local test", "Europe/London", "{}"],
  );
  await query(
    "INSERT INTO booking_rooms (id,area_id,name,equipment,policy) VALUES (?,?,?,?,?)",
    [room, area, "Calendar room", "[]", "{}"],
  );
  await query("INSERT INTO `groups` (id,name) VALUES (?,?)", [
    group,
    "Calendar managers " + group,
  ]);
});
after(async () => {
  await query("UPDATE booking_global_policy SET policy='{}' WHERE id=1");
  await pool.end();
});
test("plain, gzip, ZIP and bounded bzip2 decode without extracting files", () => {
  assert.equal(
    decodeUpload({ calendar: compressed.calendar })[0],
    compressed.calendar,
  );
  assert.equal(
    decodeUpload({
      format: "gzip",
      base64: gzipSync(Buffer.from(compressed.calendar)).toString("base64"),
    })[0],
    compressed.calendar,
  );
  assert.equal(
    decodeUpload({ format: "bzip2", base64: compressed.bzip2 })[0],
    compressed.calendar,
  );
  const zip = new AdmZip();
  zip.addFile("nested/calendar.ics", Buffer.from(compressed.calendar));
  assert.equal(
    decodeUpload({
      format: "zip",
      base64: zip.toBuffer().toString("base64"),
    })[0],
    compressed.calendar,
  );
  zip.addFile("unwanted.txt", Buffer.from("bad"));
  assert.throws(
    () =>
      decodeUpload({
        format: "zip",
        base64: zip.toBuffer().toString("base64"),
      }),
    (e) => e.status === 400,
  );
  assert.throws(
    () =>
      decodeUpload({
        format: "gzip",
        base64: gzipSync(Buffer.alloc(8 * 1024 * 1024 + 1)).toString("base64"),
      }),
    (e) => e.status === 400,
  );
  assert.throws(
    () => decodeUpload({ format: "bzip2", base64: "eHh4eA==" }),
    (e) => e.status === 400,
  );
});
test("a ZIP with a forged zero size is rejected before an unbounded inflate", () => {
  const archive = new AdmZip();
  archive.addFile("oversized.ics", Buffer.alloc(9 * 1024 * 1024, 65));
  const bytes = archive.toBuffer(),
    central = bytes.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  bytes.writeUInt32LE(0, 22);
  bytes.writeUInt32LE(0, central + 24);
  assert.throws(
    () => decodeUpload({ format: "zip", base64: bytes.toString("base64") }),
    (e) => e.status === 400 && e.message.includes("nonzero"),
  );
});
test("recurrence, UTC exclusions, overrides and DST produce the correct reserved instants", () => {
  let text = calendar(
    "recurrence@test",
    0,
    "RRULE:FREQ=WEEKLY;COUNT=4\r\nEXDATE:20270404T080000Z\r\n",
  );
  text = text.replace(
    "END:VCALENDAR",
    `BEGIN:VEVENT\r\nUID:recurrence@test\r\nRECURRENCE-ID;TZID=Europe/London:20270328T090000\r\nDTSTART;TZID=Europe/London:20270328T100000\r\nDTEND;TZID=Europe/London:20270328T110000\r\nSUMMARY:Moved occurrence\r\nEND:VEVENT\r\nEND:VCALENDAR`,
  );
  const result = calendarEvents([text], { timezone: "Europe/London" });
  assert.equal(result[0].occurrences.length, 3);
  assert.deepEqual(
    result[0].occurrences.map((x) => new Date(x.start).toISOString()),
    [
      "2027-03-21T09:00:00.000Z",
      "2027-03-28T09:00:00.000Z",
      "2027-04-11T08:00:00.000Z",
    ],
  );
  assert.equal(result[0].occurrences[1].title, "Moved occurrence");
  assert.equal(result[0].occurrences[0].private, true);
});
test("dry run and apply require explicit management; group removal takes effect immediately", async () => {
  await assert.rejects(
    importCalendar(editor, body(calendar("permissions@test"))),
    (e) => e.status === 403,
  );
  await query(
    "INSERT INTO booking_grants (id,scope_type,scope_id,subject_type,subject_id,permission) VALUES (?,'room',?,'group',?,'manage')",
    [randomUUID(), room, group],
  );
  await query("INSERT INTO user_groups (user_id,group_id) VALUES (?,?)", [
    editor.id,
    group,
  ]);
  const preview = await importCalendar(
    editor,
    body(calendar("permissions@test")),
  );
  assert.equal(preview.counts.occurrences, 1);
  await query("DELETE FROM user_groups WHERE user_id=? AND group_id=?", [
    editor.id,
    group,
  ]);
  await assert.rejects(
    importCalendar(editor, body(calendar("permissions@test")), true),
    (e) => e.status === 403,
  );
});
test("UID/SEQUENCE reconciliation is idempotent and rejects changed same-sequence files", async () => {
  const uid = "reconcile-" + randomUUID(),
    source = calendar(uid, 1, "RRULE:FREQ=WEEKLY;COUNT=2\r\n");
  const first = await importCalendar(admin, body(source), true);
  assert.equal(first.counts.occurrences, 2);
  const again = await importCalendar(admin, body(source), true);
  assert.equal(again.counts.skipped, 1);
  const changed = source.replace(
    "Imported private meeting",
    "Changed source title",
  );
  await assert.rejects(
    importCalendar(admin, body(changed), true),
    (e) => e.status === 409 && e.issues.length > 0,
  );
  const update = changed.replace("SEQUENCE:1", "SEQUENCE:2");
  await importCalendar(admin, body(update), true);
  const rows = await query(
    "SELECT b.* FROM booking_reservations b JOIN booking_ical_sources x ON x.id=b.calendar_source_id WHERE x.uid=? AND b.status='approved'",
    [uid],
  );
  assert.equal(rows.length, 2);
  assert.ok(rows.every((x) => x.title === "Changed source title"));
  const advanced = update.replace("SEQUENCE:2", "SEQUENCE:3");
  const metadata = await importCalendar(admin, body(advanced), true);
  assert.equal(metadata.events[0].action, "metadata");
  const after = await query(
    "SELECT b.* FROM booking_reservations b JOIN booking_ical_sources x ON x.id=b.calendar_source_id WHERE x.uid=? AND b.status='approved'",
    [uid],
  );
  assert.deepEqual(after.map((x) => x.id).sort(), rows.map((x) => x.id).sort());
});
test("conflicting calendar series are rejected atomically with dates", async () => {
  const occupied = calendar(
    "occupied-" + randomUUID(),
    0,
    "",
    "20270601T090000",
    "20270601T100000",
  );
  await importCalendar(admin, body(occupied), true);
  const uid = "conflict-" + randomUUID(),
    source = calendar(
      uid,
      0,
      "RRULE:FREQ=DAILY;COUNT=3\r\n",
      "20270531T090000",
      "20270531T100000",
    );
  const preview = await importCalendar(admin, body(source));
  assert.equal(preview.conflicts[0].date, "2027-06-01");
  await assert.rejects(
    importCalendar(admin, body(source), true),
    (e) => e.status === 409 && e.conflicts.length > 0,
  );
  assert.equal(
    Number(
      (
        await query("SELECT COUNT(*) n FROM booking_ical_sources WHERE uid=?", [
          uid,
        ])
      )[0].n,
    ),
    0,
  );
});
test("concurrent calendar imports and native bookings cannot overlap", async () => {
  const source = calendar(
    "parallel-" + randomUUID(),
    0,
    "",
    "20270605T090000",
    "20270605T100000",
  );
  const result = await Promise.allSettled([
    importCalendar(admin, body(source), true),
    s.writeBooking(admin, {
      room_id: room,
      title: "Native attempt",
      start: "2027-06-05T09:00",
      end: "2027-06-05T10:00",
    }),
  ]);
  assert.equal(result.filter((x) => x.status === "fulfilled").length, 1);
});
test("native edits are preserved until a manager explicitly confirms source replacement", async () => {
  const uid = "native-edit-" + randomUUID(),
    source = calendar(uid, 1, "", "20270607T090000", "20270607T100000");
  await importCalendar(admin, body(source), true);
  const row = (
    await query(
      "SELECT b.* FROM booking_reservations b JOIN booking_ical_sources x ON x.id=b.calendar_source_id WHERE x.uid=? AND b.status='approved'",
      [uid],
    )
  )[0];
  await s.writeBooking(
    owner,
    {
      room_id: room,
      title: "Native owner edit",
      start: "2027-06-07T09:00",
      end: "2027-06-07T10:00",
      revision: 1,
    },
    row.id,
  );
  const changed = source
    .replace("SEQUENCE:1", "SEQUENCE:2")
    .replace("Imported private meeting", "External update");
  await assert.rejects(
    importCalendar(admin, body(changed), true),
    (e) =>
      e.status === 409 &&
      e.issues.some((x) => x.error.includes("edited in the intranet")),
  );
  await importCalendar(
    admin,
    body(changed, { overwriteNativeEdits: true }),
    true,
  );
  const rows = await query(
    "SELECT b.* FROM booking_reservations b JOIN booking_ical_sources x ON x.id=b.calendar_source_id WHERE x.uid=? AND b.status='approved'",
    [uid],
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, "External update");
});
test("unmatched owners prevent any writes and private imports remain Busy to other users", async () => {
  const unmatched = calendar(
    "unmatched-" + randomUUID(),
    0,
    "",
    "20270609T090000",
    "20270609T100000",
  );
  const preview = await importCalendar(admin, {
    room_id: room,
    calendar: unmatched,
  });
  assert.equal(preview.issues[0].owner, "owner@example.invalid");
  await assert.rejects(
    importCalendar(admin, { room_id: room, calendar: unmatched }, true),
    (e) => e.status === 409,
  );
  const uid = "private-" + randomUUID();
  await importCalendar(
    admin,
    body(calendar(uid, 0, "", "20270610T090000", "20270610T100000")),
    true,
  );
  await s.transaction(async (conn) => {
    const rows = await s.listBookings(conn, editor, {
      room,
      start: "2027-06-10T00:00:00Z",
      end: "2027-06-11T00:00:00Z",
    });
    assert.equal(rows[0].title, "Busy");
    assert.equal(rows[0].notes, undefined);
    assert.ok(
      !require("../src/booking/reports").ical(rows).includes("Private notes"),
    );
  });
});
test("URL imports require an explicit host grant and refuse redirects", async () => {
  const text = calendar(
    "url-" + randomUUID(),
    0,
    "",
    "20270612T090000",
    "20270612T100000",
  );
  let redirected = false;
  const server = http.createServer((req, res) => {
    if (req.url === "/redirect") {
      res.writeHead(302, { Location: "/target" });
      res.end();
    } else if (req.url === "/target") {
      redirected = true;
      res.end(text);
    } else res.end(text);
  });
  server.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const host = "127.0.0.1:" + server.address().port,
    url = "http://" + host;
  try {
    await assert.rejects(
      importCalendar(admin, body("", { url })),
      (e) => e.status === 403,
    );
    await query("UPDATE booking_global_policy SET policy=? WHERE id=1", [
      JSON.stringify({ importHosts: [host] }),
    ]);
    const preview = await importCalendar(admin, body("", { url }));
    assert.equal(preview.counts.occurrences, 1);
    await assert.rejects(
      importCalendar(admin, body("", { url: url + "/redirect" })),
      (e) => e.status === 400,
    );
    assert.equal(redirected, false);
  } finally {
    await new Promise((r) => server.close(r));
    await query("UPDATE booking_global_policy SET policy='{}' WHERE id=1");
  }
});
