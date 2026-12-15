import { lazy, Suspense, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { bookingRequest, type BookingRoom } from "@/lib/booking-api";
import { Button } from "@/components/ui/button";
const Boardrooms = lazy(() => import("@/pages/Boardrooms"));

export function useBoardroomAccess() {
  const { user } = useAuth();
  const [rooms, setRooms] = useState<BookingRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let current = true;
    setLoading(true);
    setRooms([]);
    setError("");
    const refresh = () => bookingRequest<BookingRoom[]>("/rooms?include_inactive=true")
      .then((value) => { if (current) setRooms(value); })
      .catch((e) => { if (current) setError(e.message); })
      .finally(() => { if (current) setLoading(false); });
    void refresh();
    window.addEventListener("focus", refresh);
    return () => { current = false; window.removeEventListener("focus", refresh); };
  }, [user?.id, user?.role, version]);
  return {
    loading, error, retry: () => setVersion((value) => value + 1),
    reports: user?.role === "admin" || rooms.length > 0,
    manage: user?.role === "admin" || rooms.some((room) => room.permissions.manage),
    approve: rooms.some((room) => room.permissions.approve),
  };
}

export default function BoardroomAdministration() {
  const access = useBoardroomAccess();
  const [params, setParams] = useSearchParams();
  const view = params.get("view") || (access.manage ? "rooms" : "reports");
  const allowed = view === "rooms" ? access.manage : view === "approvals" ? access.approve : view === "reports" && access.reports;
  return <section aria-labelledby="boardroom-admin-heading">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div><h1 id="boardroom-admin-heading" className="text-2xl font-semibold">Boardroom</h1>
        <p className="mt-1 text-sm text-muted-foreground">Room setup, booking approvals and reports.</p></div>
      <Button asChild variant="outline"><Link to="/boardrooms">Open booking calendar</Link></Button>
    </div>
    {access.loading ? <p role="status">Loading Boardroom access…</p> : access.error ?
      <div role="alert">{access.error} <Button variant="outline" onClick={access.retry}>Retry</Button></div> : <>
      <nav aria-label="Boardroom administration" className="mb-4 flex flex-wrap gap-2">
        {[
          ...(access.manage ? [["rooms", "Room setup"]] : []),
          ...(access.approve ? [["approvals", "Approvals"]] : []),
          ...(access.reports ? [["reports", "Reports"]] : []),
        ].map(([key, label]) => <Button key={key} variant={view === key ? "default" : "outline"} aria-current={view === key ? "page" : undefined}
          onClick={() => setParams({ section: "boardroom", view: key })}>{label}</Button>)}
      </nav>
      {allowed ? <Suspense fallback={<p role="status">Loading Boardroom section…</p>}><Boardrooms key={view} adminView={view as "rooms" | "reports" | "approvals"} /></Suspense> :
        <p role="alert">You do not have access to this Boardroom section. Choose an authorised section or return to the booking calendar.</p>}
    </>}
  </section>;
}
