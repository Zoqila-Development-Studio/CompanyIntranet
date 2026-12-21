const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const express = require("express");
const jwt = require("jsonwebtoken");
const ExcelJS = require("exceljs");
const ICAL = require("ical.js");
const PDFDocument = require("pdfkit");
if (
  process.env.DB_HOST !== "127.0.0.1" ||
  process.env.DB_PORT !== "3317" ||
  !/test|review/.test(process.env.DB_NAME || "")
)
  throw Error("Use the owned loopback global-search review database");
const { query, pool } = require("../src/database/connection");
const s = require("../src/booking/service");
const entrySearch = require("../src/booking/entry-search");
const { searchRows } = require("../src/booking/search");
const app = express();
app.use(express.json());
app.use("/api/booking", require("../src/booking/routes").router);
app.use((error, req, res, next) =>
  res
    .status(error.status || 500)
    .json({ success: false, message: error.message }),
);
let server, base, admin, owner, reader, outsider, editor, group;
const areas = [],
  rooms = [],
  actors = [],
  bookings = {};
const marker = "Search" + randomUUID().slice(0, 8);
const choice = {
  key: "meal",
  label: "Meal",
  required: false,
  type: "select",
  options: [
    { value: "", label: "Empty placeholder" },
    { value: "raw-secret-key", label: "CAF\u00c9 choice" },
  ],
};
const definitions = [
  choice,
  { key: "comment", label: "Comment", required: false },
  { key: "hidden", label: "Hidden", required: false, hidden: true },
];
const policy = {
  open: "00:00",
  close: "24:00",
  minAdvanceMinutes: null,
  maxAdvanceDays: null,
  maxDurationMinutes: null,
  customFields: definitions,
};
const call = (options = {}, actor = reader, path = "/search") =>
  fetch(base + path + "?" + new URLSearchParams(options), {
    headers: actor ? { Authorization: "Bearer " + actor.token } : {},
  });
const search = async (options = {}, actor = reader) => {
  const response = await call({ search: marker, ...options }, actor);
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(response.headers.get("cache-control"), "no-store");
  return body.data;
};
const grant = (scope, id, subject, subjectId, permission) =>
  query(
    "INSERT INTO booking_grants(id,scope_type,scope_id,subject_type,subject_id,permission) VALUES(?,?,?,?,?,?)",
    [randomUUID(), scope, id, subject, subjectId, permission],
  );
