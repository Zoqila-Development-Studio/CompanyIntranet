import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { bookingRequest, type BookingRoom } from "@/lib/booking-api";

// Navigation is derived from the same current room permissions as the API.
// Keep only the boolean; room metadata and grants remain server-owned.
export function useBookingAccess() {
  const { user } = useAuth();
  const owner = user ? `${user.id}:${user.role}` : "";
  const [access, setAccess] = useState({ owner: "", allowed: false });
  useEffect(() => {
    if (!user) return;
    let active = true,
      request = 0;
    const refresh = async () => {
      const current = ++request;
      try {
        // Inactive rooms can still contain the employee's authorised history.
        const rooms = await bookingRequest<BookingRoom[]>(
          "/rooms?include_inactive=true",
        );
        if (active && current === request)
          setAccess({
            owner,
            allowed:
              user.role === "admin" ||
              rooms.some(
                (r) => r.permissions.availability || r.permissions.manage,
              ),
          });
      } catch {
        if (active && current === request) setAccess({ owner, allowed: false });
      }
    };
    const visible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    refresh();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", visible);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [owner]);
  return access.owner === owner && access.allowed;
}
