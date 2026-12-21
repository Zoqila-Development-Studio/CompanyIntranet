import { useEffect, useRef, useState } from "react";
import { DateTime } from "luxon";
import { authAPI, getAuthToken } from "@/lib/api";
import {
  bookingRequest,
  type BookingRoom,
  type Reservation,
} from "@/lib/booking-api";
import {
  reportDetailMatches,
  reportRoomAuthority,
  reportSessionIdentity,
} from "@/lib/booking-report-actions";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";

export type ReportDetailTarget = {
  id: string;
  room_id: string;
  revision: number;
};
export default function BookingReportDetails({
  target,
  room,
  authority,
  identity,
  onClose,
  onAccessChanged,
  onRoomChanged,
  onReturnFocus,
  returnLabel = "Back to report",
  contextName = "report",
}: {
  target: ReportDetailTarget;
  room?: BookingRoom;
  authority: string;
  identity: string;
  onClose: () => void;
  onAccessChanged: () => void;
  onRoomChanged: () => void;
  onReturnFocus: () => void;
  returnLabel?: string;
  contextName?: string;
}) {
  const sequence = useRef(0),
    latest = useRef("");
  const roomSnapshot = useRef(room),
    minimumRevision = useRef(target.revision);
  const key = JSON.stringify([target, authority, identity]);
  latest.current = key;
  const [state, setState] = useState<{
    key: string;
    loading: boolean;
    detail: Reservation | null;
    room?: BookingRoom;
    error: string;
  }>({ key: "", loading: true, detail: null, error: "" });
  async function load() {
    const current = ++sequence.current,
      requested = key,
      token = getAuthToken();
    const guard = () =>
      current === sequence.current &&
      requested === latest.current &&
      token === getAuthToken();
    setState({ key: requested, loading: true, detail: null, error: "" });
    try {
      const detail = await bookingRequest<Reservation>(
        "/reservations/" + encodeURIComponent(target.id),
      );
      if (!guard()) return;
      const currentRooms = await bookingRequest<BookingRoom[]>(
        "/rooms?include_inactive=true",
      );
      if (!guard()) return;
      const currentRoom = currentRooms.find(
        (item) => item.id === target.room_id,
      );
      if (!currentRoom?.permissions.availability) {
        onRoomChanged();
        throw Error(
          "You no longer have availability access to this room. Close and refresh the report.",
        );
      }
      if (
        reportRoomAuthority(currentRoom) !==
        reportRoomAuthority(roomSnapshot.current)
      ) {
        roomSnapshot.current = currentRoom;
        onRoomChanged();
        throw Error(
          "Room access or settings changed. Retry for current booking details; run the report again after closing.",
        );
      }
      const me = await authAPI.getCurrentUser();
      if (!guard()) return;
      if (!me.success || !me.data)
        throw Error(
          me.message ||
            "Current booking access could not be verified. Retry to check again.",
        );
      if (reportSessionIdentity(me.data) !== identity) {
        setState({
          key: requested,
          loading: false,
          detail: null,
          error:
            "Your access changed. Refresh the report before opening this booking.",
        });
        onAccessChanged();
        return;
      }
      if (
        !reportDetailMatches(
          { ...target, revision: minimumRevision.current },
          detail,
        )
      )
        throw Error(
          "This booking changed. Run the report again to refresh its room and revision.",
        );
      minimumRevision.current = detail.revision;
      setState({
        key: requested,
        loading: false,
        detail,
        room: currentRoom,
        error: "",
      });
    } catch (error) {
      if (guard())
        setState({
          key: requested,
          loading: false,
          detail: null,
          error: error.message || "Booking details could not be loaded.",
        });
    }
  }
  useEffect(() => {
    roomSnapshot.current = room;
    minimumRevision.current = target.revision;
    void load();
    const refresh = () => {
      if (document.hidden) {
        sequence.current++;
        setState({ key, loading: true, detail: null, error: "" });
      } else void load();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      sequence.current++;
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [key]);
  const detail = state.key === key ? state.detail : null;
  const visibleDetails =
    detail && Object.prototype.hasOwnProperty.call(detail, "notes");
  const currentRoom = state.room;
  const zone =
    detail?.timezone || currentRoom?.timezone || "Africa/Johannesburg";
  const clock = (value: string) =>
    DateTime.fromISO(value).setZone(zone).toLocaleString(DateTime.DATETIME_MED);
  const item = (label: string, value: unknown) => (
    <div key={label} className="min-w-0">
      <dt className="text-sm font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-1 whitespace-pre-wrap break-words">
        {String(value ?? "—")}
      </dd>
    </div>
  );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onReturnFocus();
        }}
        className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto sm:max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle>Booking details</DialogTitle>
          <DialogDescription>
            Current booking information is checked when opened, retried or
            resumed. Closing returns to the same {contextName} view.
          </DialogDescription>
        </DialogHeader>
        {(state.key !== key || state.loading) && (
          <p role="status">Checking current booking access…</p>
        )}
        {state.key === key && state.error && (
          <div role="alert" className="space-y-3 text-sm">
            <p>{state.error}</p>
            <Button variant="outline" onClick={() => void load()}>
              Retry booking details
            </Button>
          </div>
        )}
        {detail && (
          <div className="space-y-4">
            <h3 className="break-words text-lg font-semibold">
              {detail.title}
            </h3>
            <dl className="grid min-w-0 gap-4 sm:grid-cols-2">
              {item(
                "Room",
                currentRoom
                  ? `${currentRoom.area_name} / ${currentRoom.name}`
                  : "Current room",
              )}
              {detail.period_mode ? (
                <>
                  {item(
                    "Start",
                    `${detail.period_start_date} · ${detail.period_start || "Period boundary unavailable"}`,
                  )}
                  {item(
                    "End",
                    `${detail.period_end_date} · ${detail.period_end || "Period boundary unavailable"}`,
                  )}
                </>
              ) : (
                <>
                  {item("Start", clock(detail.start))}
                  {item("End", clock(detail.end))}
                </>
              )}
              {item("Timezone", zone)}
              {visibleDetails && (
                <>
                  {item("Status", detail.status)}
                  {item(
                    "Organiser",
                    detail.owner_name ||
                      detail.owner_email ||
                      "Unmatched account",
                  )}
                  {detail.owner_email &&
                    item("Organiser email", detail.owner_email)}
                  {item("Type", detail.type)}
                  {item("Privacy", detail.private ? "Private" : "Public")}
                  {item(
                    "Confirmation",
                    detail.confirmed ? "Confirmed" : "Tentative",
                  )}
                  {detail.period_mode &&
                    item("Reserved periods", detail.period_count)}
                  {item("Notes", detail.notes)}
                  {Object.entries(detail.fields || {}).map(([field, value]) =>
                    item(
                      currentRoom?.policy.customFields?.find(
                        (definition) => definition.key === field,
                      )?.label || field,
                      Object.prototype.hasOwnProperty.call(detail.field_labels || {}, field) ? detail.field_labels[field] : value,
                    ),
                  )}
                </>
              )}
            </dl>
            {visibleDetails && detail.revision > target.revision && (
              <p role="status" className="text-sm text-muted-foreground">
                This booking was updated since the {contextName}. Current
                details are shown.
              </p>
            )}
            {!visibleDetails && (
              <p className="text-sm text-muted-foreground">
                Only reserved time is available with your current access.
              </p>
            )}
          </div>
        )}
        <div>
          <Button variant="outline" onClick={onClose}>
            {returnLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
