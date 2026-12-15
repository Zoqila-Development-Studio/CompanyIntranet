const { test, before, after } = require("node:test"),
  assert = require("node:assert/strict"),
  { randomUUID } = require("node:crypto"),
  express = require("express"),
  jwt = require("jsonwebtoken"),
  ExcelJS = require("exceljs"),
  PDFDocument = require("pdfkit");
if (
  !/test|review/.test(process.env.DB_NAME || "") ||
  !["127.0.0.1", "localhost"].includes(process.env.DB_HOST)
)
  throw Error("Use isolated local report-table database");
const { query, pool } = require("../src/database/connection"),
  table = require("../src/booking/report-table"),
  report = require("../src/booking/report-options");
const app = express();
app.use(express.json());
app.use("/api/booking", require("../src/booking/routes").router);
app.use((error, req, res, next) =>
  res
    .status(error.status || 500)
    .json({ success: false, message: error.message }),
);
let server, base, admin, reader, outsider, area, room, otherRoom, group, token;
const columns =
  "title,notes,room_name,local_start,duration_minutes,owner_email,fields.project,fields.hidden";
async function request(extra = {}, actor = admin) {
  return fetch(
    base +
      "/reports?" +
      new URLSearchParams({
        area,
        start_date: "2030-01-07",
        end_date: "2030-01-08",
        columns,
        ...extra,
      }),
    {
      headers: {
        Authorization:
          "Bearer " +
          (actor === reader
            ? token
            : jwt.sign({ userId: actor.id }, process.env.JWT_SECRET)),
      },
    },
  );
}
async function data(extra = {}, actor = admin) {
  const response = await request(extra, actor);
  assert.equal(response.status, 200, await response.clone().text());
  return (await response.json()).data;
}
async function readablePdf(extra, actor) {
  const text = [],
    original = PDFDocument.prototype.text;
  PDFDocument.prototype.text = function (value, ...args) {
    text.push(String(value));
    return original.call(this, value, ...args);
  };
  try {
    const response = await request({ ...extra, format: "pdf" }, actor);
    assert.equal(response.status, 200);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.equal(bytes.subarray(0, 4).toString(), "%PDF");
    return text.join("\n");
  } finally {
    PDFDocument.prototype.text = original;
  }
}
async function entry(
  target,
  title,
  minute,
  notes = "Detailed notes",
  privateValue = false,
) {
  await query(
    "INSERT INTO booking_reservations(id,room_id,owner_id,title,notes,type,private,confirmed,status,start_utc_ms,end_utc_ms,fields)VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
    [
      randomUUID(),
      target,
      admin.id,
      title,
      notes,
      "A",
      privateValue,
      true,
      "approved",
      Date.parse("2030-01-07T08:00Z") + minute * 60000,
      Date.parse("2030-01-07T08:00Z") + (minute + 20) * 60000,
      JSON.stringify({
        project: "Apollo",
        hidden: "Restricted internal field",
      }),
    ],
  );
}
before(async () => {
  const actors = [];
  for (const role of ["admin", "editor", "user"]) {
    const id = randomUUID();
    await query(
      "INSERT INTO users(id,email,name,password,role,status)VALUES(?,?,?,?,?,?)",
      [
        id,
        id + "@example.invalid",
        "Report table " + role,
        "synthetic-local-only",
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
  group = randomUUID();
  await query(
    "INSERT INTO booking_areas(id,name,site,timezone,policy)VALUES(?,?,?,?,?)",
    [
      area,
      "Client report area",
      "Local client review",
      "Africa/Johannesburg",
      "{}",
    ],
  );
  for (const id of [room, otherRoom])
    await query(
      "INSERT INTO booking_rooms(id,area_id,name,equipment,policy,restricted)VALUES(?,?,?,?,?,?)",
      [
        id,
        area,
        id === room ? "Allowed room" : "Forbidden room",
        "[]",
        JSON.stringify({
          customFields: [
            { key: "project", type: "text", required: false, label: "Project" },
            {
              key: "hidden",
              type: "text",
              required: false,
              label: "Hidden",
              hidden: true,
            },
          ],
        }),
        true,
      ],
    );
  await query("INSERT INTO `groups`(id,name)VALUES(?,?)", [
    group,
    "Report table group " + group,
  ]);
  await query("INSERT INTO user_groups(user_id,group_id)VALUES(?,?)", [
    reader.id,
    group,
  ]);
  for (const permission of ["availability", "details"])
    await query(
      "INSERT INTO booking_grants(id,scope_type,scope_id,subject_type,subject_id,permission)VALUES(?,?,?,?,?,?)",
      [randomUUID(), "room", room, "group", group, permission],
    );
  await entry(room, "Team Standup", 0, "Daily sync");
  await entry(room, "Café Review", 20, "Quiet board");
  await entry(room, "Confidential strategy", 40, "Secret private notes", true);
  await entry(otherRoom, "Forbidden booking", 0);
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  base = "http://127.0.0.1:" + server.address().port + "/api/booking";
});
after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (admin)
    for (const actor of [admin, reader, outsider])
      await query("UPDATE users SET status='inactive' WHERE id=?", [actor.id]);
  if (room)
    await query("UPDATE booking_rooms SET restricted=1 WHERE id IN (?,?)", [
      room,
      otherRoom,
    ]);
  await pool.end();
});
test("Reserved-name custom columns and filters require own values rather than inherited functions", () => {
  const missing = { fields: {} },
    provided = {
      fields: { constructor: "Booked constructor", toString: "Explicit text" },
    };
  for (const key of ["constructor", "toString"]) {
    assert.equal(report.cell(missing, "fields." + key), "");
    assert.equal(table.reportCell(missing, "fields." + key), "");
    assert.equal(report.cell(provided, "fields." + key), provided.fields[key]);
    const config = report.options({
      fields: JSON.stringify({ [key]: "function" }),
    });
    assert.equal(report.filterRows([missing], config).length, 0);
    const found = report.options({
      fields: JSON.stringify({ [key]: provided.fields[key] }),
    });
    assert.equal(report.filterRows([provided], found).length, 1);
  }
});
test("Strict table inputs reject unknown/internal columns, duplicate/oversized orders, summary and calendar misuse", () => {
  const config = report.options({ columns });
  assert.equal(table.options({}, config), null);
  for (const values of [
    { table_search: [] },
    { table_search: "x".repeat(2001) },
    { table_unknown: "x" },
    { table_columns: "title,__registration" },
    { table_columns: "title,title" },
    { table_columns: "" },
    { table_columns: "owner_id" },
    { table_order: "not json" },
    { table_order: " ".repeat(12001) },
    { table_order: "{}" },
    { table_order: JSON.stringify([{ column: "title", direction: "DROP" }]) },
    {
      table_order: JSON.stringify([
        { column: "title", direction: "asc", rows: [] },
      ]),
    },
    {
      table_order: JSON.stringify([
        { column: "title", direction: "asc" },
        { column: "title", direction: "desc" },
      ]),
    },
  ])
    assert.throws(
      () => table.options(values, config),
      { status: 400 },
      JSON.stringify(values),
    );
  assert.throws(
    () => table.options({ table_search: "" }, { ...config, output: "summary" }),
    { status: 400 },
  );
  assert.throws(
    () => table.options({ table_search: "" }, { ...config, format: "ical" }),
    { status: 400 },
  );
});
test("No table options preserves form output and original summary, while table rows project only visible fields", async () => {
  const form = await data({}, reader);
  assert.equal(form.rows.length, 3);
  assert.equal(form.table, undefined);
  assert.equal(form.report_rows[0].notes, "Daily sync");
  const filtered = await data(
    { table_search: "Daily", table_columns: "title", table_order: "[]" },
    reader,
  );
  assert.deepEqual(filtered.report_rows, [{ title: "Team Standup" }]);
  assert.deepEqual(filtered.rows, [{ title: "Team Standup" }]);
  assert.equal(filtered.table.originalCount, 3);
  assert.equal(filtered.table.matchingCount, 1);
  assert.equal(filtered.grouped_summary.totals.count, 3);
  assert.equal(
    (await data({ table_search: "Daily", table_columns: "title" }, reader)).rows
      .length,
    1,
  );
});
test("Source smart terms, quoted phrases, literal regex and normalization operate on redacted original columns", async () => {
  for (const [search, count] of [
    ["Standup Team", 1],
    ['"Team Standup"', 1],
    ["“Team Standup”", 1],
    ["!Standup", 2],
    ["Team.*Standup", 0],
    ["!A", 3],
    ["cafe", 1],
  ])
    assert.equal(
      (await data({ table_search: search, table_columns: "title" }, reader))
        .rows.length,
      count,
      search,
    );
  assert.equal(
    (
      await data(
        { table_search: "Restricted internal field", table_columns: "title" },
        reader,
      )
    ).rows.length,
    0,
  );
});
test("Current authorised table output is identical across JSON CSV XLSX PDF and escaped HTML", async () => {
  const extra = {
    table_search: "Team",
    table_columns: "room_name,title",
    table_order: JSON.stringify([{ column: "title", direction: "desc" }]),
  };
  const value = await data(extra, reader);
  assert.deepEqual(Object.keys(value.report_rows[0]), ["room_name", "title"]);
  assert.equal(
    await (await request({ ...extra, format: "csv" }, reader)).text(),
    '"room_name","title"\n"Allowed room","Team Standup"',
  );
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(
    Buffer.from(
      await (
        await request(
          {
            ...extra,
            format: "xlsx",
            paper: "LETTER",
            orientation: "landscape",
          },
          reader,
        )
      ).arrayBuffer(),
    ),
  );
  const sheet = book.getWorksheet("Bookings");
  assert.deepEqual(sheet.getRow(1).values.slice(1), ["room_name", "title"]);
  assert.deepEqual(sheet.getRow(2).values.slice(1), [
    "Allowed room",
    "Team Standup",
  ]);
  assert.equal(sheet.rowCount, 2);
  assert.equal(sheet.pageSetup.paperSize, 1);
  assert.equal(sheet.pageSetup.orientation, "landscape");
  const calls = [],
    original = PDFDocument.prototype.text;
  PDFDocument.prototype.text = function (value, ...args) {
    calls.push(String(value));
    return original.call(this, value, ...args);
  };
  try {
    const pdf = Buffer.from(
      await (await request({ ...extra, format: "pdf" }, reader)).arrayBuffer(),
    );
    assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
    assert.ok(calls.includes("title: Team Standup"));
    assert.ok(
      !calls.some(
        (value) => value.includes("notes:") || value.includes("Confidential"),
      ),
    );
  } finally {
    PDFDocument.prototype.text = original;
  }
  const html = await (
    await request({ ...extra, format: "html" }, reader)
  ).text();
  assert.ok(html.includes("Team Standup"));
  assert.ok(!html.includes("Daily sync") && !html.includes("Confidential"));
});
test("Server table filtering composes with form filters and cannot broaden permitted rooms", async () => {
  assert.equal(
    (await data({ title: "Café", table_search: "Team" }, reader)).rows.length,
    0,
  );
  assert.equal(
    (
      await data(
        { room: otherRoom, table_search: "", table_columns: "title" },
        reader,
      )
    ).rows.length,
    0,
  );
  assert.equal(
    (await data({ table_search: "", table_columns: "title" }, outsider)).rows
      .length,
    0,
  );
});
test("Same JWT detail-grant removal removes private/search/custom oracles in every table format", async () => {
  await query(
    "DELETE FROM booking_grants WHERE scope_id=? AND subject_id=? AND permission='details'",
    [room, group],
  );
  for (const search of [
    "Confidential",
    "Secret private notes",
    "Apollo",
    "Restricted internal field",
    admin.id,
  ])
    assert.equal(
      (await data({ table_search: search, table_columns: "title" }, reader))
        .rows.length,
      0,
      search,
    );
  for (const format of ["json", "csv", "xlsx", "pdf", "html"]) {
    if (format === "pdf") {
      const text = await readablePdf(
        {
          table_search: "",
          table_columns: "title,owner_email,notes,fields.project",
          table_order: "[]",
        },
        reader,
      );
      assert.ok(text.includes("title: Busy"));
      assert.ok(
        !text.includes("Confidential") &&
          !text.includes("Secret private notes") &&
          !text.includes(admin.id) &&
          !text.includes("Apollo"),
      );
      continue;
    }
    const response = await request(
      {
        format,
        table_search: "",
        table_columns: "title,owner_email,notes,fields.project",
        table_order: "[]",
      },
      reader,
    );
    assert.equal(response.status, 200);
    if (format === "json") {
      const result = (await response.json()).data;
      assert.equal(result.rows.length, 3);
      assert.ok(
        result.rows.every(
          (row) =>
            row.title === "Busy" &&
            row.notes === "" &&
            row.owner_email === "" &&
            row.fields.project === "",
        ),
      );
    } else if (format === "xlsx") {
      const book = new ExcelJS.Workbook();
      await book.xlsx.load(Buffer.from(await response.arrayBuffer()));
      const rows = book.getWorksheet("Bookings").getSheetValues();
      assert.ok(!JSON.stringify(rows).includes("Confidential"));
      assert.ok(JSON.stringify(rows).includes("Busy"));
    } else {
      const text = await response.text();
      assert.ok(text.includes("Busy"));
      assert.ok(
        !text.includes("Confidential") &&
          !text.includes("Secret private notes") &&
          !text.includes(admin.id),
      );
    }
  }
});
test("Same JWT group removal removes records before search/order/projection in all formats", async () => {
  await query("DELETE FROM user_groups WHERE user_id=? AND group_id=?", [
    reader.id,
    group,
  ]);
  for (const format of ["json", "csv", "xlsx", "pdf", "html"]) {
    if (format === "pdf") {
      const text = await readablePdf(
        { table_search: "", table_columns: "title", table_order: "[]" },
        reader,
      );
      assert.ok(
        !text.includes("title: Busy") && !text.includes("Confidential"),
      );
      continue;
    }
    const response = await request(
      {
        format,
        table_search: "",
        table_columns: "title",
        table_order: '[{"column":"title","direction":"asc"}]',
      },
      reader,
    );
    assert.equal(response.status, 200);
    if (format === "json") {
      const result = (await response.json()).data;
      assert.equal(result.rows.length, 0);
      assert.equal(result.table.matchingCount, 0);
    } else if (format === "xlsx") {
      const book = new ExcelJS.Workbook();
      await book.xlsx.load(Buffer.from(await response.arrayBuffer()));
      assert.equal(book.getWorksheet("Bookings").rowCount, 1);
    } else {
      const body = Buffer.from(await response.arrayBuffer());
      assert.ok(
        !body.includes(Buffer.from("Busy")) &&
          !body.includes(Buffer.from("Confidential")),
      );
    }
  }
});
