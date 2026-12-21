import { useEffect, useState } from "react";
import { bookingRequest as api, type BookingRoom } from "@/lib/booking-api";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
const select = "h-10 rounded-md border bg-card px-3 text-sm";

export default function BookingCalendarImport({
  rooms,
  onChange,
}: {
  rooms: BookingRoom[];
  onChange: () => void;
}) {
  const managed = rooms.filter((r) => r.permissions.manage);
  const [roomId, setRoomId] = useState(managed[0]?.id || ""),
    [mode, setMode] = useState("file"),
    [upload, setUpload] = useState<any>(null),
    [url, setUrl] = useState(""),
    [format, setFormat] = useState("ics");
  const [users, setUsers] = useState<any[]>([]),
    [owners, setOwners] = useState<Record<string, string>>({}),
    [sourceOwner, setSourceOwner] = useState(""),
    [targetOwner, setTargetOwner] = useState("");
  const [enforce, setEnforce] = useState(true),
    [sameSequence, setSameSequence] = useState(false),
    [overwrite, setOverwrite] = useState(false),
    [preview, setPreview] = useState<any>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [applied, setApplied] = useState(false);
  useEffect(() => {
    if (managed.length)
      api("/directory")
        .then((d) => setUsers(d.users))
        .catch((e) => setError(e.message));
  }, [managed.map((r) => r.id).join(",")]);
  useEffect(() => {
    if (!managed.some((r) => r.id === roomId)) {
      setRoomId(managed[0]?.id || "");
      setPreview(null);
      setApplied(false);
    }
  }, [roomId, managed.map((r) => r.id).join(",")]);
  const clear = () => {
    setPreview(null);
    setApplied(false);
    setError("");
  };
  const payload = () => ({
    room_id: roomId,
    ...(mode === "url" ? { url, format } : upload),
    owners,
    enforcePolicy: enforce,
    acceptSameSequence: sameSequence,
    overwriteNativeEdits: overwrite,
  });
  const run = async (apply = false) => {
    setBusy(true);
    setError("");
    try {
      const result = await api(
        "/imports/ical/" + (apply ? "apply" : "dry-run"),
        "POST",
        payload(),
      );
      setPreview(result);
      setApplied(!!result.applied);
      if (result.applied) onChange();
    } catch (e) {
      setError(e.message);
      if (e.body?.conflicts || e.body?.issues)
        setPreview({
          ...(preview || {}),
          conflicts: e.body.conflicts || [],
          issues: e.body.issues || [],
        });
    } finally {
      setBusy(false);
    }
  };
  const file = async (f?: File) => {
    clear();
    setUpload(null);
    if (!f) return;
    try {
      if (f.size > 6 * 1024 * 1024)
        throw Error(
          "Choose a calendar file up to 6 MB (8 MB after decompression)",
        );
      const name = f.name.toLowerCase();
      const type = name.endsWith(".zip")
        ? "zip"
        : name.endsWith(".gz")
          ? "gzip"
          : name.endsWith(".bz2")
            ? "bzip2"
            : "ics";
      if (type === "ics") setUpload({ calendar: await f.text(), format: type });
      else {
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(",")[1]);
          reader.onerror = reject;
          reader.readAsDataURL(f);
        });
        setUpload({ base64, format: type });
      }
    } catch (e) {
      setError(e.message);
    }
  };
  if (!managed.length) return null;
  const selected = managed.find((r) => r.id === roomId);
  const canApply =
    preview &&
    !applied &&
    !preview.issues?.length &&
    !preview.conflicts?.length;
  return (
    <section className="space-y-4 rounded-lg border bg-card p-4">
      <div>
        <h2 className="font-semibold">Import a calendar</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Preview a .ics calendar or a ZIP, gzip or bzip2 archive. Recurrence
          and exceptions are reconciled by source UID and sequence. All
          conflicts are checked again when you apply.
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm">
          Import room
          <select
            aria-label="Calendar import room"
            className={select}
            value={roomId}
            onChange={(e) => {
              setRoomId(e.target.value);
              clear();
            }}
          >
            {managed.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} · {r.area_name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Source
          <select
            className={select}
            aria-label="Calendar import source"
            value={mode}
            onChange={(e) => {
              setMode(e.target.value);
              clear();
            }}
          >
            <option value="file">Upload a file</option>
            <option value="url">Fetch an allowed URL</option>
          </select>
        </label>
      </div>
      {mode === "file" ? (
        <Input
          type="file"
          aria-label="Calendar import file"
          accept=".ics,.zip,.gz,.bz2"
          onChange={(e) => file(e.target.files?.[0])}
        />
      ) : (
        <div className="flex flex-wrap gap-3">
          <Input
            type="url"
            aria-label="Calendar import URL"
            placeholder="https://calendar.example/room.ics"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              clear();
            }}
            className="min-w-48 flex-1"
          />
          <select
            aria-label="Remote calendar format"
            className={select}
            value={format}
            onChange={(e) => {
              setFormat(e.target.value);
              clear();
            }}
          >
            {[
              ["ics", "iCalendar"],
              ["zip", "ZIP"],
              ["gzip", "gzip"],
              ["bzip2", "bzip2"],
            ].map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <p className="w-full text-xs text-muted-foreground">
            Administrators must explicitly allow the source host in the global
            importHosts policy. Redirects and credentials in URLs are rejected.
          </p>
        </div>
      )}
      <details className="rounded border p-3">
        <summary className="cursor-pointer text-sm font-medium">
          Match source organisers to intranet users
        </summary>
        <p className="my-2 text-xs text-muted-foreground">
          Existing active email addresses match automatically. Events without an
          organiser belong to you. Unmatched organisers prevent the import from
          being applied.
        </p>
        <div className="flex flex-wrap gap-2">
          <Input
            aria-label="Source organiser email"
            placeholder="Organiser email in the export"
            value={sourceOwner}
            onChange={(e) => setSourceOwner(e.target.value)}
            className="min-w-48 flex-1"
          />
          <select
            aria-label="Intranet calendar owner"
            className={select}
            value={targetOwner}
            onChange={(e) => setTargetOwner(e.target.value)}
          >
            <option value="">Choose an intranet user</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} · {u.email}
              </option>
            ))}
          </select>
          <Button
            variant="outline"
            disabled={!sourceOwner.trim() || !targetOwner}
            onClick={() => {
              setOwners({
                ...owners,
                [sourceOwner.trim().toLowerCase()]: targetOwner,
              });
              setSourceOwner("");
              setTargetOwner("");
              clear();
            }}
          >
            Add match
          </Button>
        </div>
        <ul className="mt-3 space-y-2">
          {Object.entries(owners).map(([source, target]) => (
            <li
              key={source}
              className="flex items-center justify-between gap-2 text-sm"
            >
              <span>
                {source} → {users.find((u) => u.id === target)?.email || target}
              </span>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  const next = { ...owners };
                  delete next[source];
                  setOwners(next);
                  clear();
                }}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      </details>
      <div className="grid gap-2 text-sm">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={enforce}
            onChange={(e) => {
              setEnforce(e.target.checked);
              clear();
            }}
          />
          Apply room hours, slots, duration and required-field policies
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={sameSequence}
            onChange={(e) => {
              setSameSequence(e.target.checked);
              clear();
            }}
          />
          Allow changed content with the same source sequence
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={overwrite}
            onChange={(e) => {
              setOverwrite(e.target.checked);
              clear();
            }}
          />
          Replace bookings that have also been edited in the intranet
        </label>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={busy || !roomId || (mode === "file" ? !upload : !url)}
          onClick={() => run()}
        >
          Preview calendar import
        </Button>
        <Button
          disabled={busy || !canApply}
          onClick={() => {
            if (
              window.confirm(
                "Apply this calendar to " +
                  selected?.name +
                  "? Matching source bookings may be replaced or cancelled. History is retained.",
              )
            )
              run(true);
          }}
        >
          {busy ? "Working…" : "Apply calendar import"}
        </Button>
      </div>
      {preview && (
        <div role="status" className="space-y-3 rounded border p-3 text-sm">
          <p className="font-medium">
            {applied ? "Import applied" : "Preview only — no records changed"}
          </p>
          {preview.counts && (
            <p>
              {preview.counts.events} source events ·{" "}
              {preview.counts.occurrences} proposed reservations ·{" "}
              {preview.counts.skipped} unchanged/stale events
            </p>
          )}
          {preview.issues?.length > 0 && (
            <div>
              <h3 className="font-medium text-destructive">
                Resolve these findings
              </h3>
              {preview.issues.map((issue, i) => (
                <p key={i}>
                  {issue.uid}: {issue.owner || issue.date || ""} {issue.error}
                </p>
              ))}
            </div>
          )}
          {preview.conflicts?.length > 0 && (
            <div>
              <h3 className="font-medium text-destructive">
                Conflicting dates — nothing will be changed
              </h3>
              {preview.conflicts.map((conflict, i) => (
                <p key={i}>
                  {conflict.date} · {conflict.uid}
                </p>
              ))}
            </div>
          )}
          <div className="max-h-64 overflow-y-auto">
            {preview.events?.map((event, i) => (
              <div key={i} className="border-t py-2">
                <p className="font-medium">
                  {event.action} · {event.uid}
                </p>
                {event.occurrences?.map((o, j) => (
                  <p key={j} className="text-xs text-muted-foreground">
                    {new Date(o.start).toLocaleString(undefined, {
                      timeZone: preview.timezone,
                    })}{" "}
                    –{" "}
                    {new Date(o.end).toLocaleTimeString(undefined, {
                      timeZone: preview.timezone,
                    })}{" "}
                    · {o.title}
                  </p>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
