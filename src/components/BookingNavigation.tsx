import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays } from "lucide-react";
import { bookingRequest, type BookingRoom } from "@/lib/booking-api";
import { useAuth } from "@/contexts/AuthContext";
export default function BookingNavigation({collapsed=false}:{collapsed?:boolean}) {
  const {user}=useAuth();const [allowed,setAllowed]=useState(false);
  useEffect(()=>{let alive=true;setAllowed(false);if(user)bookingRequest<BookingRoom[]>('/rooms').then(rooms=>{if(alive)setAllowed(user.role==='admin'||rooms.length>0);}).catch(()=>{});return()=>{alive=false;};},[user?.id,user?.role]);
  if(!allowed)return null;
  return <Link to="/boardrooms" title="Boardroom Booking" className="mx-3 mb-4 flex min-h-10 items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted"><CalendarDays size={17}/>{!collapsed&&'Boardroom Booking'}</Link>;
}
