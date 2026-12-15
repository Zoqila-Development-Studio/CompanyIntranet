const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const express = require("express"),
  jwt = require("jsonwebtoken"),
  ExcelJS = require("exceljs"),
  PDFDocument = require("pdfkit");
const { DateTime } = require("luxon");
if (
  !/test|review/.test(process.env.DB_NAME || "") ||
  !["localhost", "127.0.0.1"].includes(process.env.DB_HOST || "localhost")
)
  throw Error("Use an isolated local review/test database");
const { query, pool } = require("../src/database/connection");
const reports = require("../src/booking/report-options");
const app = express();
app.use(express.json());
app.use("/api/booking", require("../src/booking/routes").router);
app.use((error, req, res, next) =>
  res
    .status(error.status || 500)
    .json({ success: false, message: error.message }),
);
let server,
  base,
  admin,
  reader,
  outsider,
  area,
  room,
  otherRoom,
  periodRoom,
  group,
  token;
const from = "2030-01-07",
  end = "2030-01-08";
const secret = "Confidential café <script>alert(1)</script>";
const path = (extras = {}) =>
  "/reports?" +
  new URLSearchParams({ start_date: from, end_date: end, area, ...extras });
const request = (extras = {}, actor = admin) =>
  fetch(base + path(extras), {
    headers: {
      Authorization:
        "Bearer " +
        (actor === reader
          ? token
          : jwt.sign({ userId: actor.id }, process.env.JWT_SECRET)),
    },
  });
const data = async (extras = {}, actor = admin) => {
  const response = await request(extras, actor);
  assert.equal(response.status, 200, await response.clone().text());
  return (await response.json()).data;
};
const instant = (date) =>
  DateTime.fromISO(date, { zone: "Africa/Johannesburg" }).toMillis();
