import { test } from "node:test";
import assert from "node:assert/strict";
import {
  reportDetailMatches,
  reportOrganiserEmails,
  reportRoomAuthority,
  reportSessionIdentity,
} from "../../src/lib/booking-report-actions.ts";

test("organiser copy matches source exact-case deduplication, ordinary sort and comma-space recipient list", () => {
  const rows = [
    "z@example.invalid",
    "alice@example.invalid",
    "Alice@example.invalid",
    "z@example.invalid",
  ].map((email) => ({ owner_id: "persisted", owner_email: email }));
  assert.equal(
    reportOrganiserEmails(rows).join(", "),
    "Alice@example.invalid, alice@example.invalid, z@example.invalid",
  );
});
test("organiser copy never infers missing accounts or leaks a redacted row's accidental contact field", () => {
  assert.deepEqual(
    reportOrganiserEmails([
      { title: "Busy", owner_email: "hidden@example.invalid" },
      { owner_id: "deleted", owner_email: null },
      { owner_id: "missing-email", owner_name: "name@example.invalid" },
      { owner_id: "", owner_email: "unmatched@example.invalid" },
      { owner_id: "empty", owner_email: "" },
      { owner_id: "typed", owner_email: 123 },
    ]),
    [],
  );
});
test("organiser copy operates on complete authorised form rows independent of local page/search/column state", () => {
  const rows = Array.from({ length: 30 }, (_, index) => ({
    owner_id: `owner-${index % 3}`,
    owner_email: `owner-${index % 3}@example.invalid`,
    title: `Booking ${index}`,
    status: index % 2 ? "pending" : "approved",
  }));
  assert.equal(reportOrganiserEmails(rows).length, 3);
  assert.equal(reportOrganiserEmails(rows.slice(0, 1)).length, 1);
  assert.deepEqual(reportOrganiserEmails(rows), [
    "owner-0@example.invalid",
    "owner-1@example.invalid",
    "owner-2@example.invalid",
  ]);
});
test("authority identity ignores group ordering/labels and does not mutate memberships", () => {
  const user = {
    id: "a",
    role: "user",
    groups: [
      { id: "z", name: "Z" },
      { id: "b", name: "B" },
    ],
  };
  const before = JSON.stringify(user);
  assert.equal(
    reportSessionIdentity(user),
    reportSessionIdentity({ ...user, groups: [...user.groups].reverse() }),
  );
  assert.equal(JSON.stringify(user), before);
});
test("account, persisted role and current membership changes invalidate authority identity", () => {
  const user = { id: "a", role: "admin", groups: [{ id: "g" }] };
  const identity = reportSessionIdentity(user);
  for (const changed of [
    { ...user, id: "b" },
    { ...user, role: "editor" },
    { ...user, groups: [] },
    null,
  ])
    assert.notEqual(identity, reportSessionIdentity(changed));
});
test("detail accepts the selected current/newer revision while rejecting stale/misdirected responses", () => {
  const row = { id: "a", room_id: "room", revision: 3 };
  assert(reportDetailMatches(row, row));
  assert(reportDetailMatches(row, { ...row, revision: 4 }));
  for (const changed of [
    { ...row, revision: 2 },
    { ...row, revision: NaN },
    { ...row, revision: 3.5 },
    { ...row, id: "b" },
    { ...row, room_id: "other" },
  ])
    assert(!reportDetailMatches(row, changed));
});
test("room grant, hidden-field policy and timezone changes invalidate pending detail authority", () => {
  const room = {
    id: "room",
    timezone: "Africa/Johannesburg",
    permissions: { availability: true, details: true, manage: false },
    policy: { customFields: [{ key: "internal", hidden: false }] },
  };
  const identity = reportRoomAuthority(room);
  assert.equal(identity, reportRoomAuthority(JSON.parse(JSON.stringify(room))));
  for (const changed of [
    { ...room, timezone: "UTC" },
    { ...room, permissions: { ...room.permissions, details: false } },
    { ...room, policy: { customFields: [{ key: "internal", hidden: true }] } },
    undefined,
  ])
    assert.notEqual(identity, reportRoomAuthority(changed));
});
