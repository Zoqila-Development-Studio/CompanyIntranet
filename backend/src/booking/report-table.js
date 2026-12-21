// Generated search/sort core from src/lib/booking-report-table.ts.
// Regenerate/check with scripts/review/sync-report-table.mjs; no TypeScript runtime needed.
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.reportCell = exports.reportPageSizes = void 0;
exports.reportSearchTerms = reportSearchTerms;
exports.reportTableRows = reportTableRows;
exports.reportPageSizes = [10, 25, 50, 100, -1];
const reportCell = (row, column) => column.startsWith("fields.")
    ? row.fields &&
        Object.prototype.hasOwnProperty.call(row.fields, column.slice(7))
        ? ((row.field_report_labels || row.fields)[column.slice(7)] ?? "")
        : ""
    : (row[column] ?? "");
exports.reportCell = reportCell;
const normalize = (value) => String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
/** Literal source-style smart terms: any order, phrases and !exclusions. */
function reportSearchTerms(search) {
    return (normalize(search).match(/!?["\u201c][^"\u201d]+["\u201d]|[^ ]+/g) || [])
        .map((term) => {
        const negative = term.startsWith("!");
        if (negative)
            term = term.slice(1);
        term = term
            .replace(/^"(.*)"$/, "$1")
            .replace(/^\u201c(.*)\u201d$/, "$1")
            .replace(/"/g, "");
        return { term, negative };
    })
        .filter((value) => (value.negative ? value.term.length > 1 : !!value.term));
}
function reportTableRows(rows, originalColumns, search, order, locale = "en-ZA") {
    const terms = reportSearchTerms(search);
    const collator = new Intl.Collator(locale);
    const numeric = new Set([
        "duration_minutes",
        "period_count",
        "private",
        "confirmed",
    ]);
    for (const column of originalColumns) {
        if ([
            "title",
            "area_name",
            "room_name",
            "notes",
            "owner_name",
            "owner_email",
        ].includes(column))
            continue;
        const values = rows
            .map((row) => (0, exports.reportCell)(row, column))
            .filter((value) => value !== "");
        if (values.length &&
            values.every((value) => typeof value === "number" ||
                typeof value === "boolean" ||
                /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(String(value))))
            numeric.add(column);
    }
    const value = (row, column) => {
        if (["start", "local_start"].includes(column))
            return Date.parse(row.start) || 0;
        if (["end", "local_end"].includes(column))
            return Date.parse(row.end) || 0;
        return (0, exports.reportCell)(row, column);
    };
    return rows
        .map((row, index) => ({ row, index }))
        .filter(({ row }) => {
        const text = originalColumns
            .map((column) => normalize((0, exports.reportCell)(row, column)).replace(/[\r\n\u2028]/g, ""))
            .join("  ");
        return terms.every(({ term, negative }) => negative ? !text.includes(term) : text.includes(term));
    })
        .sort((a, b) => {
        for (const item of order) {
            const av = value(a.row, item.column), bv = value(b.row, item.column);
            const number = numeric.has(item.column) ||
                ["start", "end", "local_start", "local_end"].includes(item.column);
            const difference = number
                ? (av === "" ? -Infinity : Number(av)) -
                    (bv === "" ? -Infinity : Number(bv))
                : collator.compare(String(av), String(bv));
            if (difference)
                return item.direction === "desc" ? -difference : difference;
        }
        return a.index - b.index;
    })
        .map((value) => value.row);
}
// Backend validation and post-redaction projection.
class ReportTableError extends Error {
  constructor(message) { super(message); this.status = 400; }
}
const fail = message => { throw new ReportTableError(message); };
function tableOptions(query, config) {
  const keys = Object.keys(query).filter(key => key.startsWith("table_"));
  if (!keys.length) return null;
  if (keys.some(key => !["table_search", "table_order", "table_columns"].includes(key))) fail("Invalid report table option");
  if (config.output !== "detail") fail("Table controls require a detailed report");
  if (config.format === "ical") fail("Table presentation does not apply to iCalendar");
  const text = (key, fallback, maximum) => {
    const value = query[key] ?? fallback;
    if (typeof value !== "string" || value.length > maximum) fail("Invalid report " + key);
    return value;
  };
  const search = text("table_search", "", 2000);
  const columns = text("table_columns", config.columns.join(","), 5000).split(",");
  if (!columns.length || columns.length > 64 || new Set(columns).size !== columns.length || columns.some(column => !config.columns.includes(column))) fail("Invalid report table columns");
  let order;
  try { order = JSON.parse(text("table_order", "[]", 12000)); } catch { fail("Invalid report table order"); }
  if (!Array.isArray(order) || order.length > 64 || new Set(order.map(value => value?.column)).size !== order.length || order.some(value => !value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some(key => !["column","direction"].includes(key)) || !config.columns.includes(value.column) || !["asc","desc"].includes(value.direction))) fail("Invalid report table order");
  return { search, columns, order, originalColumns: [...config.columns] };
}
function applyTable(data, table, config) {
  if (!table) return data;
  const matching = exports.reportTableRows(data.exportRows, table.originalColumns, table.search, table.order, config.locale);
  const rows = matching.map(row => {
    const value = Object.create(null);
    for (const column of table.columns) {
      if (column.startsWith("fields.")) {
        value.fields ??= Object.create(null);
        value.fields[column.slice(7)] = exports.reportCell(row, column);
      } else value[column] = exports.reportCell(row, column);
    }
    return value;
  });
  return { ...data, rows, exportRows: rows, table: { originalCount: data.rows.length, matchingCount: rows.length, columns: table.columns } };
}
exports.options = tableOptions;
exports.apply = applyTable;
