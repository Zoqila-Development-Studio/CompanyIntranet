const express = require("express");
const s = require("./service");
const search = require("./search");
const report = require("./report-options");
const table = require("./report-table");
const reports = require("./reports");
const router = express.Router();
const allowed = new Set([
  "search",
  "from_date",
  "format",
  "csv_charset",
  "csv_separator",
  "csv_rows",
  "csv_bom",
  "paper",
  "orientation",
  "locale",
  "table_search",
  "table_order",
  "table_columns",
]);

// Mounted after the shared current-user authentication and no-store middleware.
router.get("/search", async (req, res, next) => {
  try {
    if (Object.keys(req.query).some((key) => !allowed.has(key)))
      throw new s.BookingError(400, "Invalid booking search option");
    const query = s.parse(search.querySchema, {
      search: req.query.search,
      ...(req.query.from_date !== undefined
        ? { from_date: req.query.from_date }
        : {}),
    });
    const config = report.options({
      ...req.query,
      columns: search.columns.join(","),
    });
    // Source .ics contains all primary-query matches, independent of secondary
    // client filtering, hidden columns or paging. Other formats use table state.
    const presentation =
      config.format === "ical" ? null : table.options(req.query, config);
    const primary = await s.transaction(async (conn) => {
      const rows = await search.searchRows(conn, req.user, query);
      if (config.format === "ical") {
        const rooms = new Map();
        for (const row of rows) {
          if (!row.period_mode) continue;
          if (!rooms.has(row.room_id))
            rooms.set(row.room_id, await s.room(conn, row.room_id));
          row._calendar_intervals = require("./periods").calendarIntervals(
            rooms.get(row.room_id),
            Date.parse(row.start),
            Date.parse(row.end),
          );
        }
      }
      return rows;
    });
    const data = table.apply(
      { rows: primary, exportRows: primary, summary: {}, grouped_summary: {} },
      presentation,
      config,
    );
    if (presentation) config.columns = presentation.columns;
    if (config.format === "json")
      return res.json({
        success: true,
        data: { ...data, query, presentation: { columns: config.columns } },
      });
    return await reports.renderReport(res, config, data, {
      title: "Boardroom booking search",
      filename: "boardroom-search",
      columnLabels: search.columnLabels,
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