async function stored(name, room, start, end, extra = {}) {
  const id = randomUUID();
  await query(
    "INSERT INTO booking_reservations(id,room_id,owner_id,title,notes,start_utc_ms,end_utc_ms,private,confirmed,type,status,fields) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
    [
      id,
      room,
      owner.id,
      marker + " " + name,
      "Synthetic search description",
      Date.parse(start),
      Date.parse(end),
      extra.private || false,
      extra.confirmed !== false,
      extra.type || "Internal",
      extra.status || "approved",
      JSON.stringify(extra.fields || {}),
    ],
  );
  bookings[name] = id;
  return id;
}
before(async () => {
  for (const [role, name] of [
    ["admin", "Search admin"],
    ["user", "Search owner"],
    ["user", "Search reader"],
    ["user", "Search outsider"],
    ["editor", "Search editor"],
  ]) {
    const id = randomUUID(),
      actor = {
        id,
        role,
        name,
        token: jwt.sign({ userId: id }, process.env.JWT_SECRET),
      };
    actors.push(actor);
    await query(
      "INSERT INTO users(id,email,name,password,role,status) VALUES(?,?,?,?,?,'active')",
      [id, id + "@example.invalid", name, "test-only", role],
    );
  }
  [admin, owner, reader, outsider, editor] = actors;
  for (const [name, timezone, active, restricted] of [
    ["Open", "Africa/Johannesburg", 1, 0],
    ["Retired", "Africa/Johannesburg", 0, 0],
    ["Restricted", "America/New_York", 1, 1],
  ]) {
    const area = randomUUID(),
      room = randomUUID();
    areas.push(area);
    rooms.push(room);
    await query(
      "INSERT INTO booking_areas(id,name,site,timezone,active,restricted,policy) VALUES(?,?,?,?,?,?,?)",
      [
        area,
        marker + name,
        "Owned search review",
        timezone,
        active,
        restricted,
        "{}",
      ],
    );
    await query(
      "INSERT INTO booking_rooms(id,area_id,name,active,restricted,equipment,policy) VALUES(?,?,?,?,?,'[]',?)",
      [room, area, marker + name, active, restricted, JSON.stringify(policy)],
    );
    if (!restricted) await grant("room", room, "user", reader.id, "details");
  }
  group = randomUUID();
  await query("INSERT INTO `groups`(id,name) VALUES(?,?)", [
    group,
    marker + " Group",
  ]);
  await query("INSERT INTO user_groups(user_id,group_id) VALUES(?,?)", [
    reader.id,
    group,
  ]);
  for (const permission of ["availability", "details"])
    await grant("area", areas[2], "group", group, permission);
  await stored("Old", rooms[0], "1985-01-01T08:00Z", "1985-01-01T09:00Z");
  await stored("Future", rooms[0], "2095-01-01T08:00Z", "2095-01-01T09:00Z");
  await stored("Inactive", rooms[1], "2034-01-01T08:00Z", "2034-01-01T09:00Z");
  await stored(
    "Restricted",
    rooms[2],
    "2034-01-01T08:00Z",
    "2034-01-01T09:00Z",
    { private: true },
  );
  await stored(
    "MidnightEndZA",
    rooms[0],
    "2034-01-01T21:00Z",
    "2034-01-01T22:00Z",
  );
  await stored(
    "CrossMidnightZA",
    rooms[0],
    "2034-01-01T21:30Z",
    "2034-01-01T22:30Z",
  );
  await stored(
    "MidnightEndNY",
    rooms[2],
    "2034-01-02T04:00Z",
    "2034-01-02T05:00Z",
  );
  await stored(
    "CrossMidnightNY",
    rooms[2],
    "2034-01-02T04:30Z",
    "2034-01-02T05:30Z",
  );
  await stored("Choices", rooms[0], "2034-01-03T08:00Z", "2034-01-03T09:00Z", {
    fields: {
      meal: "raw-secret-key",
      comment: "CAF\u00c9 plain",
      hidden: "hidden-search-oracle",
    },
  });
  await stored("Pending", rooms[0], "2034-01-04T08:00Z", "2034-01-04T09:00Z", {
    status: "pending",
    confirmed: false,
  });
  await stored(
    "Cancelled",
    rooms[0],
    "2034-01-05T08:00Z",
    "2034-01-05T09:00Z",
    { status: "cancelled" },
  );
  await stored("Rejected", rooms[0], "2034-01-06T08:00Z", "2034-01-06T09:00Z", {
    status: "rejected",
  });
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  base = "http://127.0.0.1:" + server.address().port + "/api/booking";
});
after(async () => {
  for (const actor of actors)
    await query("UPDATE users SET status='inactive' WHERE id=?", [actor.id]);
  for (const area of areas)
    await query("UPDATE booking_areas SET active=0,restricted=1 WHERE id=?", [
      area,
    ]);
  if (group) await query("DELETE FROM user_groups WHERE group_id=?", [group]);
  if (server) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
  await pool.end();
});

