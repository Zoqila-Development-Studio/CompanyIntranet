import { DateTime } from "luxon";
import type { BookingRoom, Reservation } from "@/lib/booking-api";
import { reserved, windowBookings } from "../lib/booking-calendar.ts";

/** A deliberately small print projection: never copy notes, owners or raw scene data. */
export type CalendarPrintEntry = {
  date: string;
  room: string;
  area: string;
  timezone: string;
  range: string;
  title: string;
  type: string;
  state: string;
};
export function calendarPrintEntries(
  rooms: BookingRoom[],
  rows: Reservation[],
  dates: string[],
  search = false,
): CalendarPrintEntry[] {
  const result: { start: number; value: CalendarPrintEntry }[] = [];
  const seen = new Set<string>();
  for (const room of rooms.filter(
    (value) =>
      value.permissions.availability &&
      value.active !== false &&
      Number(value.active) !== 0 &&
      value.area_active !== false &&
      Number(value.area_active) !== 0,
  )) {
    for (const date of dates) {
      const midnight = DateTime.fromISO(date, { zone: room.timezone });
      const shown = search
        ? rows.filter(
            (row) =>
              row.room_id === room.id &&
              reserved(row) &&
              Date.parse(row.start) < midnight.plus({ days: 1 }).toMillis() &&
              Date.parse(row.end) > midnight.toMillis(),
          )
        : windowBookings(rows, room, date);
      for (const row of shown) {
        const key = room.id + ":" + row.id;
        if (seen.has(key)) continue;
        seen.add(key);
        const start = DateTime.fromISO(row.start, { zone: room.timezone });
        const end = DateTime.fromISO(row.end, { zone: room.timezone });
        const busy = row.title === "Busy";
        const range =
          row.period_range ||
          (row.period_mode === "untimed"
            ? "Period boundaries changed"
            : start.toLocaleString(DateTime.TIME_WITH_SECONDS) +
              " - " +
              (end.toISODate() !== start.toISODate()
                ? end.toLocaleString(DateTime.DATE_MED) + " "
                : "") +
              end.toLocaleString(DateTime.TIME_WITH_SECONDS));
        result.push({
          start: start.toMillis(),
          value: {
            date: start.toLocaleString(DateTime.DATE_FULL),
            room: room.name,
            area: [room.site, room.area_name].filter(Boolean).join(" / "),
            timezone: room.timezone,
            range,
            title: row.title,
            type: busy
              ? "Reserved"
              : row.kind === "maintenance"
                ? "Maintenance"
                : row.type || "Internal",
            state: busy
              ? ""
              : [
                  row.status === "pending" ? "Pending approval" : "",
                  row.confirmed === false ? "Tentative" : "",
                  row.series_id ? "Recurring" : "",
                ]
                  .filter(Boolean)
                  .join(" / "),
          },
        });
      }
    }
  }
  return result
    .sort(
      (a, b) => a.start - b.start || a.value.room.localeCompare(b.value.room),
    )
    .map((entry) => entry.value);
}

