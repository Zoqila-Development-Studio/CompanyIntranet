import { test } from "node:test";
import assert from "node:assert/strict";
import { DateTime } from "luxon";
import { slotInGap, resizedInterval } from "../../src/lib/booking-calendar.ts";
import type { BookingRoom, Reservation } from "../../src/lib/booking-api.ts";
const room = (slotAlignment = "round") =>
  ({
    id: "room",
    timezone: "Africa/Johannesburg",
    permissions: { availability: true, book: true },
    policy: { open: "08:00", close: "18:00", slotMinutes: 20, slotAlignment },
  }) as BookingRoom;
const at = (time: string) =>
  DateTime.fromISO("2030-03-18T" + time, {
    zone: "Africa/Johannesburg",
  }).toMillis();
test("rounded calendar suggestions exclude gaps too narrow for a whole reserved slot", () => {
  const gap = { start: at("09:07"), end: at("09:33") };
  assert.equal(slotInGap(room(), "2030-03-18", gap), null);
  assert.notEqual(slotInGap(room("free"), "2030-03-18", gap), null);
  assert.deepEqual(
    slotInGap(room(), "2030-03-18", { start: at("09:07"), end: at("10:00") }),
    { start: at("09:20"), end: at("09:40") },
  );
});
test("resizing on a rounded room cannot advertise a partial slot against a confirmed neighbour", () => {
  const current = {
    id: "selected",
    room_id: "room",
    start: new Date(at("09:00")).toISOString(),
    end: new Date(at("09:20")).toISOString(),
    status: "approved",
    can_edit: true,
  } as Reservation;
  const neighbour = {
    ...current,
    id: "next",
    start: new Date(at("09:33")).toISOString(),
    end: new Date(at("10:00")).toISOString(),
  };
  const result = resizedInterval(
    room(),
    "2030-03-18",
    [current, neighbour],
    current,
    "end",
    at("09:33"),
  );
  assert.deepEqual(result, { start: at("09:00"), end: at("09:20") });
});