test("global search spans retained past/future/inactive rooms, excluding deleted-equivalent audit versions", async () => {
  const data = await search();
  assert.equal(data.rows.length, 10);
  assert.deepEqual(data.presentation.columns, [
    "title",
    "owner_name",
    "local_start",
    "notes",
  ]);
  assert.equal(data.query.from_date, "");
  for (const name of ["Old", "Future", "Inactive", "Restricted", "Pending"])
    assert(
      data.rows.some((row) => row.id === bookings[name]),
      name,
    );
  assert.equal(
    data.rows.find((row) => row.id === bookings.Inactive).room_active,
    false,
  );
  assert(
    !data.rows.some((row) =>
      [bookings.Cancelled, bookings.Rejected].includes(row.id),
    ),
  );
  assert.deepEqual(
    data.rows.map((row) => row.title),
    data.rows.map((row) => row.title).sort(new Intl.Collator("en-ZA").compare),
  );
});

test("optional From compares strict end after each area's local midnight; invalid source dates normalize away", async () => {
  const data = await search({ from_date: "2034-01-02" });
  const ids = data.rows.map((row) => row.id);
  for (const name of ["CrossMidnightZA", "CrossMidnightNY", "Future"])
    assert(ids.includes(bookings[name]), name);
  for (const name of ["MidnightEndZA", "MidnightEndNY", "Old", "Inactive"])
    assert(!ids.includes(bookings[name]), name);
  const invalid = await search({ from_date: "2034-02-30" });
  assert.equal(invalid.rows.length, 10);
  assert.equal(invalid.query.from_date, "");
  assert.equal((await search({ from_date: "2096-01-01" })).rows.length, 0);
});

test("14 independent source LIKE probes preserve accents, sharp-s, spaces and literal wildcard characters", async () => {
  const cases = [
    ["CAF\u00c9", "cafe", true],
    ["CAF\u00c9", "caf\u00e9", true],
    ["CAFE", "caf\u00e9", true],
    ["Stra\u00dfe", "strasse", false],
    ["Stra\u00dfe", "STRASSE", false],
    ["SS", "\u00df", false],
    ["Cafe  room", "cafe room", false],
    ["Cafe  room", "cafe  room", true],
    ["100% booked", "%", true],
    ["ordinary", "%", false],
    ["A_B", "_", true],
    ["AXB", "_", false],
    ["C:\\room", "\\", true],
    ["C:/room", "\\", false],
  ];
  for (const [title, term, expected] of cases)
    assert.equal(
      (await entrySearch.matchingRows(pool, [{ title }], [], term)).length ===
        1,
      expected,
      JSON.stringify([title, term]),
    );
  assert.equal(
    (await entrySearch.matchingRows(pool, [{ title: "!!" }], [], "!")).length,
    1,
  );
});

test("mapped labels stay accent-sensitive and current; raw/hidden/empty/retired options cannot become match oracles", async () => {
  assert.equal((await search({ search: "caf\u00e9 choice" })).rows.length, 1);
  for (const term of [
    "cafe choice",
    "raw-secret-key",
    "hidden-search-oracle",
    "Empty placeholder",
  ])
    assert.equal((await search({ search: term })).rows.length, 0, term);
  assert.equal((await search({ search: "cafe plain" })).rows.length, 1);
  assert.equal(
    (await search({ search: "hidden-search-oracle" }, owner)).rows.length,
    1,
  );
  const renamed = [
    {
      ...choice,
      options: [
        { value: "", label: "Empty placeholder" },
        { value: "raw-secret-key", label: "Tea updated" },
      ],
    },
    ...definitions.slice(1),
  ];
  await query("UPDATE booking_rooms SET policy=? WHERE id=?", [
    JSON.stringify({ ...policy, customFields: renamed }),
    rooms[0],
  ]);
  assert.equal((await search({ search: "caf\u00e9 choice" })).rows.length, 0);
  const [row] = (await search({ search: "tea updated" })).rows;
  assert.equal(row.fields.meal, "raw-secret-key");
  assert.equal(row.field_labels.meal, "Tea updated");
  await query("UPDATE booking_rooms SET policy=? WHERE id=?", [
    JSON.stringify(policy),
    rooms[0],
  ]);
});