/** Temporary DOM-only preparation. All attributes and generated nodes are restored exactly. */
export function prepareCalendarPrint(
  root: HTMLElement,
  context: string,
  entries: CalendarPrintEntry[],
) {
  const undo: (() => void)[] = [];
  const attribute = (node: Element, name: string) => {
    const previous = node.getAttribute(name);
    undo.push(() =>
      previous === null
        ? node.removeAttribute(name)
        : node.setAttribute(name, previous),
    );
    node.setAttribute(name, "");
  };
  const generated = <T extends Element>(node: T) => {
    undo.push(() => node.remove());
    return node;
  };
  try {
    // Mark only this root's route to BODY and siblings of that route. Other screens
    // and shared app styles are never edited; all rules apply only in print media.
    for (let node: HTMLElement | null = root; node; node = node.parentElement) {
      attribute(node, "data-booking-print-ancestor");
      if (node === root.ownerDocument.body) break;
      for (const sibling of Array.from(node.parentElement?.children || []))
        if (sibling !== node) attribute(sibling, "data-booking-print-exclude");
    }
    // Screen lanes use pixel positions. Retain the exact proportions when a
    // horizontal timetable fits the printable width instead of clipping.
    for (const lane of root.querySelectorAll<HTMLElement>(
      ".mrbs-horizontal .mrbs-time-column",
    )) {
      const width = Number.parseFloat(lane.style.width);
      if (!(width > 0)) continue;
      for (const block of Array.from(lane.children)) {
        if (!(block instanceof HTMLElement)) continue;
        const previous = block.getAttribute("style");
        undo.push(() =>
          previous === null
            ? block.removeAttribute("style")
            : block.setAttribute("style", previous),
        );
        for (const key of ["left", "width"] as const)
          if (block.style[key].endsWith("px"))
            block.style[key] =
              `${(Number.parseFloat(block.style[key]) / width) * 100}%`;
      }
    }
    // Keep a vertical pixel timetable on one landscape sheet. Dense lane labels
    // remain fully available in the reserved-time list below the overview.
    for (const lane of root.querySelectorAll<HTMLElement>(
      ".mrbs-timetable:not(.mrbs-horizontal) .mrbs-time-column, .mrbs-time-labels",
    )) {
      const height = Number.parseFloat(lane.style.height);
      if (!(height > 0)) continue;
      const previous = lane.getAttribute("style");
      undo.push(() =>
        previous === null
          ? lane.removeAttribute("style")
          : lane.setAttribute("style", previous),
      );
      lane.style.height = "140mm";
      const unit = Number.parseFloat(
        lane.style.getPropertyValue("--slot-height"),
      );
      if (unit > 0)
        lane.style.setProperty("--slot-height", `${(unit / height) * 100}%`);
      const stride = Math.max(1, Math.ceil(lane.children.length / 24));
      for (const [index, block] of Array.from(lane.children).entries()) {
        if (!(block instanceof HTMLElement)) continue;
        const previous = block.getAttribute("style");
        undo.push(() =>
          previous === null
            ? block.removeAttribute("style")
            : block.setAttribute("style", previous),
        );
        for (const key of ["top", "height"] as const)
          if (block.style[key].endsWith("px"))
            block.style[key] =
              `${(Number.parseFloat(block.style[key]) / height) * 100}%`;
        if (
          lane.classList.contains("mrbs-time-labels") &&
          index % stride &&
          index !== lane.children.length - 1
        )
          block.style.visibility = "hidden";
      }
    }
    // A 31-column all-room month would become unreadably narrow on paper.
    // Tile it into weeks while repeating the room and optional end labels.
    for (const source of root.querySelectorAll<HTMLTableElement>(
      ".mrbs-month-matrix",
    )) {
      const headers = source.tHead?.rows[0];
      if (!headers) continue;
      const both =
        headers.cells[headers.cells.length - 1]?.classList.contains(
          "mrbs-last-label",
        );
      const dayCount = headers.cells.length - (both ? 2 : 1);
      if (dayCount <= 7) continue;
      attribute(source, "data-booking-print-source-hidden");
      let after: Element = source;
      for (let start = 0; start < dayCount; start += 7) {
        const copy = generated(source.cloneNode(true) as HTMLTableElement);
        copy.classList.remove("mrbs-month-matrix");
        copy.classList.add("mrbs-print-tile");
        copy.removeAttribute("data-booking-print-source-hidden");
        for (const row of Array.from(copy.rows)) {
          for (const cell of Array.from(row.cells).reverse()) {
            const index = cell.cellIndex;
            if (
              index !== 0 &&
              !(both && index === dayCount + 1) &&
              (index <= start || index > Math.min(dayCount, start + 7))
            )
              cell.remove();
          }
        }
        after.after(copy);
        after = copy;
      }
    }
    for (const table of root.querySelectorAll<HTMLTableElement>(
      ".mrbs-year-table",
    )) {
      const layout = table
        .closest("[data-year-layout]")
        ?.getAttribute("data-year-layout");
      const columns = table.querySelectorAll("colgroup col");
      // The Year overview has 31 date columns or 12 month columns, with
      // one leading label and an optional matching trailing room/month label.
      if (columns.length === (layout === "single" ? 33 : 14))
        attribute(columns[columns.length - 1], "data-booking-print-label-col");
    }
    // Context is repeated with each table header on later physical pages.
    for (const table of root.querySelectorAll<HTMLTableElement>(
      ".mrbs-timetable, .mrbs-room-matrix, .mrbs-month, .mrbs-year-table",
    )) {
      if (
        table.hasAttribute("data-booking-print-source-hidden") ||
        !table.tHead
      )
        continue;
      const row = generated(root.ownerDocument.createElement("tr"));
      row.className = "mrbs-print-context-row";
      const cell = root.ownerDocument.createElement("th");
      cell.colSpan =
        Array.from(table.tHead.rows[0]?.cells || []).reduce(
          (sum, value) => sum + value.colSpan,
          0,
        ) || 1;
      const area = table
        .closest(".mrbs-area-calendar")
        ?.querySelector("h3")
        ?.textContent?.trim();
      cell.textContent = [context, area, table.getAttribute("aria-label")]
        .filter(Boolean)
        .join(" / ");
      row.append(cell);
      table.tHead.prepend(row);
    }
    const section = generated(root.ownerDocument.createElement("section"));
    section.className = "mrbs-print-bookings";
    const heading = root.ownerDocument.createElement("h2");
    heading.textContent = "Reserved times - " + context;
    section.append(heading);
    const note = root.ownerDocument.createElement("p");
    note.textContent =
      "Times use each room's timezone. Busy entries retain reserved times without meeting details. This list preserves readable labels in dense calendars.";
    section.append(note);
    const table = root.ownerDocument.createElement("table");
    const thead = table.createTHead();
    const contextRow = thead.insertRow();
    const contextCell = root.ownerDocument.createElement("th");
    contextCell.colSpan = 4;
    contextCell.textContent = "Reserved times - " + context;
    contextRow.append(contextCell);
    const head = thead.insertRow();
    for (const text of [
      "Date / room",
      "Reserved time / periods",
      "Booking",
      "Type / state",
    ]) {
      const cell = root.ownerDocument.createElement("th");
      cell.scope = "col";
      cell.textContent = text;
      head.append(cell);
    }
    const body = table.createTBody();
    for (const entry of entries) {
      const row = body.insertRow();
      for (const text of [
        [entry.date, entry.room, entry.area, entry.timezone]
          .filter(Boolean)
          .join("\n"),
        entry.range,
        entry.title,
        [entry.type, entry.state].filter(Boolean).join(" / "),
      ])
        row.insertCell().textContent = text;
    }
    if (!entries.length) {
      const cell = body.insertRow().insertCell();
      cell.colSpan = 4;
      cell.textContent = "No reserved times in this displayed selection.";
    }
    section.append(table);
    root.querySelector(".mrbs-main-calendar")?.append(section);
  } catch (error) {
    for (const restore of undo.reverse()) restore();
    throw error;
  }
  let restored = false;
  return () => {
    if (restored) return;
    restored = true;
    for (const restore of undo.reverse()) restore();
  };
}

/** Both the browser menu and our Print action share one reversible preparation. */
export function attachCalendarPrinting(
  root: () => HTMLElement | null,
  model: () => { context: string; entries: CalendarPrintEntry[] },
  target: Window,
) {
  let restore: (() => void) | undefined;
  let disposed = false;
  const after = () => {
    const previous = restore;
    restore = undefined;
    previous?.();
  };
  const before = () => {
    after();
    if (disposed) return;
    const element = root();
    if (element) {
      const { context, entries } = model();
      restore = prepareCalendarPrint(element, context, entries);
    }
  };
  target.addEventListener("beforeprint", before);
  target.addEventListener("afterprint", after);
  return {
    print() {
      if (disposed) return;
      try {
        before();
        target.print();
      } finally {
        // Also restore when print() throws or a browser omits afterprint.
        after();
      }
    },
    dispose() {
      disposed = true;
      after();
      target.removeEventListener("beforeprint", before);
      target.removeEventListener("afterprint", after);
    },
  };
}
