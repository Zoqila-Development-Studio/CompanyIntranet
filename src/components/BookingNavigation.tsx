import { Link } from "react-router-dom";
import { CalendarDays } from "lucide-react";
import { useBookingAccess } from "@/hooks/useBookingAccess";
export default function BookingNavigation({
  collapsed = false,
}: {
  collapsed?: boolean;
}) {
  const allowed = useBookingAccess();
  if (!allowed) return null;
  return (
    <Link
      to="/boardrooms"
      title="Boardroom Booking"
      className="mx-3 mb-4 flex min-h-10 items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted"
    >
      <CalendarDays size={17} />
      {!collapsed && "Boardroom Booking"}
    </Link>
  );
}
