import { getAuthToken } from "./api";
export const bookingBase =
  (import.meta.env.VITE_API_URL || "").replace(/\/$/, "") + "/booking";
export class BookingApiError extends Error {
  constructor(
    public status: number,
    public body: any,
  ) {
    super(body.message || "Booking request failed");
  }
}
export async function bookingRequest<T = any>(
  path: string,
  method = "GET",
  data?: unknown,
): Promise<T> {
  if (!import.meta.env.VITE_API_URL)
    throw new BookingApiError(0, { message: "Backend not configured" });
  const response = await fetch(bookingBase + path, {
    method,
    headers: {
      Authorization: `Bearer ${getAuthToken()}`,
      "Content-Type": "application/json",
    },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
  });
  const result = await response.json();
  if (!response.ok || !result.success)
    throw new BookingApiError(response.status, result);
  return result.data;
}
export async function downloadBookingReport(
  query: URLSearchParams,
  format: string,
) {
  query.set("format", format);
  query.set("locale", navigator.language);
  const response = await fetch(bookingBase + "/reports?" + query, {
    headers: { Authorization: `Bearer ${getAuthToken()}` },
  });
  if (!response.ok) throw new Error("Report export failed");
  const url = URL.createObjectURL(await response.blob()),
    a = document.createElement("a");
  a.href = url;
  a.download = "boardroom-report." + (format === "ical" ? "ics" : format);
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export type RoomFieldValue = string | boolean | null;
export interface RoomFieldDefinition {
  key: string;
  label: string;
  type:
    | "text"
    | "textarea"
    | "boolean"
    | "integer"
    | "decimal"
    | "date"
    | "time"
    | "datetime";
  nullable: boolean;
  active: boolean;
  maxLength?: number;
  min?: string;
  max?: string;
  precision?: number;
  scale?: number;
  default?: RoomFieldValue;
  source_column?: string;
}
export interface RoomFieldConfiguration {
  revision: number;
  definitions: RoomFieldDefinition[];
}
export interface BookingEntryField {
  key: string;
  label: string;
  required: boolean;
  hidden?: boolean;
  type?: "text" | "textarea" | "select" | "datalist";
  options?: { value: string; label: string }[];
  default?: string;
  help?: string;
}
export interface BookingRoom {
  resolution_override?: {
    slotMinutes: number;
    savedSlotMinutes: number;
    savedClose: string;
  } | null;
  id: string;
  area_id: string;
  name: string;
  area_name: string;
  site: string;
  timezone: string;
  active: boolean;
  area_active: boolean;
  capacity: number;
  equipment: string[];
  description?: string;
  custom_fields?: Record<string, RoomFieldValue>;
  room_field_definitions?: RoomFieldDefinition[];
  room_fields_revision?: number;
  sort_key?: string;
  admin_emails?: string[];
  area_admin_emails?: string[];
  restricted: boolean;
  policy: any;
  permissions: {
    availability: boolean;
    details: boolean;
    book: boolean;
    approve: boolean;
    manage: boolean;
  };
}
export interface Reservation {
  period_mode?: "timed" | "untimed";
  period_range?: string;
  period_start?: string;
  period_end?: string;
  period_start_date?: string;
  period_end_date?: string;
  period_count?: number;
  period_clock_start?: string;
  period_clock_end?: string;
  id: string;
  room_id: string;
  room_name: string;
  timezone?: string;
  start: string;
  end: string;
  title: string;
  status: string;
  kind: string;
  revision: number;
  can_edit: boolean;
  can_edit_series?: boolean;
  series_id?: string;
  series_start?: string;
  series_end?: string;
  series_anchor_inferred?: boolean;
  series_revision?: string;
  notes?: string;
  owner_id?: string;
  owner_name?: string;
  owner_email?: string;
  type?: string;
  private?: boolean;
  stored_private?: boolean;
  confirmed?: boolean;
  fields?: Record<string, string>;
  field_labels?: Record<string, string>;
  field_report_labels?: Record<string, string>;
  recurrence?: any;
}