test("required keyword and bounded strict options apply consistently to all export formats", async () => {
  for (const format of ["json", "csv", "xlsx", "pdf", "html", "ical"])
    for (const search of ["", "   "])
      assert.equal((await call({ search, format })).status, 400);
  for (const options of [
    { room: rooms[0] },
    { area: areas[0] },
    { status: "approved" },
    { search: "x".repeat(501) },
    { table_columns: "owner_email" },
    { table_order: JSON.stringify([{ column: "secret", direction: "asc" }]) },
  ])
    assert.equal(
      (await call({ search: marker, ...options })).status,
      400,
      JSON.stringify(options),
    );
  assert.equal((await call({ search: marker }, null)).status, 401);
});

test("private/availability-only access cannot expose details, counts or search/export oracles; editor role grants no administration", async () => {
  for (const actor of [outsider, editor]) {
    assert.equal((await search({}, actor)).rows.length, 0);
    assert.equal((await search({ search: "Busy" }, actor)).rows.length, 0);
    for (const format of ["csv", "html", "ical"]) {
      const response = await call({ search: marker, format }, actor),
        text = await response.text();
      assert.equal(response.status, 200);
      assert(!text.includes(marker));
      assert(!text.includes("raw-secret-key"));
    }
  }
});

test("same persisted JWT resolves group removal for JSON, every export and direct details", async () => {
  assert((await search()).rows.some((row) => row.id === bookings.Restricted));
  await query("DELETE FROM user_groups WHERE user_id=? AND group_id=?", [
    reader.id,
    group,
  ]);
  assert(!(await search()).rows.some((row) => row.room_id === rooms[2]));
  for (const format of ["json", "csv", "xlsx", "pdf", "html", "ical"]) {
    const response = await call({ search: marker + " Restricted", format });
    assert.equal(response.status, 200, format);
    if (format === "json")
      assert.equal((await response.json()).data.rows.length, 0);
    else if (format === "xlsx") {
      const book = new ExcelJS.Workbook();
      await book.xlsx.load(Buffer.from(await response.arrayBuffer()));
      assert.equal(book.worksheets[0].rowCount, 1);
    } else if (format !== "pdf")
      assert(!(await response.text()).includes(marker + " Restricted"));
    else
      assert.equal(
        Buffer.from(await response.arrayBuffer())
          .subarray(0, 4)
          .toString(),
        "%PDF",
      );
  }
  assert.equal(
    (await call({}, reader, "/reservations/" + bookings.Restricted)).status,
    403,
  );
  await query("INSERT INTO user_groups(user_id,group_id) VALUES(?,?)", [
    reader.id,
    group,
  ]);
});

test("secondary table exports use all matching rows and selected columns; ICS ignores presentation", async () => {
  const table = {
    table_search: "CrossMidnight",
    table_order: JSON.stringify([{ column: "local_start", direction: "desc" }]),
    table_columns: "title,local_start",
  };
  const json = await search(table);
  assert.equal(json.rows.length, 2);
  assert.equal(json.table.originalCount, 10);
  assert.deepEqual(Object.keys(json.rows[0]), ["title", "local_start"]);
  assert(json.rows[0].title.endsWith("NY"));
  const csv = await (
    await call({ search: marker, ...table, format: "csv" })
  ).text();
  assert.equal(csv.split("\n").length, 3);
  assert.equal(csv.split("\n")[0], '"Brief description","Start time"');
  assert(!csv.includes("owner_name"));
  const xlsx = new ExcelJS.Workbook();
  await xlsx.xlsx.load(
    Buffer.from(
      await (
        await call({ search: marker, ...table, format: "xlsx" })
      ).arrayBuffer(),
    ),
  );
  assert.equal(xlsx.worksheets[0].rowCount, 3);
  assert.equal(xlsx.worksheets[0].getRow(1).values[1], "Brief description");
  const ics = await (
    await call({ search: marker, ...table, format: "ical" })
  ).text();
  const events = new ICAL.Component(ICAL.parse(ics)).getAllSubcomponents(
    "vevent",
  );
  assert.equal(events.length, 10);
  assert(
    events.some(
      (event) =>
        event.getFirstPropertyValue("uid") ===
        bookings.Old + "@company-intranet",
    ),
  );
});

