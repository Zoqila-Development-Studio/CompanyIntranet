const { DateTime } = require("luxon");

// Only public, already-redacted reservation fields enter this report pipeline.
// Filtering a raw reservation before redaction would create a private search oracle.
const detailColumns = [
  "room_name",
  "area_name",
  "local_start",
  "local_end",
  "period_start",
  "period_end",
  "period_count",
  "period_mode",
  "period_clock_start",
  "period_clock_end",
  "timezone",
  "start",
  "end",
  "title",
  "type",
  "status",
  "owner_id",
  "owner_name",
  "owner_email",
  "notes",
  "private",
  "confirmed",
  "duration_minutes",
];
const summaryColumns = [
  "group",
  "room_name",
  "area_name",
  "count",
  "minutes",
  "periods",
];
class ReportOptionsError extends Error {
  constructor(message) {
    super(message);
    this.status = 400;
  }
}
const fail = (message) => {
  throw new ReportOptionsError(message);
};
function text(query, key, fallback = "") {
  const value = query[key] ?? fallback;
  if (typeof value !== "string" || value.length > 2000)
    fail(`Invalid report ${key}`);
  return value;
}
function choice(query, key, choices, fallback) {
  const value = text(query, key, fallback);
  if (!choices.includes(value)) fail(`Invalid report ${key}`);
  return value;
}
function options(query) {
  const value = {
    output: choice(query, "output", ["detail", "summary"], "detail"),
    sortby: choice(query, "sortby", ["room", "start"], "room"),
    sumby: choice(query, "sumby", ["title", "creator", "type"], "title"),
    format: choice(
      query,
      "format",
      ["json", "ical", "csv", "xlsx", "pdf", "html"],
      "json",
    ),
    charset: choice(
      query,
      "csv_charset",
      ["utf-8", "utf-16le", "utf-16be"],
      "utf-8",
    ),
    separator: choice(query, "csv_separator", [",", ";", "\t", "|"], ","),
    rowSeparator: choice(query, "csv_rows", ["crlf", "lf", "cr"], "lf"),
    bom: choice(query, "csv_bom", ["true", "false"], "false") === "true",
    paper: choice(query, "paper", ["A3", "A4", "LETTER", "LEGAL"], "A4"),
    orientation: choice(
      query,
      "orientation",
      ["portrait", "landscape"],
      "portrait",
    ),
    locale: text(query, "locale", "en-ZA"),
    filters: {},
  };
  choice(
    query,
    "status",
    ["", "approved", "pending", "cancelled", "rejected"],
    "",
  );
  try {
    new Intl.DateTimeFormat(value.locale);
  } catch {
    fail("Invalid report locale");
  }
  for (const key of [
    "title",
    "notes",
    "creator",
    "area_name",
    "room_name",
    "type",
  ])
    value.filters[key] = text(query, key);
  for (const key of ["private", "confirmed", "approved"])
    value.filters[key] = choice(query, key, ["", "true", "false"], "");
  let types;
  try {
    types = JSON.parse(text(query, "types", "[]"));
  } catch {
    fail("Invalid report booking types");
  }
  if (
    !Array.isArray(types) ||
    types.length > 50 ||
    types.some((type) => typeof type !== "string" || !type || type.length > 100)
  )
    fail("Invalid report booking types");
  value.types = types;
  let fields = {};
  try {
    fields = JSON.parse(text(query, "fields", "{}"));
  } catch {
    fail("Invalid report custom-field filters");
  }
  if (
    !fields ||
    typeof fields !== "object" ||
    Array.isArray(fields) ||
    Object.keys(fields).length > 32
  )
    fail("Invalid report custom-field filters");
  for (const [key, filter] of Object.entries(fields)) {
    if (
      !/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(key) ||
      typeof filter !== "string" ||
      filter.length > 500
    )
      fail("Invalid report custom-field filter");
  }
  value.fields = fields;
  const defaults = value.output === "summary" ? summaryColumns : detailColumns;
  const selected =
    query.columns === undefined ? defaults : text(query, "columns").split(",");
  if (
    !selected.length ||
    selected.length > 64 ||
    new Set(selected).size !== selected.length ||
    selected.some(
      (key) =>
        !defaults.includes(key) &&
        !(
          value.output === "detail" &&
          /^fields\.[A-Za-z][A-Za-z0-9_]{0,63}$/.test(key)
        ),
    )
  )
    fail("Invalid report columns");
  value.columns = selected;
  if (value.output === "summary" && value.format === "ical")
    fail("iCalendar requires a detailed report");
  return value;
}
const contains = (haystack, needle) =>
  String(haystack ?? "")
    .toLocaleLowerCase()
    .includes(needle.toLocaleLowerCase());