async function entry(target, title, start, finish, values = {}) {
  await query(
    "INSERT INTO booking_reservations (id,room_id,owner_id,title,notes,type,private,confirmed,status,start_utc_ms,end_utc_ms,fields) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    [
      randomUUID(),
      target,
      admin.id,
      title,
      values.notes || "Detailed notes",
      values.type || "A",
      values.private ?? false,
      values.confirmed ?? true,
      values.status || "approved",
      instant(start),
      instant(finish),
      JSON.stringify(values.fields || { project: "Apollo" }),
    ],
  );
}
before(async () => {
  const actors = [];
  for (const role of ["admin", "editor", "editor"]) {
    const id = randomUUID();
    await query(
      "INSERT INTO users(id,email,name,password,role,status) VALUES(?,?,?,?,?,?)",
      [
        id,
        id + "@example.invalid",
        "Reports " + role,
        "local-test-only",
        role,
        "active",
      ],
    );
    actors.push({ id, role });
  }
  [admin, reader, outsider] = actors;
  token = jwt.sign({ userId: reader.id }, process.env.JWT_SECRET);
  area = randomUUID();
  room = randomUUID();
  otherRoom = randomUUID();
  periodRoom = randomUUID();
  group = randomUUID();
  await query(
    "INSERT INTO booking_areas(id,name,site,timezone,policy) VALUES(?,?,?,?,?)",
    [area, "Report North", "Local report review", "Africa/Johannesburg", "{}"],
  );
  for (const [id, name, policy] of [
    [room, "Clock One", {}],
    [otherRoom, "Clock Two", {}],
    [
      periodRoom,
      "Periods",
      {
        periods: [
          { name: "Morning" },
          { name: "Middle" },
          { name: "Afternoon" },
        ],
      },
    ],
  ])
    await query(
      "INSERT INTO booking_rooms(id,area_id,name,equipment,policy,restricted) VALUES(?,?,?,?,?,?)",
      [id, area, name, "[]", JSON.stringify(policy), true],
    );
  await query("INSERT INTO `groups`(id,name) VALUES(?,?)", [
    group,
    "Report readers " + group,
  ]);
  await query("INSERT INTO user_groups(user_id,group_id) VALUES(?,?)", [
    reader.id,
    group,
  ]);
  for (const target of [room, otherRoom, periodRoom])
    await query(
      "INSERT INTO booking_grants(id,scope_type,scope_id,subject_type,subject_id,permission) VALUES(?,?,?,?,?,?)",
      [randomUUID(), "room", target, "group", group, "availability"],
    );
  await entry(room, secret, "2030-01-06T14:00", "2030-01-07T15:00", {
    private: true,
  });
  await entry(otherRoom, secret, "2030-01-07T16:00", "2030-01-08T17:00", {
    private: true,
  });
  await entry(
    room,
    '=FORMULA;"quoted"\nnew line',
    "2030-01-07T16:00",
    "2030-01-07T17:30",
    { type: "B", confirmed: false },
  );
  await entry(
    otherRoom,
    "Cancelled report record",
    "2030-01-07T18:00",
    "2030-01-07T19:00",
    { status: "cancelled" },
  );
  await entry(
    periodRoom,
    "Period workshop",
    "2030-01-06T12:01",
    "2030-01-08T12:02",
    { type: "P" },
  );
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  base = "http://127.0.0.1:" + server.address().port + "/api/booking";
});
after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await pool.end();
});
test("report summaries clip clock and multi-day named units, retain full detail and aggregate each group/room", async () => {
  const value = await data({ sumby: "title", sortby: "room" });
  assert.equal(value.rows.length, 5);
  assert.equal(
    value.rows.find((row) => row.title === secret && row.room_id === room)
      .duration_minutes,
    1500,
  );
  const confidential = value.grouped_summary.groups.find(
    (row) => row.label === secret,
  );
  assert.equal(confidential.count, 2);
  assert.equal(confidential.minutes, 23 * 60);
  assert.equal(value.summary[periodRoom].periods, 3);
  assert.deepEqual(value.grouped_summary.totals, {
    count: 4,
    minutes: 1470,
    periods: 3,
  });
  assert.equal(value.rows[0].room_name, "Clock One");
  for (const sumby of ["creator", "type"]) {
    const result = await data({ output: "summary", sumby });
    assert.equal(result.grouped_summary.by, sumby);
    assert.equal(
      result.report_rows.length,
      result.grouped_summary.groups.length *
        result.grouped_summary.rooms.length,
    );
    assert.deepEqual(
      result.grouped_summary.totals,
      value.grouped_summary.totals,
    );
  }
});
test("advanced filters use visible substring fields, exact multiple types and explicit booleans", async () => {
  assert.equal(
    (
      await data({
        title: "CAFÉ",
        notes: "detailed",
        creator: admin.id,
        area_name: "north",
        room_name: "clock",
        private: "true",
        confirmed: "true",
        approved: "true",
        fields: JSON.stringify({ project: "APOL" }),
      })
    ).rows.length,
    2,
  );
  assert.equal((await data({ type: "a" })).rows.length, 0);
  assert.equal(
    (await data({ types: JSON.stringify(["A", "P"]) })).rows.length,
    4,
  );
  assert.equal((await data({ confirmed: "false" })).rows.length, 1);
  assert.equal(
    (await data({ fields: JSON.stringify({ project: "missing" }) })).rows
      .length,
    0,
  );
});
test("availability-only readers cannot filter or group by hidden private, organiser or custom values", async () => {
  const value = await data({ sumby: "creator" }, reader);
  assert.equal(value.rows.length, 4);
  assert.ok(value.rows.every((row) => row.title === "Busy"));
  assert.equal(value.grouped_summary.groups.length, 1);
  assert.equal(value.grouped_summary.groups[0].label, "Busy");
  for (const extras of [
    { title: "Confidential" },
    { notes: "Detailed" },
    { creator: admin.id },
    { private: "true" },
    { private: "false" },
    { confirmed: "true" },
    { type: "A" },
    { fields: JSON.stringify({ project: "Apollo" }) },
  ])
    assert.equal((await data(extras, reader)).rows.length, 0);
  for (const format of ["json", "csv", "xlsx", "html", "pdf"]) {
    const response = await request(
      { format, output: "summary", sumby: "creator" },
      reader,
    );
    assert.equal(response.status, 200);
    const buffer = Buffer.from(await response.arrayBuffer());
    assert.ok(!buffer.includes(Buffer.from(secret)));
    assert.ok(!buffer.includes(Buffer.from(admin.id)));
  }
});
test("CSV selectable encoding, separator, BOM, rows and literal protection round trip", async () => {
  for (const charset of ["utf-8", "utf-16le", "utf-16be"]) {
    const response = await request({
      format: "csv",
      csv_charset: charset,
      csv_separator: ";",
      csv_rows: "lf",
      csv_bom: "true",
      columns: "title,owner_name",
    });
    assert.equal(response.status, 200);
    assert.ok(response.headers.get("content-type").includes(charset));
    const bytes = Buffer.from(await response.arrayBuffer());
    if (charset === "utf-16be") bytes.swap16();
    const text = bytes.toString(charset === "utf-8" ? "utf8" : "utf16le");
    assert.equal(text.charCodeAt(0), 0xfeff);
    assert.ok(text.includes('"title";"owner_name"'));
    assert.ok(text.includes("'=FORMULA;"));
    assert.ok(text.includes('""quoted""'));
    assert.ok(!text.includes("\r\n"));
    assert.ok(text.includes("café"));
  }
  const plain = Buffer.from(
    await (await request({ format: "csv", csv_bom: "false" })).arrayBuffer(),
  );
  assert.notEqual(plain.subarray(0, 3).toString("hex"), "efbbbf");
});
test("summary XLSX retains numeric totals, selected order, paper and landscape", async () => {
  const response = await request({
    format: "xlsx",
    output: "summary",
    columns: "group,count,minutes,periods",
    paper: "LETTER",
    orientation: "landscape",
  });
  assert.equal(response.status, 200);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(Buffer.from(await response.arrayBuffer()));
  const sheet = book.getWorksheet("Summary");
  assert.deepEqual(sheet.getRow(1).values.slice(1), [
    "group",
    "count",
    "minutes",
    "periods",
  ]);
  assert.equal(sheet.pageSetup.orientation, "landscape");
  assert.equal(sheet.pageSetup.paperSize, 1);
  assert.equal(typeof sheet.getRow(2).getCell(2).value, "number");
});
test("printable HTML escapes content and PDF applies selected presentation", async () => {
  const html = await (
    await request({
      format: "html",
      paper: "A3",
      orientation: "landscape",
      columns: "title,timezone,fields.project",
    })
  ).text();
  assert.ok(html.includes("@page{size:A3 landscape"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(!html.includes("<script>alert"));
  assert.ok(html.includes('scope="col"'));
  assert.ok(html.includes("Apollo"));
  const calls = [],
    original = PDFDocument.prototype.text;
  PDFDocument.prototype.text = function (value, ...args) {
    calls.push([String(value), this.page.width, this.page.height]);
    return original.call(this, value, ...args);
  };
  try {
    const response = await request({
      format: "pdf",
      output: "summary",
      paper: "LETTER",
      orientation: "landscape",
    });
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.equal(bytes.subarray(0, 4).toString(), "%PDF");
    assert.ok(calls.some(([text]) => text.includes("minutes: 900")));
    assert.ok(
      calls.every(([, width, height]) => width === 792 && height === 612),
    );
  } finally {
    PDFDocument.prototype.text = original;
  }
});
test("unsupported selectors, internal fields, invalid locale and summary calendar exports fail explicitly", async () => {
  for (const extras of [
    { sortby: "sql" },
    { sumby: "secret" },
    { columns: "title,__registration" },
    { columns: "fields.__registration" },
    { fields: '{"__hidden":"x"}' },
    { types: "{}" },
    { private: "1" },
    { csv_charset: "latin1" },
    { csv_separator: "=foo" },
    { paper: "custom" },
    { orientation: "sideways" },
    { output: "summary", format: "ical" },
    { locale: "not_a_locale" },
  ])
    assert.equal((await request(extras)).status, 400, JSON.stringify(extras));
});
test("direct reports never include unauthorised rooms; group removal takes effect for every format and summary", async () => {
  assert.equal((await data({}, outsider)).rows.length, 0);
  await query("DELETE FROM user_groups WHERE user_id=? AND group_id=?", [
    reader.id,
    group,
  ]);
  for (const format of ["json", "csv", "xlsx", "html", "pdf", "ical"]) {
    const response = await request({ format }, reader);
    assert.equal(response.status, 200);
    if (format === "json") {
      const body = (await response.json()).data;
      assert.equal(body.rows.length, 0);
      assert.equal(body.grouped_summary.groups.length, 0);
    } else if (format === "xlsx") {
      const book = new ExcelJS.Workbook();
      await book.xlsx.load(Buffer.from(await response.arrayBuffer()));
      assert.equal(book.getWorksheet("Bookings").rowCount, 1);
    } else {
      const bytes = Buffer.from(await response.arrayBuffer());
      assert.ok(!bytes.includes(Buffer.from("Clock One")));
      assert.ok(!bytes.includes(Buffer.from("Busy")));
      assert.ok(!bytes.includes(Buffer.from("BEGIN:VEVENT")));
    }
  }
});
test("summary clipping uses actual elapsed UTC time across a DST transition", () => {
  const units = reports.clippedUnits(
    { start: "2030-03-10T05:00:00Z", end: "2030-03-11T04:00:00Z" },
    {
      start: Date.parse("2030-03-10T05:00:00Z"),
      end: Date.parse("2030-03-11T04:00:00Z"),
    },
  );
  assert.deepEqual(units, { minutes: 23 * 60, periods: 0 });
});