test("HTML escapes titles and PDF uses the shared formatter with search-specific title", async () => {
  const id = await stored(
    "<script>alert(1)</script>",
    rooms[0],
    "2034-03-01T08:00Z",
    "2034-03-01T09:00Z",
  );
  const html = await (
    await call({
      search: marker + " <script>",
      format: "html",
      paper: "A3",
      orientation: "landscape",
    })
  ).text();
  assert(html.includes("&lt;script&gt;"));
  assert(!html.includes("<script>alert"));
  assert(html.includes("Boardroom booking search"));
  assert(html.includes("@page{size:A3 landscape"));
  const original = PDFDocument.prototype.text,
    calls = [];
  PDFDocument.prototype.text = function (text, ...args) {
    calls.push(String(text));
    return original.call(this, text, ...args);
  };
  try {
    const response = await call({
      search: marker + " <script>",
      format: "pdf",
    });
    assert.equal(response.status, 200);
    assert.equal(
      Buffer.from(await response.arrayBuffer())
        .subarray(0, 4)
        .toString(),
      "%PDF",
    );
    assert(calls.includes("Boardroom booking search"));
    assert(calls.some((text) => text.includes(marker + " <script>")));
  } finally {
    PDFDocument.prototype.text = original;
  }
  await query("UPDATE booking_reservations SET status='cancelled' WHERE id=?", [
    id,
  ]);
});

test("calendar search retains visible-range scope and now uses exact source plain-text collation", async () => {
  const rows = await s.listBookings(pool, reader, {
    room: rooms[0],
    start_date: "2034-01-01",
    end_date: "2034-02-01",
    search: "cafe plain",
  });
  assert.deepEqual(
    rows.map((row) => row.id),
    [bookings.Choices],
  );
  assert.equal(
    (
      await s.listBookings(pool, reader, {
        room: rooms[0],
        start_date: "2034-01-01",
        end_date: "2034-02-01",
        search: "cafe choice",
      })
    ).length,
    0,
  );
  assert(
    !(
      await s.listBookings(pool, reader, {
        room: rooms[0],
        start_date: "2034-01-01",
        end_date: "2034-02-01",
      })
    ).some((row) => row.id === bookings.Old),
  );
});

test("cursor batches return all 510 additional matches without skipped or repeated rows", async () => {
  const seed = Array.from({ length: 510 }, (_, index) => [
    randomUUID(),
    rooms[0],
    owner.id,
    marker + " Batch " + String(index).padStart(3, "0"),
    Date.parse("2036-01-01T08:00Z"),
    Date.parse("2036-01-01T09:00Z"),
  ]);
  for (let start = 0; start < seed.length; start += 50) {
    const chunk = seed.slice(start, start + 50);
    await query(
      "INSERT INTO booking_reservations(id,room_id,owner_id,title,notes,start_utc_ms,end_utc_ms,fields) VALUES " +
        chunk.map(() => "(?,?,?,?,'',?,?,'{}')").join(","),
      chunk.flat(),
    );
  }
  const data = await search({ search: marker + " Batch " });
  assert.equal(data.rows.length, 510);
  assert.equal(new Set(data.rows.map((row) => row.id)).size, 510);
  assert.equal(data.rows[0].title, marker + " Batch 000");
  assert.equal(data.rows.at(-1).title, marker + " Batch 509");
});

test("persisted account deactivation revokes direct search using the existing signed JWT", async () => {
  await query("UPDATE users SET status='inactive' WHERE id=?", [reader.id]);
  assert.equal((await call({ search: marker })).status, 401);
});