function filterRows(rows, config) {
  const f = config.filters;
  return rows.filter((row) => {
    for (const key of ["title", "notes", "area_name", "room_name"])
      if (f[key] && !contains(row[key], f[key])) return false;
    if (f.type && row.type !== f.type) return false;
    if (config.types.length && !config.types.includes(row.type)) return false;
    if (
      f.creator &&
      ![row.owner_id, row.owner_name, row.owner_email].some((value) =>
        contains(value, f.creator),
      )
    )
      return false;
    for (const key of ["private", "confirmed"])
      if (
        f[key] &&
        (row[key] === undefined || !!row[key] !== (f[key] === "true"))
      )
        return false;
    if (f.approved && (row.status === "approved") !== (f.approved === "true"))
      return false;
    for (const [key, filter] of Object.entries(config.fields))
      if (
        filter &&
        (!row.fields ||
          !Object.hasOwn(row.fields, key) ||
          !contains((row.field_search_values || row.fields)[key], filter))
      )
        return false;
    return true;
  });
}
function reportRange(query, timezone) {
  return {
    start: query.start_date
      ? DateTime.fromISO(query.start_date, { zone: timezone })
          .startOf("day")
          .toMillis()
      : query.start
        ? Date.parse(query.start)
        : Date.now() - 86400000,
    end: query.end_date
      ? DateTime.fromISO(query.end_date, { zone: timezone })
          .startOf("day")
          .toMillis()
      : query.end
        ? Date.parse(query.end)
        : Date.now() + 31 * 86400000,
  };
}
function clippedUnits(row, range, room) {
  const start = Math.max(Date.parse(row.start), range.start),
    end = Math.min(Date.parse(row.end), range.end);
  if (end <= start) return { minutes: 0, periods: 0 };
  if (!row.period_mode) return { minutes: (end - start) / 60000, periods: 0 };
  // Count real named units, never the overnight gap between ordinal noon coordinates.
  const periods = require("./periods");
  let total = 0;
  for (
    let day = DateTime.fromMillis(start, { zone: room.timezone }).startOf(
      "day",
    );
    day.toMillis() < end;
    day = day.plus({ days: 1 })
  )
    for (const unit of periods.windows(
      room.policy,
      day.toISODate(),
      room.timezone,
    ))
      total +=
        Math.max(
          0,
          Math.min(end, unit.end.toMillis()) -
            Math.max(start, unit.start.toMillis()),
        ) / 60000;
  return { minutes: 0, periods: total };
}
function prepare(rows, config, query, roomMap = new Map()) {
  const compare = (a, b) =>
    String(a ?? "").localeCompare(String(b ?? ""), config.locale, {
      numeric: true,
    });
  const detail = filterRows(rows, config)
    .map((row) => ({
      ...row,
      local_start: row.period_mode
        ? `${row.period_start_date || ""} ${row.period_start || "Period boundary unavailable"}`
        : DateTime.fromISO(row.start).setZone(row.timezone).toISO(),
      local_end: row.period_mode
        ? `${row.period_end_date || ""} ${row.period_end || "Period boundary unavailable"}`
        : DateTime.fromISO(row.end).setZone(row.timezone).toISO(),
      duration_minutes: row.period_mode
        ? ""
        : (Date.parse(row.end) - Date.parse(row.start)) / 60000,
    }))
    .sort((a, b) => {
      const place = () =>
        compare(a.area_name, b.area_name) || compare(a.room_name, b.room_name);
      return config.sortby === "room"
        ? place() || compare(a.start, b.start) || compare(a.id, b.id)
        : compare(a.start, b.start) || place() || compare(a.id, b.id);
    });
  const summary = Object.create(null),
    groups = new Map(),
    rooms = new Map();
  for (const row of detail) {
    if (["cancelled", "rejected"].includes(row.status)) continue;
    const units = clippedUnits(
      row,
      reportRange(query, row.timezone),
      roomMap.get(row.room_id),
    );
    summary[row.room_id] ??= {
      room_id: row.room_id,
      room_name: row.room_name,
      area_name: row.area_name,
      count: 0,
      minutes: 0,
      periods: 0,
    };
    summary[row.room_id].count++;
    summary[row.room_id].minutes += units.minutes;
    summary[row.room_id].periods += units.periods;
    const label =
      config.sumby === "creator"
        ? row.owner_name || row.owner_email || row.owner_id || "Busy"
        : config.sumby === "type"
          ? row.type || "Busy"
          : row.title;
    const key =
      config.sumby === "creator" ? row.owner_id || "__hidden__" : label;
    if (!groups.has(key))
      groups.set(key, {
        key,
        label,
        cells: Object.create(null),
        count: 0,
        minutes: 0,
        periods: 0,
      });
    const group = groups.get(key);
    group.cells[row.room_id] ??= { count: 0, minutes: 0, periods: 0 };
    for (const metric of ["count", "minutes", "periods"]) {
      const amount = metric === "count" ? 1 : units[metric];
      group.cells[row.room_id][metric] += amount;
      group[metric] += amount;
    }
    rooms.set(row.room_id, {
      id: row.room_id,
      name: row.room_name,
      area_name: row.area_name,
      period_mode: row.period_mode || null,
    });
  }
  const grouped = [...groups.values()].sort(
    (a, b) => compare(a.label, b.label) || compare(a.key, b.key),
  );
  const roomColumns = [...rooms.values()].sort(
    (a, b) => compare(a.area_name, b.area_name) || compare(a.name, b.name),
  );
  const summaryRows = grouped.flatMap((group) =>
    roomColumns.map((room) => ({
      group: group.label,
      room_name: room.name,
      area_name: room.area_name,
      ...(group.cells[room.id] || { count: 0, minutes: 0, periods: 0 }),
    })),
  );
  return {
    rows: detail,
    summary,
    grouped_summary: {
      by: config.sumby,
      rooms: roomColumns,
      groups: grouped,
      totals: Object.values(summary).reduce(
        (acc, row) => {
          for (const k of ["count", "minutes", "periods"]) acc[k] += row[k];
          return acc;
        },
        { count: 0, minutes: 0, periods: 0 },
      ),
    },
    exportRows: config.output === "summary" ? summaryRows : detail,
  };
}
function cell(row, key) {
  return key.startsWith("fields.")
    ? row.fields && Object.hasOwn(row.fields, key.slice(7))
      ? ((row.field_report_labels || row.fields)[key.slice(7)] ?? "")
      : ""
    : (row[key] ?? "");
}
function csvCell(value) {
  let valueText = String(value ?? "");
  if (/^[\s]*[=+@-]|^[\t\r\n]/u.test(valueText)) valueText = "'" + valueText;
  return '"' + valueText.replace(/"/g, '""') + '"';
}
function csv(rows, config) {
  const text = [
    config.columns.map((key) => csvCell(config.columnLabels?.[key] ?? key)).join(config.separator),
    ...rows.map((row) =>
      config.columns
        .map((key) => csvCell(cell(row, key)))
        .join(config.separator),
    ),
  ].join({ crlf: "\r\n", lf: "\n", cr: "\r" }[config.rowSeparator]);
  const bytes = Buffer.from(
    (config.bom ? "\uFEFF" : "") + text,
    config.charset === "utf-8" ? "utf8" : "utf16le",
  );
  if (config.charset === "utf-16be") bytes.swap16();
  return bytes;
}
module.exports = {
  options,
  prepare,
  csv,
  cell,
  detailColumns,
  summaryColumns,
  filterRows,
  clippedUnits,
};
