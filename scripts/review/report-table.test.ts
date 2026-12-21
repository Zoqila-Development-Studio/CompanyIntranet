import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import {
  defaultReportTable,
  moveReportColumn,
  readReportLayout,
  reportClipboard,
  reportCell,
  reportLayoutKey,
  reportPrintDocument,
  reportTableQuery,
  reportTableRows,
  serializeReportLayout,
  toggleReportOrder,
} from "../../src/lib/booking-report-table.ts";
const require = createRequire(
  new URL("../../backend/package.json", import.meta.url),
);
const server = require("./src/booking/report-table.js");
const rows = [
  {
    id: "a",
    title: "Team Standup",
    notes: "Daily sync",
    start: "2030-01-01T08:00:00Z",
    duration_minutes: 20,
    room_name: "Room 2",
    fields: { amount: 20 },
  },
  {
    id: "b",
    title: "Café Review",
    notes: "Quiet board",
    start: "2030-01-01T07:00:00Z",
    duration_minutes: 5,
    room_name: "Room 10",
    fields: { amount: 5 },
  },
  {
    id: "c",
    title: "Busy",
    start: "2030-01-01T09:00:00Z",
    duration_minutes: 60,
    room_name: "Room 2",
    fields: {},
  },
  {
    id: "d",
    title: "=1+1 <script>alert(1)</script>",
    notes: "Literal Team.*Standup",
    start: "2030-01-01T08:00:00Z",
    duration_minutes: 20,
    room_name: "Room 2",
    fields: { amount: 20 },
  },
];
const columns = [
  "title",
  "notes",
  "room_name",
  "local_start",
  "duration_minutes",
  "fields.amount",
];
const ids = (values: typeof rows) => values.map((row) => row.id);
test("Backend generated model stays identical to the canonical frontend source", () => {
  execFileSync(process.execPath, [
    "scripts/review/sync-report-table.mjs",
    "--check",
  ]);
});
test("Missing reserved-name custom fields remain blank while explicit values remain searchable and exportable", () => {
  const missing = { fields: {} };
  const provided = {
    fields: { constructor: "Room constructor", toString: "Typed value" },
  };
  for (const key of ["constructor", "toString"]) {
    assert.equal(reportCell(missing, "fields." + key), "");
    assert.equal(server.reportCell(missing, "fields." + key), "");
    assert.equal(reportCell(provided, "fields." + key), provided.fields[key]);
    assert.equal(
      server.reportCell(provided, "fields." + key),
      provided.fields[key],
    );
  }
  assert.equal(
    reportTableRows([missing], ["fields.constructor"], "function", []).length,
    0,
  );
  assert.equal(
    reportTableRows([provided], ["fields.constructor"], "Room constructor", [])
      .length,
    1,
  );
});
test("Smart search matches the six actual source cases and hidden original columns", () => {
  for (const [search, expected] of [
    ["Standup Team", ["a", "d"]],
    ['"Team Standup"', ["a"]],
    ["“Team Standup”", ["a"]],
    ["!Standup", ["b", "c"]],
    ["Team.*Standup", ["d"]],
    ["!A", ["a", "b", "c", "d"]],
    ["Daily sync", ["a"]],
    ["Quiet !Standup", ["b"]],
  ] as [string, string[]][]) {
    assert.deepEqual(
      ids(reportTableRows(rows, columns, search, [])),
      expected,
      search,
    );
    assert.deepEqual(
      server.reportTableRows(rows, columns, search, []),
      reportTableRows(rows, columns, search, []),
    );
  }
});
test("Normalization, literal syntax, empty negatives and quoted exclusions agree across runtimes", () => {
  for (const search of [
    "CAFE",
    "café",
    "!",
    "!x",
    '!"Daily sync"',
    "![script]",
    "(.*)",
    "!Café",
    "“Quiet board”",
  ]) {
    assert.deepEqual(
      server.reportTableRows(rows, columns, search, []),
      reportTableRows(rows, columns, search, []),
      search,
    );
  }
  assert.deepEqual(ids(reportTableRows(rows, columns, "cafe", [])), ["b"]);
  assert.deepEqual(
    ids(reportTableRows(rows, columns, "Secret organiser", [])),
    [],
  );
});
test("String collator, numeric/custom fields, UTC time and stable multisort match server results", () => {
  for (const order of [
    [{ column: "room_name", direction: "asc" }],
    [{ column: "duration_minutes", direction: "desc" }],
    [{ column: "fields.amount", direction: "asc" }],
    [{ column: "local_start", direction: "asc" }],
    [
      { column: "room_name", direction: "asc" },
      { column: "local_start", direction: "desc" },
    ],
  ] as any[]) {
    assert.deepEqual(
      server.reportTableRows(rows, columns, "", order, "en-ZA"),
      reportTableRows(rows, columns, "", order, "en-ZA"),
    );
  }
  assert.deepEqual(
    ids(
      reportTableRows(rows, columns, "", [
        { column: "duration_minutes", direction: "asc" },
      ]),
    ),
    ["b", "a", "d", "c"],
  );
  assert.deepEqual(
    ids(
      reportTableRows(rows, columns, "", [
        { column: "local_start", direction: "asc" },
      ]),
    ),
    ["b", "a", "d", "c"],
  );
});
test("Sort cycles asc/desc/unsorted with optional stable multi-column ordering", () => {
  let order = toggleReportOrder([], "title", false);
  assert.deepEqual(order, [{ column: "title", direction: "asc" }]);
  order = toggleReportOrder(order, "title", false);
  assert.equal(order[0].direction, "desc");
  assert.deepEqual(toggleReportOrder(order, "title", false), []);
  order = toggleReportOrder(
    toggleReportOrder([], "room_name", false),
    "title",
    true,
  );
  assert.deepEqual(
    order.map((value) => value.column),
    ["room_name", "title"],
  );
  assert.deepEqual(toggleReportOrder(order, "title", true), [
    { column: "room_name", direction: "asc" },
    { column: "title", direction: "desc" },
  ]);
});
test("Column movement preserves IDs and rejects outside/drop values", () => {
  assert.deepEqual(moveReportColumn(columns, "title", "room_name"), [
    "notes",
    "room_name",
    "title",
    "local_start",
    "duration_minutes",
    "fields.amount",
  ]);
  assert.equal(moveReportColumn(columns, "__proto__", "title"), columns);
});
test("Optional owner preferences contain only layout; malformed and revoked columns cannot supply data", () => {
  const state = defaultReportTable(columns, "room");
  state.pageSize = 10;
  state.visible = ["title", "notes"];
  const serialized = serializeReportLayout(
    { ...state, rows, search: "Private title", token: "secret" } as any,
    "room",
  );
  assert.ok(
    !serialized.includes("Private title") &&
      !serialized.includes("secret") &&
      !serialized.includes("Team Standup"),
  );
  assert.deepEqual(readReportLayout(serialized, columns, "room"), state);
  assert.equal(readReportLayout("{invalid", columns, "room"), null);
  assert.equal(readReportLayout('{"version":0}', columns, "room"), null);
  const reduced = readReportLayout(serialized, ["title", "room_name"], "start");
  assert.deepEqual(reduced.visible, ["title"]);
  assert.ok(!reduced.columns.includes("notes"));
  assert.deepEqual(reduced.order, [{ column: "room_name", direction: "asc" }]);
  assert.notEqual(reportLayoutKey("user-a"), reportLayoutKey("user-b"));
});
test("Table export parameters preserve original form scope while sending all matching-page presentation", () => {
  const state = defaultReportTable(columns, "room");
  state.columns = moveReportColumn(columns, "notes", "title");
  state.visible = ["notes", "title"];
  const base = new URLSearchParams({
    room: "restricted",
    title: "approved form filter",
    columns: columns.join(","),
  });
  const query = reportTableQuery(base, state, "Daily !cancelled");
  assert.equal(query.get("room"), "restricted");
  assert.equal(query.get("title"), "approved form filter");
  assert.equal(query.get("columns"), columns.join(","));
  assert.equal(query.get("table_columns"), "notes,title");
  assert.equal(query.get("table_search"), "Daily !cancelled");
  assert.equal(query.has("rows"), false);
});
test("Copy protects formula cells and Print escapes stored markup in visible columns only", () => {
  const copy = reportClipboard([rows[3]], ["title"]);
  assert.ok(copy.includes("'=1+1"));
  const print = reportPrintDocument([rows[3]], ["title"]);
  assert.ok(print.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.ok(!print.includes("<script>alert"));
  assert.ok(!print.includes("Literal Team.*Standup"));
});

test("Search export headings and print title are optional, escaped and leave report defaults intact", () => {
  const labels = { title: "Brief description", local_start: "Start time" };
  assert.equal(reportClipboard([], ["title", "local_start"], labels), "Brief description\tStart time");
  assert.equal(reportClipboard([], ["title"], { title: "=Heading" }), "'=Heading");
  const search = reportPrintDocument([rows[3]], ["title"], { title: "Search <preview>", labels });
  assert.ok(search.includes("<title>Search &lt;preview&gt;</title>"));
  assert.ok(search.includes('<th scope="col">Brief description</th>'));
  assert.ok(!search.includes("<script>alert"));
  const report = reportPrintDocument([], ["local_start"]);
  assert.ok(report.includes("<title>Boardroom report</title>"));
  assert.ok(report.includes("<h1>Boardroom booking report</h1>"));
  assert.ok(report.includes('>Print report</button>'));
  assert.equal(reportClipboard([], ["local_start"]), "local_start");
});
