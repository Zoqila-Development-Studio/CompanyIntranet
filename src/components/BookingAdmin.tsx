import BookingCalendarImport from "./BookingCalendarImport";
import BookingRoomFieldSettings, { RoomFieldsForm } from "./BookingRoomFields";
import { BookingNoticeEditor } from "./BookingNotice";
import BookingCalendarSettings from "./BookingCalendarSettings";
import BookingPeriodPolicy from "./BookingPeriodPolicy";
import BookingSlotPolicy from "./BookingSlotPolicy";
import BookingQuotaPolicy from "./BookingQuotaPolicy";
import BookingEntryFieldPolicy from "./BookingEntryFieldPolicy";
import BookingPeriodRemap, {
  type PeriodRemapApproval,
} from "./BookingPeriodRemap";
import { useEffect, useRef, useState } from "react";
import { DateTime } from "luxon";
import { useAuth } from "@/contexts/AuthContext";
import {
  bookingRequest as api,
  bookingBase,
  type BookingRoom,
  type RoomFieldConfiguration,
} from "@/lib/booking-api";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "./ui/dialog";
const select = "h-10 rounded-md border bg-card px-3 text-sm";
export default function BookingAdmin({
  rooms,
  onChange,
}: {
  rooms: BookingRoom[];
  onChange: () => void;
}) {
  const { user } = useAuth(),
    admin = user?.role === "admin";
  const [areas, setAreas] = useState<any[]>([]),
    [error, setError] = useState(""),
    [saving, setSaving] = useState(false),
    [edit, setEdit] = useState<any>(null),
    [kind, setKind] = useState("rooms"),
    [tab, setTab] = useState("settings");
  const [future, setFuture] = useState<any[]>([]),
    [futureLoading, setFutureLoading] = useState(false),
    [ack, setAck] = useState(false),
    [devices, setDevices] = useState<any[]>([]),
    [code, setCode] = useState(""),
    [preview, setPreview] = useState<any>(null),
    [audit, setAudit] = useState<any[]>([]);
  const [directory, setDirectory] = useState<any>({ users: [], groups: [] }),
    [grants, setGrants] = useState<any[]>([]),
    [subjectType, setSubjectType] = useState("group"),
    [subject, setSubject] = useState(""),
    [permission, setPermission] = useState("availability"),
    [grantScope, setGrantScope] = useState("room");
  const [migration, setMigration] = useState(""),
    [migrationResult, setMigrationResult] = useState<any>(null);
  const [advanced, setAdvanced] = useState("{}"),
    [globalPolicy, setGlobalPolicy] = useState("{}"),
    [policyChanges, setPolicyChanges] = useState<Record<string, unknown>>({});
  const [globalSaving, setGlobalSaving] = useState(false);
  const [globalMessage, setGlobalMessage] = useState("");
  const globalDraft = (() => {
    try {
      const value = JSON.parse(globalPolicy);
      return value && typeof value === "object" && !Array.isArray(value)
        ? value
        : null;
    } catch {
      return null;
    }
  })();
  const openRequest = useRef(0);
  const [fieldsLoading, setFieldsLoading] = useState(false);
  const [periodRemap, setPeriodRemap] = useState<PeriodRemapApproval | null>(
    null,
  );
  const [remapStale, setRemapStale] = useState(0);
  const originalRoom = rooms.find((room) => room.id === edit?.id);
  const targetArea = areas.find((area) => area.id === edit?.area_id);
  const periodPolicy =
    kind === "rooms"
      ? { ...targetArea?.policy, ...edit?.room_policy, ...policyChanges }
      : { ...edit?.policy };
  const customFieldDraft = (() => {
    try {
      const value = JSON.parse(advanced);
      return value && typeof value === "object" && !Array.isArray(value)
        ? value
        : null;
    } catch {
      return null;
    }
  })();
  const lastValidCustomFields = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (customFieldDraft) lastValidCustomFields.current = JSON.stringify(customFieldDraft.customFields);
  }, [advanced]);
  const ownCustomFields = Object.prototype.hasOwnProperty.call(policyChanges, "customFields")
    ? policyChanges.customFields
    : customFieldDraft?.customFields;
  const inheritedCustomFields = kind === "rooms" && ownCustomFields === undefined;
  const customFields = ownCustomFields === undefined
    ? (inheritedCustomFields ? targetArea?.policy?.customFields : undefined) ?? []
    : ownCustomFields;
  const changeAdvanced = (value: string) => {
    try {
      const next = JSON.parse(value);
      if (next && typeof next === "object" && !Array.isArray(next) &&
        (JSON.stringify(next.customFields) !== (customFieldDraft ? JSON.stringify(customFieldDraft.customFields) : lastValidCustomFields.current))) {
        setPolicyChanges((current) => {
          const copy = { ...current };
          delete copy.customFields;
          return copy;
        });
      }
    } catch {
      // Keep all staged controls while JSON is incomplete; structured editing is disabled.
    }
    setAdvanced(value);
  };
  const movedRoom =
    kind === "rooms" &&
    !!originalRoom &&
    edit?.area_id !== originalRoom.area_id;
  const remapTarget = (() => {
    try {
      return {
        policy: { ...JSON.parse(advanced), ...policyChanges },
        ...(kind === "areas"
          ? { timezone: edit?.timezone }
          : { area_id: edit?.area_id }),
      };
    } catch {
      return null;
    }
  })();
  const canChangePeriods =
    !!edit?.id &&
    !!(
      remapTarget?.policy.periods?.length ||
      periodPolicy.periods?.length ||
      (kind === "rooms"
        ? originalRoom?.policy.periods?.length
        : rooms.some(
            (room) => room.area_id === edit?.id && room.policy.periods?.length,
          ))
    );
  useEffect(() => {
    if (admin)
      api("/global-policy")
        .then((p) => setGlobalPolicy(JSON.stringify(p, null, 2)))
        .catch((e) => setError(e.message));
  }, [admin]);
  const refresh = () =>
    api("/areas")
      .then(setAreas)
      .catch((e) => setError(e.message));
  useEffect(() => {
    refresh();
  }, [rooms]);
  const open = async (type: string, item?: any) => {
    const request = ++openRequest.current;
    let newPolicy = {};
    if (type === "areas" && !item) {
      try {
        const config = await api<{
          defaultTimesAlongTop: boolean;
          newAreaPolicy: Record<string, unknown>;
        }>("/calendar/configuration");
        if (request !== openRequest.current) return;
        newPolicy = {
          ...config.newAreaPolicy,
          timesAlongTop: !!config.defaultTimesAlongTop,
        };
      } catch (error) {
        if (request === openRequest.current) setError(error.message);
        return;
      }
    }
    setKind(type);
    setEdit(
      item
        ? {
            ...item,
            policy: { ...item.policy },
            equipment: (item.equipment || []).join(", "),
            admin_emails: (item.admin_emails || []).join(", "),
            description: item.description || "",
            sort_key: item.sort_key || "",
            custom_fields: { ...item.custom_fields },
          }
        : {
            name: "",
            site: "",
            timezone: "Africa/Johannesburg",
            area_id: areas[0]?.id || "",
            active: true,
            restricted: false,
            capacity: 0,
            equipment: "",
            admin_emails: "",
            description: "",
            sort_key: "",
            policy: newPolicy,
            custom_fields: {},
            room_field_definitions: [],
          },
    );
    setAdvanced(
      JSON.stringify(
        (type === "rooms" ? item?.room_policy : item?.policy) || newPolicy,
        null,
        2,
      ),
    );
    setPolicyChanges({});
    setPeriodRemap(null);
    setTab("settings");
    setFuture([]);
    setAck(false);
    setCode("");
    setPreview(null);
    setError("");
    setFutureLoading(!!item);
    setFieldsLoading(type === "rooms");
    if (type === "rooms") {
      try {
        const config = admin
          ? await api<RoomFieldConfiguration>("/room-fields")
          : {
              revision: item.room_fields_revision,
              definitions: item.room_field_definitions || [],
            };
        if (request === openRequest.current)
          setEdit((current) => ({
            ...current,
            room_field_definitions: config.definitions,
            room_fields_revision: config.revision,
          }));
      } catch (e) {
        if (request === openRequest.current) setError(e.message);
      } finally {
        if (request === openRequest.current) setFieldsLoading(false);
      }
    }
    if (item) {
      try {
        const reservations = await api("/" + type + "/" + item.id + "/future");
        if (request === openRequest.current) setFuture(reservations);
      } catch (e) {
        if (request === openRequest.current) setError(e.message);
      } finally {
        if (request === openRequest.current) setFutureLoading(false);
      }
    }
  };
  const remove = async () => {
    const currentName =
      (kind === "areas" ? areas : rooms).find((item) => item.id === edit.id)
        ?.name || edit.name;
    if (
      !window.confirm(
        `Delete ${currentName}? Only an empty ${kind === "areas" ? "area" : "room"} can be removed. Booking history is retained; deactivate rooms that have reservations.`,
      )
    )
      return;
    setSaving(true);
    setError("");
    try {
      await api("/" + kind + "/" + edit.id, "DELETE", {
        confirm_name: currentName,
      });
      setEdit(null);
      await refresh();
      onChange();
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };
  const save = async () => {
    setSaving(true);
    setError("");
    try {
      const policy = { ...JSON.parse(advanced), ...policyChanges };
      const data: any = {
        name: edit.name,
        active: edit.active,
        restricted: edit.restricted,
        policy,
        sort_key: edit.sort_key || "",
        admin_emails: edit.admin_emails?.trim()
          ? edit.admin_emails.split(",").map((value) => value.trim())
          : [],
      };
      if (kind === "areas")
        Object.assign(data, { site: edit.site, timezone: edit.timezone });
      else
        Object.assign(data, {
          area_id: edit.area_id,
          capacity: Number(edit.capacity),
          description: edit.description || "",
          custom_fields: Object.fromEntries(
            Object.entries(edit.custom_fields || {}).map(([key, value]) => {
              const field = edit.room_field_definitions?.find(
                (field) => field.key === key,
              );
              return [
                key,
                value === "" && ["integer", "decimal"].includes(field?.type)
                  ? field.nullable
                    ? null
                    : "0"
                  : value,
              ];
            }),
          ),
          room_fields_revision: edit.room_fields_revision,
          equipment: edit.equipment
            .split(",")
            .map((x) => x.trim())
            .filter(Boolean),
        });
      if (ack) data.ack_future = future.map((x) => x.id);
      if (periodRemap) data.period_remap = periodRemap;
      await api(
        "/" + kind + (edit.id ? "/" + edit.id : ""),
        edit.id ? "PUT" : "POST",
        data,
      );
      setEdit(null);
      refresh();
      onChange();
    } catch (e) {
      setError(e.message);
      if (e.body?.period_transition) {
        setRemapStale((value) => value + 1);
        setAck(false);
        try {
          setFuture(await api("/" + kind + "/" + edit.id + "/future"));
        } catch {
          /* Keep the failed save and original draft visible for retry. */
        }
      }
      if (e.body?.future) {
        setFuture(e.body.future);
        setAck(false);
      }
    } finally {
      setSaving(false);
    }
  };
  const changePolicy = (key: string, value: any) => {
    setEdit((current) => ({
      ...current,
      policy: { ...current.policy, [key]: value },
    }));
    setPolicyChanges((current) => ({ ...current, [key]: value }));
  };
  const loadTab = async (value: string) => {
    setTab(value);
    setError("");
    if (!edit?.id || kind !== "rooms") return;
    try {
      if (value === "devices") {
        setDevices(await api("/rooms/" + edit.id + "/devices"));
        setPreview(await api("/rooms/" + edit.id + "/display-preview"));
      }
      if (value === "audit")
        setAudit(await api("/rooms/" + edit.id + "/audit"));
      if (value === "grants") {
        setDirectory(await api("/directory"));
        setGrants(await api("/rooms/" + edit.id + "/grants"));
      }
    } catch (e) {
      setError(e.message);
    }
  };
  const displayUrl = edit?.id
    ? new URL(
        bookingBase.replace(/\/api\/booking$/, "") +
          "/boardroom-display/" +
          edit.id,
        window.location.origin,
      ).href
    : "";
  return (
    <div className="space-y-6">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {admin && (
          <>
            <Button variant="outline" onClick={() => open("areas")}>
              Add site / area
            </Button>
            <Button onClick={() => open("rooms")} disabled={!areas.length}>
              Add room
            </Button>
            <BookingRoomFieldSettings onChange={onChange} />
          </>
        )}
      </div>
      {admin && (
        <section className="rounded-lg border bg-card p-4">
          <h2 className="mb-3 font-semibold">Sites and areas</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {areas.map((a) => (
              <button
                key={a.id}
                className="rounded-lg border p-3 text-left hover:bg-muted"
                onClick={() => open("areas", a)}
              >
                <span className="block font-medium">
                  {a.site} · {a.name}
                </span>
                <span className="text-sm text-muted-foreground">
                  {a.timezone} · {a.active ? "Active" : "Inactive"}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
      <section className="rounded-lg border bg-card p-4">
        <h2 className="mb-3 font-semibold">Rooms and wall displays</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rooms
            .filter((r) => r.permissions.manage)
            .map((r) => (
              <button
                key={r.id}
                className="rounded-lg border p-4 text-left hover:bg-muted"
                onClick={() => open("rooms", r)}
              >
                <span className="block font-semibold">{r.name}</span>
                <span className="mt-1 block text-sm text-muted-foreground">
                  {r.area_name} · Capacity {r.capacity}
                </span>
                <span className="mt-2 block text-xs">
                  {r.active ? "Active" : "Inactive"} ·{" "}
                  {r.restricted ? "Restricted" : "Open to active users"}
                </span>
              </button>
            ))}
        </div>
      </section>
      {admin && <BookingNoticeEditor />}
      {admin && <BookingCalendarSettings rooms={rooms} onChange={onChange} />}
      {admin && (
        <details className="rounded-lg border bg-card p-4">
          <summary className="cursor-pointer font-semibold">
            Global booking quotas and policies
          </summary>
          <p className="my-3 text-sm text-muted-foreground">
            Apply quotas across every room, for example quotas:
            day/week/month/year/future with count or minutes.
            preventSimultaneous prevents one employee reserving multiple rooms
            at the same time.
          </p>
          {globalDraft && (
            <BookingQuotaPolicy
              policy={globalDraft}
              onChange={(key, value) => {
                setGlobalPolicy(
                  JSON.stringify({ ...globalDraft, [key]: value }, null, 2),
                );
                setGlobalMessage("");
              }}
            />
          )}
          <Textarea
            className="mt-3"
            aria-label="Global booking policy"
            rows={7}
            value={globalPolicy}
            onChange={(e) => {
              setGlobalPolicy(e.target.value);
              setGlobalMessage("");
            }}
          />
          <Button
            className="mt-3"
            disabled={globalSaving}
            onClick={async () => {
              setGlobalSaving(true);
              setGlobalMessage("");
              setError("");
              try {
                await api("/global-policy", "PUT", JSON.parse(globalPolicy));
                setGlobalMessage("Global booking policy saved");
              } catch (e) {
                setError(e.message);
              } finally {
                setGlobalSaving(false);
              }
            }}
          >
            {globalSaving ? "Saving?" : "Save global policy"}
          </Button>
          {globalMessage && (
            <p role="status" className="mt-2 text-sm">
              {globalMessage}
            </p>
          )}
        </details>
      )}
      {admin && (
        <section className="rounded-lg border bg-card p-4">
          <h2 className="font-semibold">MRBS migration dry run</h2>
          <p className="my-2 text-sm text-muted-foreground">
            Upload a data-only JSON export with areas, rooms, entries, repeats
            and owner mappings. Passwords are rejected. This review does not
            write any records.
          </p>
          <Input
            aria-label="MRBS export"
            type="file"
            accept=".json,application/json"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) {
                if (f.size > 8 * 1024 * 1024) {
                  setError("Export exceeds 8 MB");
                  return;
                }
                setMigration(await f.text());
              }
            }}
          />
          <Button
            className="mt-3"
            disabled={!migration || saving}
            onClick={async () => {
              setSaving(true);
              try {
                setMigrationResult(
                  await api(
                    "/imports/mrbs/dry-run",
                    "POST",
                    JSON.parse(migration),
                  ),
                );
                setError("");
              } catch (e) {
                setError(e.message);
              } finally {
                setSaving(false);
              }
            }}
          >
            Run dry run
          </Button>
          {migrationResult && (
            <div role="status" className="mt-3 space-y-2 text-sm">
              <p>
                {migrationResult.counts.areas} areas ·{" "}
                {migrationResult.counts.rooms} rooms ·{" "}
                {migrationResult.counts.series} series ·{" "}
                {migrationResult.counts.bookings} bookings
              </p>
              <p>
                {migrationResult.unmatched.length} unmatched owners ·{" "}
                {migrationResult.conflicts.length} conflicts ·{" "}
                {migrationResult.errors.length} mapping errors
              </p>
              <pre className="max-h-72 overflow-auto rounded bg-muted p-3">
                {JSON.stringify(
                  {
                    unmatched: migrationResult.unmatched,
                    conflicts: migrationResult.conflicts,
                    errors: migrationResult.errors,
                  },
                  null,
                  2,
                )}
              </pre>
            </div>
          )}
        </section>
      )}
      <BookingCalendarImport rooms={rooms} onChange={onChange} />
      <Dialog
        open={!!edit}
        onOpenChange={(o) => {
          if (!o && !saving) {
            openRequest.current++;
            setEdit(null);
            setFutureLoading(false);
          }
        }}
      >
        <DialogContent className="max-h-[95dvh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>
              {edit?.id ? "Manage" : "Add"} {kind === "areas" ? "area" : "room"}
              {edit?.name ? " · " + edit.name : ""}
            </DialogTitle>
            <DialogDescription>
              Changes retain historical bookings. Review future reservations
              before changing availability.
            </DialogDescription>
          </DialogHeader>
          {edit && (
            <>
              <nav className="flex flex-wrap gap-2">
                {[
                  "settings",
                  ...(edit.id && kind === "rooms"
                    ? ["grants", "devices", "audit"]
                    : []),
                ].map((t) => (
                  <Button
                    key={t}
                    variant={tab === t ? "default" : "outline"}
                    onClick={() => loadTab(t)}
                  >
                    {t === "grants"
                      ? "Access policy"
                      : t === "devices"
                        ? "Wall displays"
                        : t === "audit"
                          ? "Audit history"
                          : "Settings"}
                  </Button>
                ))}
              </nav>
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              {tab === "settings" && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    save();
                  }}
                  className="space-y-4"
                >
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-sm">
                      Name
                      <Input
                        required
                        maxLength={120}
                        value={edit.name}
                        onChange={(e) =>
                          setEdit({ ...edit, name: e.target.value })
                        }
                      />
                    </label>
                    {kind === "areas" ? (
                      <>
                        <label className="text-sm">
                          Site
                          <Input
                            required
                            value={edit.site}
                            onChange={(e) =>
                              setEdit({ ...edit, site: e.target.value })
                            }
                          />
                        </label>
                        <label className="text-sm">
                          Timezone
                          <Input
                            required
                            value={edit.timezone}
                            onChange={(e) => {
                              setEdit({ ...edit, timezone: e.target.value });
                              setAck(false);
                            }}
                          />
                        </label>
                      </>
                    ) : (
                      <>
                        <label className="text-sm">
                          Area
                          <select
                            aria-label="Room area"
                            required
                            disabled={!!edit.id && !admin}
                            className={select + " w-full"}
                            value={edit.area_id}
                            onChange={(e) => {
                              setEdit({ ...edit, area_id: e.target.value });
                              setAck(false);
                            }}
                          >
                            {areas.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.site} · {a.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="text-sm">
                          Capacity
                          <Input
                            type="number"
                            min="0"
                            value={edit.capacity}
                            onChange={(e) =>
                              setEdit({ ...edit, capacity: +e.target.value })
                            }
                          />
                        </label>
                        <label className="text-sm">
                          Equipment (comma separated)
                          <Input
                            value={edit.equipment}
                            onChange={(e) =>
                              setEdit({ ...edit, equipment: e.target.value })
                            }
                          />
                        </label>
                      </>
                    )}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-sm">
                      Sort key
                      <Input
                        aria-label="Sort key"
                        maxLength={120}
                        value={edit.sort_key}
                        onChange={(e) =>
                          setEdit({ ...edit, sort_key: e.target.value })
                        }
                      />
                    </label>
                    <p className="self-end text-sm text-muted-foreground">
                      List order uses the sort key before the name, within the{" "}
                      {kind === "areas" ? "site" : "area"}.
                    </p>
                  </div>
                  {kind === "rooms" && (
                    <label className="block text-sm">
                      Room description
                      <Textarea
                        aria-label="Room description"
                        maxLength={2000}
                        value={edit.description}
                        onChange={(e) =>
                          setEdit({ ...edit, description: e.target.value })
                        }
                      />
                    </label>
                  )}
                  {kind === "rooms" && (
                    <>
                      {fieldsLoading ? (
                        <p
                          role="status"
                          className="text-sm text-muted-foreground"
                        >
                          Loading additional room fields…
                        </p>
                      ) : (
                        <RoomFieldsForm
                          definitions={edit.room_field_definitions || []}
                          values={edit.custom_fields || {}}
                          onChange={(values) =>
                            setEdit((current) => ({
                              ...current,
                              custom_fields: values,
                            }))
                          }
                        />
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={saving || fieldsLoading}
                        onClick={async () => {
                          if (
                            !window.confirm(
                              "Reload saved room fields? Unsaved additional room values will be discarded. Other room settings will be kept.",
                            )
                          )
                            return;
                          setFieldsLoading(true);
                          try {
                            const data = await api<BookingRoom[]>(
                                "/rooms?include_inactive=true",
                              ),
                              current = data.find(
                                (room) => room.id === edit.id,
                              );
                            const config = admin
                              ? await api<RoomFieldConfiguration>(
                                  "/room-fields",
                                )
                              : {
                                  definitions:
                                    current?.room_field_definitions || [],
                                  revision: current?.room_fields_revision,
                                };
                            setEdit((previous) => ({
                              ...previous,
                              custom_fields: current?.custom_fields || {},
                              room_field_definitions: config.definitions,
                              room_fields_revision: config.revision,
                            }));
                            setError("");
                          } catch (e) {
                            setError(e.message);
                          } finally {
                            setFieldsLoading(false);
                          }
                        }}
                      >
                        Reload saved room fields
                      </Button>
                    </>
                  )}
                  <label className="block text-sm">
                    Contact email addresses
                    <Textarea
                      aria-label="Contact email addresses"
                      maxLength={65535}
                      value={edit.admin_emails}
                      onChange={(e) =>
                        setEdit({ ...edit, admin_emails: e.target.value })
                      }
                    />
                  </label>
                  <p className="text-sm text-muted-foreground">
                    Separate addresses with commas. People with availability
                    access can read these contacts. Use Access policy to grant
                    room permissions.
                  </p>
                  <div className="flex flex-wrap gap-4">
                    {[
                      ["active", "Active"],
                      ["restricted", "Restricted to explicit access grants"],
                    ].map(([key, label]) => (
                      <label
                        key={key}
                        className="flex items-center gap-2 text-sm"
                      >
                        <input
                          type="checkbox"
                          checked={edit[key]}
                          onChange={(e) =>
                            setEdit({ ...edit, [key]: e.target.checked })
                          }
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                  <fieldset className="grid gap-3 rounded-lg border p-4 sm:grid-cols-3">
                    <legend className="px-1 text-sm font-medium">
                      Booking policy (room values override the area)
                    </legend>
                    {[
                      ["open", "Opens", "time", "07:00"],
                      ["close", "Closes", "time", "19:00"],
                      ["slotMinutes", "Slot length (minutes)", "number", 30],
                      [
                        "defaultDurationMinutes",
                        "Default clock duration (minutes)",
                        "number",
                        60,
                      ],
                      [
                        "maxDurationMinutes",
                        "Maximum duration (minutes)",
                        "number",
                        480,
                      ],
                      [
                        "minAdvanceMinutes",
                        "Minimum notice (minutes)",
                        "number",
                        0,
                      ],
                      [
                        "maxAdvanceDays",
                        "Maximum advance (days)",
                        "number",
                        365,
                      ],
                      [
                        "minCancelMinutes",
                        "Cancellation notice (minutes)",
                        "number",
                        0,
                      ],
                      [
                        "maxCancelDays",
                        "Maximum cancellation advance (days)",
                        "number",
                        3650,
                      ],
                    ].map(([key, label, type, fallback]) => (
                      <div key={key} className="text-sm">
                        <label htmlFor={"booking-policy-" + key}>{label}</label>
                        <Input
                          className="[color-scheme:light] dark:[color-scheme:dark]"
                          id={"booking-policy-" + key}
                          type={String(type)}
                          step={type === "time" ? 1 : "any"}
                          min={
                            [
                              "slotMinutes",
                              "maxDurationMinutes",
                              "defaultDurationMinutes",
                            ].includes(String(key))
                              ? 1 / 60
                              : undefined
                          }
                          disabled={periodPolicy[key] === null}
                          value={
                            periodPolicy[key] === "24:00"
                              ? "00:00"
                              : (periodPolicy[key] ?? fallback)
                          }
                          onChange={(e) =>
                            changePolicy(
                              String(key),
                              type === "number"
                                ? +e.target.value
                                : e.target.value,
                            )
                          }
                        />
                        {[
                          "maxDurationMinutes",
                          "minAdvanceMinutes",
                          "maxAdvanceDays",
                          "minCancelMinutes",
                          "maxCancelDays",
                        ].includes(String(key)) && (
                          <label className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                            <input
                              type="checkbox"
                              aria-label={"Disable " + label}
                              checked={periodPolicy[key] === null}
                              onChange={(e) =>
                                changePolicy(
                                  String(key),
                                  e.target.checked ? null : fallback,
                                )
                              }
                            />
                            No limit
                          </label>
                        )}
                        {key === "close" && edit.policy.close === "24:00" && (
                          <p className="mt-1 text-xs text-muted-foreground">
                            Midnight at the end of the day
                          </p>
                        )}
                      </div>
                    ))}
                  </fieldset>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={
                        periodPolicy.open === "00:00" &&
                        periodPolicy.close === "24:00"
                      }
                      onChange={(e) => {
                        changePolicy("open", "00:00");
                        changePolicy(
                          "close",
                          e.target.checked ? "24:00" : "19:00",
                        );
                      }}
                    />
                    Open 24 hours
                  </label>
                  <BookingSlotPolicy
                    policy={periodPolicy}
                    onChange={(policy) => {
                      changePolicy("forceSlots", policy.forceSlots);
                      changePolicy("slotAlignment", policy.slotAlignment);
                    }}
                  />
                  <div className="grid gap-3 sm:grid-cols-2">
                    {[
                      ["approvals", "Require room approval"],
                      ["defaultAllDay", "Default bookings to All day"],
                      ["allowOwnChanges", "Allow owners to edit/cancel"],
                      ["privateEnabled", "Allow privacy selection"],
                      ["privateDefault", "Private by default"],
                      ["privateMandatory", "Require privacy default for employees"],
                      [
                        "approvedImmutable",
                        "Lock approved bookings for owners",
                      ],
                      [
                        "allowMultiDay",
                        "Allow reservations across multiple days",
                      ],
                      ["allowMultiRoom", "Allow bookings with other rooms"],
                      [
                        "allowRepeats",
                        "Allow employees to create repeating bookings",
                      ],
                      [
                        "measureMaxToStart",
                        "Measure maximum advance to booking start",
                      ],
                    ].map(([key, label]) => (
                      <label
                        key={key}
                        className="flex items-center gap-2 text-sm"
                      >
                        <input
                          type="checkbox"
                          checked={
                            periodPolicy[key] ??
                            [
                              "privateEnabled",
                              "allowOwnChanges",
                              "allowMultiRoom",
                              "allowRepeats",
                              "measureMaxToStart",
                            ].includes(key)
                          }
                          onChange={(e) => changePolicy(key, e.target.checked)}
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                  <label className="block text-sm">
                    Privacy display override
                    <select
                      className={select}
                      value={periodPolicy.privateOverride || "none"}
                      onChange={(event) => changePolicy("privateOverride", event.target.value)}
                    >
                      <option value="none">Use each booking's privacy choice</option>
                      <option value="private">Treat every booking as private</option>
                      <option value="public">Treat every booking as public</option>
                    </select>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      Detail permissions still apply. This changes display without rewriting saved privacy choices.
                    </span>
                  </label>
                  {kind === "areas" && (
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={!!edit.policy.timesAlongTop}
                        onChange={(event) =>
                          changePolicy("timesAlongTop", event.target.checked)
                        }
                      />
                      Show times across the top in Day and single-room Week
                      calendars
                    </label>
                  )}
                  <BookingPeriodPolicy
                    periods={periodPolicy.periods}
                    onChange={(value) => changePolicy("periods", value)}
                  />
                  {!!periodPolicy.periods?.length && (
                    <div className="block text-sm">
                      <label htmlFor="booking-max-periods">
                        Maximum duration (periods)
                      </label>
                      <Input
                        id="booking-max-periods"
                        type="number"
                        min="1"
                        max="21900"
                        step="1"
                        disabled={periodPolicy.maxDurationPeriods == null}
                        value={periodPolicy.maxDurationPeriods ?? ""}
                        onChange={(event) =>
                          changePolicy(
                            "maxDurationPeriods",
                            Number(event.target.value),
                          )
                        }
                      />
                      <label className="mt-1 flex items-center gap-2 text-xs">
                        <input
                          type="checkbox"
                          aria-label="No period duration limit"
                          checked={periodPolicy.maxDurationPeriods == null}
                          onChange={(event) =>
                            changePolicy(
                              "maxDurationPeriods",
                              event.target.checked ? null : 2,
                            )
                          }
                        />{" "}
                        No period duration limit
                      </label>
                    </div>
                  )}
                  {!!periodPolicy.periods?.length && (
                    <label className="block text-sm">
                      Period booking day opens at
                      <Input
                        aria-label="Period booking day opens at"
                        type="time"
                        step="1"
                        value={periodPolicy.periodBookingOpens || "00:00"}
                        onChange={(event) =>
                          changePolicy("periodBookingOpens", event.target.value)
                        }
                      />
                      <span className="text-xs text-muted-foreground">
                        Period advance and cancellation limits use whole days.
                        Clock mappings do not change the reserved period units.
                      </span>
                    </label>
                  )}
                  <BookingQuotaPolicy
                    policy={periodPolicy}
                    onChange={changePolicy}
                  />
                  <BookingEntryFieldPolicy
                    value={customFields}
                    inherited={inheritedCustomFields}
                    canInherit={kind === "rooms"}
                    draftValid={customFieldDraft !== null}
                    onChange={(value) => changePolicy("customFields", value)}
                  />
                  <details className="rounded border p-3">
                    <summary className="cursor-pointer text-sm font-medium">
                      Advanced booking policies
                    </summary>
                    <p className="my-2 text-xs text-muted-foreground">
                      JSON policy options: periods (name, optional paired
                      start/end clock mappings), types, holidays (YYYY-MM-DD),
                      weekdays (0–6), quotas by day/week/month/year/future
                      (count/minutes), customFields (stable key, label, required, hidden, type,
                      ordered options, default and help),
                      exemptTypes, quotaCountExemptTypes,
                      quotaDurationExemptTypes, reminderIntervalMinutes and
                      workingDays. Changed controls above take precedence;
                      unchanged values retain inheritance.
                    </p>
                    <Textarea
                      aria-label="Advanced booking policies"
                      rows={10}
                      value={advanced}
                      onChange={(e) => changeAdvanced(e.target.value)}
                    />
                  </details>
                  {movedRoom && (
                    <p role="status" className="rounded-lg border p-3 text-sm">
                      Moving to {targetArea?.site} · {targetArea?.name}.
                      Bookings retain their reserved instants unless you review
                      and apply a period remap below; local times follow the
                      destination timezone. Its inherited policies and access
                      restrictions apply immediately. Review the current and
                      proposed times below.
                    </p>
                  )}
                  {futureLoading && (
                    <p role="status" className="text-sm text-muted-foreground">
                      Loading all future reservations…
                    </p>
                  )}
                  {future.length > 0 && (
                    <div className="rounded border border-amber-500 p-3">
                      <h3 className="text-sm font-medium">
                        Future reservations affected ({future.length})
                      </h3>
                      <ul
                        tabIndex={0}
                        aria-label="Future reservation review"
                        className="my-2 max-h-40 overflow-y-auto text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                      >
                        {future.map((b) => (
                          <li key={b.id}>
                            {b.room_name && (
                              <span className="font-medium">
                                {b.room_name} ·{" "}
                              </span>
                            )}
                            {b.title || "Reserved"}
                            {b.period_mode ? (
                              <span className="block text-muted-foreground">
                                {b.period_range ||
                                  "Period mapping requires review"}
                                {" · "}
                                {b.period_start_date || b.start?.slice(0, 10)}
                                {b.period_end_date !== b.period_start_date &&
                                  ` through ${b.period_end_date}`}
                                {" · "}
                                {b.timezone}
                              </span>
                            ) : (
                              <span className="block text-muted-foreground">
                                {DateTime.fromISO(
                                  b.start ||
                                    new Date(
                                      Number(b.start_utc_ms),
                                    ).toISOString(),
                                  {
                                    zone:
                                      b.timezone ||
                                      originalRoom?.timezone ||
                                      edit.timezone,
                                  },
                                ).toLocaleString(DateTime.DATETIME_MED)}
                                {" – "}
                                {DateTime.fromISO(
                                  b.end ||
                                    new Date(
                                      Number(b.end_utc_ms),
                                    ).toISOString(),
                                  {
                                    zone:
                                      b.timezone ||
                                      originalRoom?.timezone ||
                                      edit.timezone,
                                  },
                                ).toLocaleString(DateTime.DATETIME_MED)}
                                {" · "}
                                {b.timezone ||
                                  originalRoom?.timezone ||
                                  edit.timezone}
                              </span>
                            )}
                            {!b.period_mode &&
                              (kind === "areas"
                                ? edit.timezone
                                : targetArea?.timezone) !==
                                (b.timezone || originalRoom?.timezone) && (
                                <span className="block text-sm">
                                  After change:{" "}
                                  {DateTime.fromISO(
                                    b.start ||
                                      new Date(
                                        Number(b.start_utc_ms),
                                      ).toISOString(),
                                    {
                                      zone:
                                        kind === "areas"
                                          ? edit.timezone
                                          : targetArea?.timezone,
                                    },
                                  ).toLocaleString(DateTime.DATETIME_MED)}
                                  {" · "}
                                  {kind === "areas"
                                    ? edit.timezone
                                    : targetArea?.timezone}
                                  {" · ends "}
                                  {DateTime.fromISO(
                                    b.end ||
                                      new Date(
                                        Number(b.end_utc_ms),
                                      ).toISOString(),
                                    {
                                      zone:
                                        kind === "areas"
                                          ? edit.timezone
                                          : targetArea?.timezone,
                                    },
                                  ).toLocaleString(DateTime.DATETIME_MED)}
                                </span>
                              )}
                          </li>
                        ))}
                      </ul>
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={ack}
                          onChange={(e) => setAck(e.target.checked)}
                        />
                        I have reviewed these future bookings.
                      </label>
                    </div>
                  )}
                  {canChangePeriods && (
                    <BookingPeriodRemap
                      kind={kind}
                      id={edit.id}
                      target={remapTarget}
                      disabled={saving}
                      stale={remapStale}
                      onChange={setPeriodRemap}
                    />
                  )}
                  <Button
                    disabled={
                      saving ||
                      futureLoading ||
                      fieldsLoading ||
                      (kind === "rooms" && !edit.room_fields_revision) ||
                      (future.length > 0 && !ack)
                    }
                  >
                    {saving ? "Saving…" : "Save settings"}
                  </Button>
                  {edit.id && (
                    <div className="space-y-2 rounded-lg border p-3">
                      <p className="text-sm text-muted-foreground">
                        Delete only an empty{" "}
                        {kind === "areas"
                          ? "area with no rooms"
                          : "room with no booking history"}
                        . Deactivation retains reservations and history.
                      </p>
                      <Button
                        type="button"
                        variant="destructive"
                        disabled={saving || futureLoading || future.length > 0}
                        onClick={remove}
                      >
                        Delete {kind === "areas" ? "area" : "room"}
                      </Button>
                    </div>
                  )}
                </form>
              )}
              {tab === "grants" && (
                <div className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    Administrators manage all rooms. Editor status grants no
                    booking administration. Group membership is checked on every
                    request. Restricted areas require a matching area grant too.
                  </p>
                  {admin && (
                    <label className="text-sm">
                      Grant scope{" "}
                      <select
                        className={select}
                        value={grantScope}
                        onChange={(e) => setGrantScope(e.target.value)}
                      >
                        <option value="room">Room</option>
                        <option value="area">Area</option>
                      </select>
                    </label>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <select
                      aria-label="Grant subject type"
                      className={select}
                      value={subjectType}
                      onChange={(e) => {
                        setSubjectType(e.target.value);
                        setSubject("");
                      }}
                    >
                      <option value="group">Group</option>
                      <option value="user">User</option>
                    </select>
                    <select
                      aria-label="Grant subject"
                      className={select}
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                    >
                      <option value="">Select…</option>
                      {(subjectType === "group"
                        ? directory.groups
                        : directory.users
                      ).map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                          {x.email ? " · " + x.email : ""}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Grant permission"
                      className={select}
                      value={permission}
                      onChange={(e) => setPermission(e.target.value)}
                    >
                      {[
                        "availability",
                        "details",
                        "book",
                        "approve",
                        "manage",
                      ].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                    <Button
                      disabled={!subject}
                      onClick={() =>
                        setGrants([
                          ...grants,
                          {
                            id: crypto.randomUUID(),
                            scope_type: grantScope,
                            subject_type: subjectType,
                            subject_id: subject,
                            permission,
                          },
                        ])
                      }
                    >
                      Add grant
                    </Button>
                  </div>
                  <ul className="space-y-2">
                    {grants.map((g) => (
                      <li
                        key={g.id}
                        className="flex items-center justify-between gap-2 rounded border p-2 text-sm"
                      >
                        {g.scope_type} ·{" "}
                        {(g.subject_type === "user"
                          ? directory.users
                          : directory.groups
                        ).find((x) => x.id === g.subject_id)?.name ||
                          g.subject_id}{" "}
                        · {g.permission}
                        <Button
                          variant="ghost"
                          disabled={g.scope_type === "area" && !admin}
                          onClick={() =>
                            setGrants(grants.filter((x) => x.id !== g.id))
                          }
                        >
                          Remove
                        </Button>
                      </li>
                    ))}
                  </ul>
                  <Button
                    onClick={async () => {
                      try {
                        await api("/rooms/" + edit.id + "/grants", "PUT", {
                          scope: grantScope,
                          grants: grants
                            .filter((g) => g.scope_type === grantScope)
                            .map(
                              ({ subject_type, subject_id, permission }) => ({
                                subject_type,
                                subject_id,
                                permission,
                              }),
                            ),
                        });
                        onChange();
                        loadTab("grants");
                      } catch (e) {
                        setError(e.message);
                      }
                    }}
                  >
                    Save access policy
                  </Button>
                </div>
              )}
              {tab === "devices" && (
                <div className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    The stable room URL contains no credential. Pairing codes
                    expire after ten minutes. Rotation and revocation disconnect
                    the previous tablet credential.
                  </p>
                  <label className="block text-sm">
                    Stable display URL
                    <Input readOnly value={displayUrl} />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      onClick={() =>
                        navigator.clipboard
                          .writeText(displayUrl)
                          .catch(() =>
                            setError(
                              "Copy failed; select and copy the URL above.",
                            ),
                          )
                      }
                    >
                      Copy URL
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() =>
                        window.open(displayUrl, "_blank", "noopener")
                      }
                    >
                      Open display
                    </Button>
                    <Button
                      onClick={async () => {
                        try {
                          const result = await api(
                            "/rooms/" + edit.id + "/devices",
                            "POST",
                            { name: "Wall tablet" },
                          );
                          setCode(result.code);
                          await loadTab("devices");
                        } catch (e) {
                          setError(e.message);
                        }
                      }}
                    >
                      Pair new tablet
                    </Button>
                  </div>
                  {code && (
                    <p role="status" className="rounded border bg-muted p-4">
                      Pairing code:{" "}
                      <strong className="select-all font-mono text-lg">
                        {code}
                      </strong>
                    </p>
                  )}
                  {preview && (
                    <div className="rounded-xl bg-primary p-5 text-primary-foreground">
                      <p className="text-xs uppercase tracking-wider">
                        Display preview
                      </p>
                      <h3 className="mt-2 text-2xl font-semibold">
                        {preview.room}
                      </h3>
                      <p className="my-3 text-3xl">{preview.status}</p>
                      <p className="text-sm">
                        {preview.timezone} · {preview.blocks.length} reserved
                        blocks today
                      </p>
                    </div>
                  )}
                  <ul className="space-y-2">
                    {devices.map((d) => (
                      <li
                        key={d.id}
                        className="flex flex-wrap items-center gap-3 rounded border p-3 text-sm"
                      >
                        <span className="mr-auto">
                          {d.name} ·{" "}
                          {d.revoked
                            ? "Revoked"
                            : d.last_seen
                              ? "Paired"
                              : "Awaiting pairing"}
                        </span>
                        {["rotate", "revoke"].map((action) => (
                          <Button
                            key={action}
                            variant="outline"
                            onClick={async () => {
                              try {
                                const result = await api(
                                  "/rooms/" +
                                    edit.id +
                                    "/devices/" +
                                    d.id +
                                    "/" +
                                    action,
                                  "POST",
                                  {},
                                );
                                setCode(result.code || "");
                                loadTab("devices");
                              } catch (e) {
                                setError(e.message);
                              }
                            }}
                          >
                            {action === "rotate" ? "Rotate" : "Revoke"}
                          </Button>
                        ))}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {tab === "audit" && (
                <div className="space-y-2">
                  {audit.length ? (
                    audit.map((a) => (
                      <div key={a.id} className="rounded border p-3 text-sm">
                        <p className="font-medium">
                          {a.action} ·{" "}
                          {a.actor || "Account no longer available"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {new Date(a.created_at).toLocaleString()}
                        </p>
                        <p className="mt-1 break-words text-xs">
                          {typeof a.details === "string"
                            ? a.details
                            : JSON.stringify(a.details)}
                        </p>
                      </div>
                    ))
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      No audit events yet.
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
