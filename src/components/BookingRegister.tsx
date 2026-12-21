import { useEffect, useMemo, useState } from "react";
import { DateTime } from "luxon";
import {
  bookingRequest as api,
  type BookingRoom,
  type Reservation,
} from "@/lib/booking-api";
import { Button } from "./ui/button";

type Action = "cancel" | "approve" | "reject" | "confirm";
export default function BookingRegister({
  rows,
  rooms,
  onOpen,
  onRefresh,
}: {
  rows: Reservation[];
  rooms: BookingRoom[];
  onOpen: (row: Reservation) => void;
  onRefresh: () => Promise<void>;
}) {
  const [selected, setSelected] = useState<Record<string, number>>({}),
    [sort, setSort] = useState("start"),
    [ascending, setAscending] = useState(true),
    [page, setPage] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const eligible = (row: Reservation, action: Action) =>
    ["approved", "pending"].includes(row.status) &&
    (action === "approve" || action === "reject"
      ? row.status === "pending" &&
        !!rooms.find((r) => r.id === row.room_id)?.permissions.approve
      : action === "confirm"
        ? row.can_edit && row.confirmed === false
        : row.can_edit);
  const selectable = (row: Reservation) =>
    (["cancel", "approve", "confirm"] as Action[]).some((action) =>
      eligible(row, action),
    );
  useEffect(() => {
    const next = Object.fromEntries(
      Object.entries(selected).filter(([id, revision]) =>
        rows.some(
          (row) =>
            row.id === id && row.revision === revision && selectable(row),
        ),
      ),
    );
    if (Object.keys(next).length !== Object.keys(selected).length) {
      setSelected(next);
      setNotice(
        "Changed or unavailable bookings were removed from the selection. Review them before trying again.",
      );
    }
    setPage((current) =>
      Math.min(current, Math.max(0, Math.ceil(rows.length / 25) - 1)),
    );
  }, [rows, rooms]);
  const ordered = useMemo(() => {
    const collator = new Intl.Collator(navigator.language, {
      numeric: true,
      sensitivity: "base",
    });
    return [...rows].sort((a, b) => {
      const value = collator.compare(
        String(a[sort] ?? ""),
        String(b[sort] ?? ""),
      );
      return ascending ? value : -value;
    });
  }, [rows, sort, ascending]);
  const visible = ordered.slice(page * 25, (page + 1) * 25),
    visibleSelectable = visible.filter(selectable),
    selectedRows = rows.filter((row) => selected[row.id] === row.revision);
  const canRun = (action: Action) =>
    selectedRows.length > 0 &&
    selectedRows.length <= 100 &&
    selectedRows.every((row) => eligible(row, action));
  const choose = (row: Reservation, checked: boolean) => {
    setSelected((current) => {
      const next = { ...current };
      if (checked) next[row.id] = row.revision;
      else delete next[row.id];
      return next;
    });
    setNotice("");
  };
  const run = async (action: Action) => {
    const count = selectedRows.length;
    if (
      !canRun(action) ||
      !window.confirm(
        `${action[0].toUpperCase() + action.slice(1)} ${count} selected booking occurrence(s)? All selected changes must succeed together.`,
      )
    )
      return;
    const note = ["approve", "reject"].includes(action)
      ? window.prompt("Decision note (optional)")
      : "";
    if (note === null) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api("/batch/actions", "POST", {
        action,
        items: selectedRows.map((row) => ({
          id: row.id,
          revision: selected[row.id],
        })),
        reason: note,
      });
      setSelected({});
      setNotice(`${count} booking occurrence(s) updated.`);
      await onRefresh();
    } catch (e) {
      setError(
        e.message +
          " No selected changes were saved. Refresh the register to review the latest versions.",
      );
    } finally {
      setBusy(false);
    }
  };
  const heading = (key: string, label: string) => (
    <button
      type="button"
      className="rounded text-left font-medium hover:underline"
      onClick={() => {
        setSort(key);
        setAscending(sort === key ? !ascending : true);
      }}
    >
      {label}
      {sort === key ? (ascending ? " ↑" : " ↓") : ""}
    </button>
  );
  return (
    <section
      aria-label="Booking register"
      className="rounded-lg border bg-card"
    >
      <div className="flex flex-wrap items-center gap-2 border-b p-3">
        <h2 className="mr-auto font-semibold">
          Booking register{" "}
          <span className="text-sm font-normal text-muted-foreground">
            ({rows.length})
          </span>
        </h2>
        <span className="text-sm" role="status">
          {selectedRows.length} selected
        </span>
        {(["approve", "reject", "confirm", "cancel"] as Action[]).map(
          (action) => (
            <Button
              key={action}
              size="sm"
              variant={action === "cancel" ? "destructive" : "outline"}
              disabled={busy || !canRun(action)}
              onClick={() => run(action)}
            >
              {action[0].toUpperCase() + action.slice(1)} selected
            </Button>
          ),
        )}
        <Button size="sm" variant="ghost" disabled={busy} onClick={onRefresh}>
          Refresh register
        </Button>
      </div>
      {notice && (
        <p role="status" className="p-3 text-sm text-muted-foreground">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="p-3 text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="border-b bg-muted/40">
            <tr>
              <th className="p-3">
                <input
                  type="checkbox"
                  aria-label="Select actionable bookings on this page"
                  disabled={busy || !visibleSelectable.length}
                  checked={
                    !!visibleSelectable.length &&
                    visibleSelectable.every(
                      (row) => selected[row.id] === row.revision,
                    )
                  }
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setSelected((current) => {
                      const next = { ...current };
                      for (const row of visibleSelectable) {
                        if (checked) next[row.id] = row.revision;
                        else delete next[row.id];
                      }
                      return next;
                    });
                  }}
                />
              </th>
              {[
                ["title", "Booking"],
                ["room_name", "Room"],
                ["start", "Area-local time"],
                ["type", "Type"],
                ["owner_name", "Organiser"],
                ["status", "Status"],
              ].map(([key, label]) => (
                <th
                  key={key}
                  className="p-3"
                  scope="col"
                  aria-sort={
                    sort === key
                      ? ascending
                        ? "ascending"
                        : "descending"
                      : undefined
                  }
                >
                  {heading(key, label)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.id} className="border-b last:border-0">
                <td className="p-3">
                  <input
                    type="checkbox"
                    aria-label={
                      "Select " +
                      row.title +
                      " on " +
                      DateTime.fromISO(row.start, {
                        zone: row.timezone,
                      }).toLocaleString(DateTime.DATE_MED)
                    }
                    disabled={busy || !selectable(row)}
                    checked={selected[row.id] === row.revision}
                    onChange={(e) => choose(row, e.target.checked)}
                  />
                </td>
                <td className="max-w-64 p-3">
                  <button
                    className="break-words rounded text-left font-medium text-primary hover:underline"
                    onClick={() => onOpen(row)}
                  >
                    {row.title}
                  </button>
                  {row.series_id && (
                    <span className="mt-1 block text-xs text-muted-foreground">
                      Recurring series
                    </span>
                  )}
                </td>
                <td className="p-3">{row.room_name}</td>
                <td className="whitespace-nowrap p-3">
                  <time dateTime={row.start}>
                    {DateTime.fromISO(row.start, {
                      zone: row.timezone,
                    }).toLocaleString(
                      row.period_mode
                        ? DateTime.DATE_SHORT
                        : DateTime.DATETIME_SHORT,
                    )}
                  </time>
                  <span className="block text-xs text-muted-foreground">
                    {row.period_mode ? row.period_range + " · " : "to "}
                    {DateTime.fromISO(row.end, {
                      zone: row.timezone,
                    }).toLocaleString(
                      row.period_mode
                        ? DateTime.DATE_SHORT
                        : DateTime.DATETIME_SHORT,
                    )}{" "}
                    · {row.timezone}
                  </span>
                </td>
                <td className="p-3">{row.type || "—"}</td>
                <td className="p-3">
                  {row.owner_name || "Details restricted"}
                </td>
                <td className="p-3 capitalize">
                  {row.status}
                  {row.confirmed === false && (
                    <span className="block text-xs text-muted-foreground">
                      Tentative
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!visible.length && (
        <p className="p-6 text-center text-sm text-muted-foreground">
          No bookings match these dates and filters.
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t p-3 text-sm">
        <span>
          {rows.length
            ? `${page * 25 + 1}–${Math.min((page + 1) * 25, rows.length)} of ${rows.length}`
            : "0 results"}{" "}
          · Up to 100 selected occurrences per action
        </span>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={busy || page === 0}
            onClick={() => setPage(page - 1)}
          >
            Previous page
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={busy || (page + 1) * 25 >= rows.length}
            onClick={() => setPage(page + 1)}
          >
            Next page
          </Button>
        </div>
      </div>
    </section>
  );
}
