const express = require("express");
const ExcelJS = require("exceljs");
const PDFDocument = require("pdfkit");
const { DateTime } = require("luxon");
const s = require("./service");
const router = express.Router();
const escapeICS = (value) =>
  String(value || "")
    .replace(/\\/g, "\\\\")
    .replace(/[\r\n]+/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
const stamp = (iso) => iso.replace(/[-:]/g, "").replace(/\.\d{3}/, "");
function foldLine(line) {
  const parts = [];
  let current = "",
    bytes = 0;
  for (const character of line) {
    const size = Buffer.byteLength(character);
    if (bytes + size > 75) {
      parts.push(current);
      current = " ";
      bytes = 1;
    }
    current += character;
    bytes += size;
  }
  parts.push(current);
  return parts.join("\r\n");
}
function ical(rows) {
  if (rows.some((row) => row.period_mode === "untimed"))
    throw new s.BookingError(
      400,
      "Define clock times for named periods before exporting an iCalendar",
    );
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//CompanyIntranet//Boardroom//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
  ];
  for (const row of rows) {
    for (const event of row._calendar_intervals || [
      {
        start: row.period_clock_start || row.start,
        end: row.period_clock_end || row.end,
      },
    ])
      lines.push(
        "BEGIN:VEVENT",
        `UID:${row.id}${event.key ? ".p" + event.key : ""}@company-intranet`,
        `DTSTAMP:${stamp(new Date().toISOString())}`,
        `DTSTART:${stamp(event.start)}`,
        `DTEND:${stamp(event.end)}`,
        `SUMMARY:${escapeICS(row.title)}`,
        `LOCATION:${escapeICS(row.room_name)}`,
        `DESCRIPTION:${escapeICS(row.notes)}`,
        `CLASS:${row.private ? "PRIVATE" : "PUBLIC"}`,
        `STATUS:${["cancelled", "rejected"].includes(row.status) ? "CANCELLED" : row.status === "pending" || row.confirmed === false ? "TENTATIVE" : "CONFIRMED"}`,
        `SEQUENCE:${row.revision}`,
        ...(row.type ? [`X-MRBS-TYPE:${escapeICS(row.type)}`] : []),
        ...Object.entries(row.fields || {}).filter(([key]) => /^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(key)).map(([key, value]) =>
          `X-MRBS-${key.toUpperCase().replace(/_/g, "-")}:${escapeICS(value)}`),
        "END:VEVENT",
      );
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}
const report = require("./report-options");
const reportTable = require("./report-table");
async function calendarRows(conn, user, query) {
  const rows = await s.listBookings(conn, user, query),
    rooms = new Map();
  for (const row of rows) {
    if (!row.period_mode) continue;
    if (!rooms.has(row.room_id))
      rooms.set(row.room_id, await s.room(conn, row.room_id));
    try {
      row._calendar_intervals = require("./periods").calendarIntervals(
        rooms.get(row.room_id),
        Date.parse(row.start),
        Date.parse(row.end),
      );
    } catch (error) {
      throw new s.BookingError(400, error.message);
    }
  }
  return rows;
}
const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
router.get("/reports", async (req, res, next) => {
  try {
    const config = report.options(req.query);
    const table = reportTable.options(req.query, config);
    const data = await s.transaction(async (conn) => {
      const rows = await (
        config.format === "ical" ? calendarRows : s.listBookings
      )(conn, req.user, { include_history: "true", ...req.query });
      const rooms = new Map();
      for (const row of rows)
        if (row.period_mode && !rooms.has(row.room_id))
          rooms.set(row.room_id, await s.room(conn, row.room_id));
      return reportTable.apply(
        report.prepare(rows, config, req.query, rooms),
        table,
        config,
      );
    });
    if (table) config.columns = table.columns;
    return await renderReport(res, config, data);
  } catch (error) {
    next(error);
  }
});
module.exports = router;
module.exports.ical = ical;
module.exports.calendarRows = calendarRows;

async function renderReport(res, config, data, { title = "Boardroom booking report", filename = "boardroom-report", columnLabels } = {}) {
  if (columnLabels) config = { ...config, columnLabels };
  const heading = (key) => config.columnLabels?.[key] ?? key;
  const { rows, summary, grouped_summary, exportRows } = data;
  if (config.format === "json")
    return res.json({
      success: true,
      data: {
        rows,
        summary,
        grouped_summary,
        presentation: {
          output: config.output,
          sortby: config.sortby,
          sumby: config.sumby,
          columns: config.columns,
        },
        report_rows: exportRows,
        ...(data.table ? { table: data.table } : {}),
      },
    });
  res.set(
    "Content-Disposition",
    `attachment; filename="${filename}.${config.format === "ical" ? "ics" : config.format}"`,
  );
  if (config.format === "ical")
    return res.type("text/calendar").send(ical(rows));
  if (config.format === "csv")
    return res
      .set("Content-Type", `text/csv; charset=${config.charset}`)
      .send(report.csv(exportRows, config));
  if (config.format === "xlsx") {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet(
      config.output === "summary" ? "Summary" : "Bookings",
    );
    sheet.pageSetup = {
      paperSize: { A3: 8, A4: 9, LETTER: 1, LEGAL: 5 }[config.paper],
      orientation: config.orientation,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    };
    sheet.columns = config.columns.map((key) => ({
      header: heading(key),
      key,
      width: key === "title" || key === "group" ? 40 : 25,
    }));
    for (const row of exportRows)
      sheet.addRow(
        Object.fromEntries(
          config.columns.map((key) => [key, report.cell(row, key)]),
        ),
      );
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: config.columns.length },
    };
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    res.type(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    await workbook.xlsx.write(res);
    return res.end();
  }
  if (config.format === "pdf") {
    res.type("application/pdf");
    const doc = new PDFDocument({
      margin: 40,
      size: config.paper,
      layout: config.orientation,
    });
    doc.pipe(res);
    doc.fontSize(20).text(title);
    doc
      .fontSize(10)
      .text(
        config.output === "summary"
          ? `Summary by ${config.sumby}. Minutes and named periods are separate units.`
          : "Detailed reservations. Dates use each area's timezone.",
      );
    for (const row of exportRows) {
      doc.fontSize(10);
      const lines = config.columns.map(
        (key) => `${heading(key)}: ${String(report.cell(row, key))}`,
      );
      const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
      const height = doc.heightOfString(lines.join("\n"), { width });
      const bottom = doc.page.height - doc.page.margins.bottom;
      // Keep an ordinary reservation together. A description taller than a
      // whole page must still flow naturally instead of creating blank pages.
      if (
        height <= bottom - doc.page.margins.top &&
        doc.y + doc.currentLineHeight(true) + height > bottom
      )
        doc.addPage();
      else doc.moveDown();
      for (const line of lines) doc.text(line, { width });
    }
    doc.end();
    return;
  }
  return res
    .type("text/html")
    .send(
      '<!doctype html><html lang="' +
        esc(config.locale) +
        '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(title) + '</title><style>@page{size:' +
        config.paper +
        " " +
        config.orientation +
        ";margin:15mm}body{font:14px system-ui,sans-serif;color:#17202a;margin:24px}table{border-collapse:collapse;width:100%}caption{text-align:left;font-weight:600;padding:12px 0}th,td{text-align:left;vertical-align:top;border:1px solid #aab2bd;padding:8px;overflow-wrap:anywhere}thead{display:table-header-group}tr{break-inside:avoid}th{background:#edf0f3}@media screen{.scroll{overflow:auto}}@media print{button{display:none}}</style></head><body><h1>" + esc(title) + "</h1><p>" +
        (config.output === "summary"
          ? "Summary by " +
            esc(config.sumby) +
            ". Minutes and named periods are separate units."
          : "Detailed reservations. Dates use each area�s timezone.") +
        '</p><button onclick="window.print()">Print report</button><div class="scroll"><table><caption>' +
        (config.output === "summary"
          ? "Grouped booking counts and reserved units"
          : "Permitted reservations") +
        "</caption><thead><tr>" +
        config.columns
          .map((key) => '<th scope="col">' + esc(heading(key)) + "</th>")
          .join("") +
        "</tr></thead><tbody>" +
        exportRows
          .map(
            (row) =>
              "<tr>" +
              config.columns
                .map((key) => "<td>" + esc(report.cell(row, key)) + "</td>")
                .join("") +
              "</tr>",
          )
          .join("") +
        "</tbody></table></div></body></html>",
    );
}
module.exports.renderReport = renderReport;
