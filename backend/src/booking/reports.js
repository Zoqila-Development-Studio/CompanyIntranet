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
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//CompanyIntranet//Boardroom//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
  ];
  for (const row of rows)
    lines.push(
      "BEGIN:VEVENT",
      `UID:${row.id}@company-intranet`,
      `DTSTAMP:${stamp(new Date().toISOString())}`,
      `DTSTART:${stamp(row.start)}`,
      `DTEND:${stamp(row.end)}`,
      `SUMMARY:${escapeICS(row.title)}`,
      `LOCATION:${escapeICS(row.room_name)}`,
      `DESCRIPTION:${escapeICS(row.notes)}`,
      `CLASS:${row.private ? "PRIVATE" : "PUBLIC"}`,
      `STATUS:${["cancelled", "rejected"].includes(row.status) ? "CANCELLED" : row.status === "pending" || row.confirmed === false ? "TENTATIVE" : "CONFIRMED"}`,
      `SEQUENCE:${row.revision}`,
      "END:VEVENT",
    );
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}
const columns = [
  "room_name",
  "area_name",
  "local_start",
  "local_end",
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
];
const csvCell = (value) => {
  let text = String(value ?? "");
  if (/^[\s]*[=+@-]|^[\t\r\n]/u.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
};
router.get("/reports", async (req, res, next) => {
  try {
    const rows = await s.transaction((conn) =>
      s.listBookings(conn, req.user, { include_history: "true", ...req.query }),
    );
    const locale = String(req.query.locale || "en-ZA");
    try {
      new Intl.DateTimeFormat(locale);
    } catch {
      throw new s.BookingError(400, "Invalid report locale");
    }
    for (const row of rows) {
      row.local_start = DateTime.fromISO(row.start)
        .setZone(row.timezone)
        .toISO();
      row.local_end = DateTime.fromISO(row.end).setZone(row.timezone).toISO();
    }
    const summary = Object.create(null);
    for (const row of rows) {
      if (["cancelled", "rejected"].includes(row.status)) continue;
      const key = row.room_id;
      summary[key] ??= {
        room_id: row.room_id,
        room_name: row.room_name,
        area_name: row.area_name,
        count: 0,
        minutes: 0,
      };
      summary[key].count++;
      summary[key].minutes +=
        (Date.parse(row.end) - Date.parse(row.start)) / 60000;
    }
    const format = req.query.format || "json";
    if (!["json", "ical", "csv", "xlsx", "pdf", "html"].includes(format))
      throw new s.BookingError(400, "Unsupported report format");
    if (format === "json")
      return res.json({ success: true, data: { rows, summary } });
    res.set(
      "Content-Disposition",
      `attachment; filename="boardroom-report.${format === "ical" ? "ics" : format}"`,
    );
    if (format === "ical") return res.type("text/calendar").send(ical(rows));
    if (format === "csv")
      return res
        .type("text/csv")
        .send(
          "\uFEFF" +
            [
              columns.map(csvCell).join(","),
              ...rows.map((row) =>
                columns.map((k) => csvCell(row[k])).join(","),
              ),
            ].join("\r\n"),
        );
    if (format === "xlsx") {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet("Bookings");
      sheet.columns = columns.map((k) => ({
        header: k,
        key: k,
        width: k === "title" ? 40 : 25,
      }));
      for (const row of rows)
        sheet.addRow(
          Object.fromEntries(columns.map((k) => [k, String(row[k] ?? "")])),
        );
      sheet.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: 1, column: columns.length },
      };
      sheet.views = [{ state: "frozen", ySplit: 1 }];
      res.type(
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      );
      await workbook.xlsx.write(res);
      return res.end();
    }
    if (format === "pdf") {
      res.type("application/pdf");
      const doc = new PDFDocument({ margin: 40, size: "A4" });
      doc.pipe(res);
      doc.fontSize(20).text("Boardroom booking report");
      for (const row of rows) {
        const date = (value) =>
          DateTime.fromISO(value)
            .setZone(row.timezone)
            .setLocale(locale)
            .toLocaleString(DateTime.DATETIME_MED);
        doc
          .moveDown()
          .fontSize(12)
          .text(`${row.room_name} | ${row.title}`)
          .fontSize(10)
          .text(`${date(row.start)} – ${date(row.end)} (${row.timezone})`)
          .text(`Status: ${row.status}`);
        if (row.notes) doc.text(row.notes);
      }
      doc.end();
      return;
    }
    if (format === "html") {
      const esc = (x) =>
        String(x ?? "").replace(
          /[&<>"']/g,
          (c) =>
            ({
              "&": "&amp;",
              "<": "&lt;",
              ">": "&gt;",
              '"': "&quot;",
              "'": "&#39;",
            })[c],
        );
      return res
        .type("text/html")
        .send(
          '<!doctype html><html lang="en"><meta charset="utf-8"><title>Boardroom report</title><h1>Boardroom booking report</h1><table><thead><tr>' +
            columns.map((x) => "<th>" + esc(x) + "</th>").join("") +
            "</tr></thead><tbody>" +
            rows
              .map(
                (row) =>
                  "<tr>" +
                  columns.map((k) => "<td>" + esc(row[k]) + "</td>").join("") +
                  "</tr>",
              )
              .join("") +
            "</tbody></table></html>",
        );
    }
    throw new s.BookingError(400, "Unsupported report format");
  } catch (e) {
    next(e);
  }
});
module.exports = router;
module.exports.ical = ical;
