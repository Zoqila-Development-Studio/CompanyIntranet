const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("crypto");
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const express = require("express"),
  jwt = require("jsonwebtoken");
if (
  !/test|review/.test(process.env.DB_NAME || "") ||
  !["localhost", "127.0.0.1"].includes(process.env.DB_HOST || "localhost")
)
  throw Error("Use an isolated local review database");
const { query, pool } = require("../src/database/connection");
const { importExport } = require("../src/booking/importer");
let admin, user, editor, server, base;
const app = express();
app.use(express.json());
app.use("/api/booking", require("../src/booking/routes").router);
before(async () => {
  const actors = [];
  for (const role of ["admin", "user", "editor"]) {
    const id = randomUUID(),
      email = id + "@example.invalid";
    await query(
      "INSERT INTO users (id,email,name,password,role,status) VALUES (?,?,?,?,?,?)",
      [id, email, "Metadata review", "local-review-only", role, "active"],
    );
    actors.push({ id, email, role });
  }
  [admin, user, editor] = actors;
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = "http://127.0.0.1:" + server.address().port + "/api/booking";
});
after(async () => {
  await query("UPDATE users SET status='inactive' WHERE id IN (?,?,?)", [
    admin.id,
    user.id,
    editor.id,
  ]);
  await new Promise((r) => server.close(r));
  await pool.end();
});
async function request(path, actor = admin, method = "GET", body) {
  const r = await fetch(base + path, {
    method,
    headers: {
      Authorization:
        "Bearer " + jwt.sign({ userId: actor.id }, process.env.JWT_SECRET),
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: r.status, body: await r.json() };
}
async function createArea(extra = {}) {
  const data = {
    name: "Metadata " + randomUUID(),
    site: "Metadata review",
    policy: {},
    ...extra,
  };
  const r = await request("/areas", admin, "POST", data);
  assert.equal(r.status, 200);
  return { ...data, id: r.body.data.id };
}
async function createRoom(area, extra = {}) {
  const data = {
    name: "Room " + randomUUID(),
    area_id: area.id,
    policy: {},
    ...extra,
  };
  const r = await request("/rooms", admin, "POST", data);
  assert.equal(r.status, 200);
  return { ...data, id: r.body.data.id };
}
const rooms = async (actor = user) =>
  (await request("/rooms", actor)).body.data;

test("calendar orientation belongs to the area, inherits on current rooms and remains administrator-only", async () => {
  assert.equal(
    (await request("/global-policy", admin, "PUT", { timesAlongTop: true }))
      .status,
    400,
  );
  const area = await createArea({ policy: { timesAlongTop: true } });
  const room = await createRoom(area);
  assert.equal(
    (await rooms()).find((r) => r.id === room.id).policy.timesAlongTop,
    true,
  );
  assert.equal(
    (
      await request("/areas/" + area.id, user, "PUT", {
        name: area.name,
        policy: { timesAlongTop: false },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await request("/rooms/" + room.id + "/grants", admin, "PUT", {
        grants: [
          { subject_type: "user", subject_id: editor.id, permission: "manage" },
        ],
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await request("/areas/" + area.id, editor, "PUT", {
        name: area.name,
        policy: { timesAlongTop: false },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await request("/rooms/" + room.id, editor, "PUT", {
        name: room.name,
        policy: { timesAlongTop: false },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await request("/areas/" + area.id, admin, "PUT", {
        name: area.name,
        policy: { timesAlongTop: "yes" },
      })
    ).status,
    400,
  );
  assert.equal(
    (await rooms()).find((r) => r.id === room.id).policy.timesAlongTop,
    true,
  );
  assert.equal(
    (
      await request("/areas/" + area.id, admin, "PUT", {
        name: area.name,
        policy: { timesAlongTop: false },
      })
    ).status,
    200,
  );
  assert.equal(
    (await rooms()).find((r) => r.id === room.id).policy.timesAlongTop,
    false,
  );
});

test("new-area orientation defaults preserve existing areas and explicit choices", async () => {
  const original = (await request("/calendar/configuration")).body.data;
  const { revision, ...options } = original;
  const existing = await createArea({ policy: { timesAlongTop: false } });
  const existingRoom = await createRoom(existing);
  try {
    assert.equal(
      (
        await request("/calendar/configuration", admin, "PUT", {
          revision,
          options: { ...options, defaultTimesAlongTop: true },
        })
      ).status,
      200,
    );
    const inherited = await createArea();
    const inheritedRoom = await createRoom(inherited);
    const explicit = await createArea({ policy: { timesAlongTop: false } });
    const explicitRoom = await createRoom(explicit);
    const current = await rooms();
    assert.equal(
      current.find((r) => r.id === inheritedRoom.id).policy.timesAlongTop,
      true,
    );
    assert.equal(
      current.find((r) => r.id === existingRoom.id).policy.timesAlongTop,
      false,
    );
    assert.equal(
      current.find((r) => r.id === explicitRoom.id).policy.timesAlongTop,
      false,
    );
  } finally {
    const current = (await request("/calendar/configuration")).body.data;
    assert.equal(
      (
        await request("/calendar/configuration", admin, "PUT", {
          revision: current.revision,
          options,
        })
      ).status,
      200,
    );
  }
});

test("room descriptions and area/room contacts persist and remain visible only within current availability access", async () => {
  const area = await createArea({
    admin_emails: ["area@example.invalid", "area@example.invalid"],
    sort_key: "10",
  });
  const room = await createRoom(area, {
    description: "<script>plain room description</script>",
    admin_emails: [
      " room@example.invalid ",
      "room@example.invalid",
      user.email,
    ],
    sort_key: "20",
  });
  const visible = (await rooms()).find((r) => r.id === room.id);
  assert.equal(visible.description, room.description);
  assert.deepEqual(visible.admin_emails, ["room@example.invalid", user.email]);
  assert.equal(visible.sort_key, "20");
  assert.deepEqual(visible.area_admin_emails, ["area@example.invalid"]);
  const areas = (await request("/areas", user)).body.data;
  assert.deepEqual(areas.find((a) => a.id === area.id).admin_emails, [
    "area@example.invalid",
  ]);
  assert.equal(
    (
      await request("/rooms/" + room.id, user, "PUT", {
        name: room.name,
        area_id: area.id,
        description: "Contact email must not grant management",
      })
    ).status,
    403,
  );
  await query("UPDATE booking_rooms SET restricted=1 WHERE id=?", [room.id]);
  assert.equal(
    (await rooms()).some((r) => r.id === room.id),
    false,
  );
  assert.equal(
    (await request("/areas", user)).body.data.some((a) => a.id === area.id),
    false,
  );
});
test("area and room sort keys order the authorised lists before names, with stable ties", async () => {
  const site = "Sort review " + randomUUID(),
    z = await createArea({ name: "Z last by name", site, sort_key: "10" }),
    a = await createArea({ name: "A first by name", site, sort_key: "20" });
  const rz = await createRoom(z, { name: "Z room", sort_key: "10" }),
    ra = await createRoom(z, { name: "A room", sort_key: "20" });
  const values = (await request("/areas", user)).body.data.filter((v) =>
    [z.id, a.id].includes(v.id),
  );
  // Empty areas are only visible to administrators; compare both in the admin list.
  const adminAreas = (await request("/areas")).body.data.filter((v) =>
    [z.id, a.id].includes(v.id),
  );
  assert.deepEqual(
    adminAreas.map((v) => v.id),
    [z.id, a.id],
  );
  assert.equal(values.length, 1);
  assert.deepEqual(
    (await rooms()).filter((v) => v.area_id === z.id).map((v) => v.id),
    [rz.id, ra.id],
  );
});
test("omitted metadata survives updates; invalid contacts and oversized descriptions reject the complete change", async () => {
  const area = await createArea({
      admin_emails: ["area@example.invalid"],
      sort_key: "05",
      timezone: "Europe/London",
      active: false,
      policy: { approvals: true },
    }),
    room = await createRoom(area, {
      description: "Retained description",
      admin_emails: ["room@example.invalid"],
      sort_key: "06",
      active: false,
      restricted: true,
      capacity: 12,
      equipment: ["Screen"],
      policy: { maxDurationMinutes: 45 },
    });
  assert.equal(
    (
      await request("/rooms/" + room.id, admin, "PUT", {
        name: "Renamed metadata room",
        area_id: area.id,
      })
    ).status,
    200,
  );
  let current = (await rooms(admin)).find((r) => r.id === room.id);
  assert.equal(current.description, room.description);
  assert.equal(current.sort_key, "06");
  assert.deepEqual(current.admin_emails, room.admin_emails);
  assert.equal(current.active, false);
  assert.equal(current.restricted, true);
  assert.equal(current.capacity, 12);
  assert.deepEqual(current.equipment, ["Screen"]);
  assert.deepEqual(current.room_policy, room.policy);
  for (const metadata of [
    { admin_emails: ["not-an-address"] },
    { admin_emails: ["safe@example.invalid\r\nBcc:other@example.invalid"] },
    { description: "x".repeat(2001) },
    { sort_key: "x".repeat(121) },
  ])
    assert.equal(
      (
        await request("/rooms/" + room.id, admin, "PUT", {
          name: "Rejected replacement",
          area_id: area.id,
          ...metadata,
        })
      ).status,
      400,
    );
  current = (await rooms(admin)).find((r) => r.id === room.id);
  assert.equal(current.name, "Renamed metadata room");
  assert.equal(current.description, room.description);
  assert.equal(
    (
      await request("/rooms/" + room.id, editor, "PUT", {
        name: current.name,
        area_id: area.id,
        description: "Editor role alone",
      })
    ).status,
    403,
  );
  await query(
    "INSERT INTO booking_grants (id,scope_type,scope_id,subject_type,subject_id,permission) VALUES (?,'room',?,'user',?,'manage')",
    [randomUUID(), room.id, editor.id],
  );
  assert.equal(
    (
      await request("/rooms/" + room.id, editor, "PUT", {
        name: current.name,
        area_id: area.id,
        description: "Explicitly managed",
      })
    ).status,
    200,
  );
  await query("UPDATE booking_areas SET restricted=1 WHERE id=?", [area.id]);
  assert.equal(
    (
      await request("/areas/" + area.id, admin, "PUT", {
        name: area.name,
      })
    ).status,
    200,
  );
  const currentArea = (await request("/areas")).body.data.find(
    (a) => a.id === area.id,
  );
  assert.equal(currentArea.sort_key, "05");
  assert.deepEqual(currentArea.admin_emails, area.admin_emails);
  assert.equal(currentArea.site, area.site);
  assert.equal(currentArea.timezone, "Europe/London");
  assert.equal(currentArea.active, false);
  assert.equal(currentArea.restricted, true);
  assert.deepEqual(currentArea.policy, {
    ...area.policy,
    timesAlongTop: false,
  });
});
test("MRBS metadata dry run validates and maps contacts/order/description and repeated apply retains source identity", async () => {
  process.env.BOOKING_IMPORT_APPLY_ENABLED = "true";
  const source = "metadata-" + randomUUID(),
    input = {
      source,
      areas: [
        {
          id: 1,
          area_name: "Imported area " + source,
          times_along_top: 1,
          timezone: "Africa/Johannesburg",
          sort_key: "01",
          area_admin_email: "area@example.invalid, area@example.invalid",
        },
      ],
      rooms: [
        {
          id: 1,
          area_id: 1,
          room_name: "Imported room " + source,
          description: "Imported descriptive metadata",
          sort_key: "02",
          room_admin_email: "room@example.invalid, support@example.invalid",
        },
      ],
      entries: [],
      repeats: [],
    };
  const envelope = {
    source,
    data: {
      areas: input.areas,
      rooms: input.rooms,
      entries: input.entries,
      repeats: input.repeats,
    },
  };
  const preview = await importExport(admin, envelope);
  assert.deepEqual(preview.errors, []);
  assert.equal(preview.plan.areas[0].sort_key, "01");
  assert.equal(preview.plan.areas[0].policy.timesAlongTop, true);
  assert.deepEqual(preview.plan.areas[0].admin_emails, [
    "area@example.invalid",
  ]);
  assert.equal(preview.plan.rooms[0].description, input.rooms[0].description);
  assert.deepEqual(preview.plan.rooms[0].admin_emails, [
    "room@example.invalid",
    "support@example.invalid",
  ]);
  await importExport(admin, envelope, true);
  await importExport(admin, envelope, true);
  const imported = await query(
    "SELECT * FROM booking_rooms WHERE source_id=?",
    [source + ":room:1"],
  );
  assert.equal(imported.length, 1);
  assert.equal(imported[0].description, input.rooms[0].description);
  assert.equal(imported[0].sort_key, "02");
  assert.equal(
    (await rooms()).find((r) => r.id === imported[0].id).policy.timesAlongTop,
    true,
  );
  const bad = await importExport(admin, {
    source: "invalid-" + randomUUID(),
    data: {
      ...envelope.data,
      rooms: [{ ...input.rooms[0], room_admin_email: "bad-address" }],
    },
  });
  assert.ok(bad.errors.some((e) => /email|address/i.test(e.error)));
  const badSite = await importExport(admin, {
    ...envelope,
    source: "site-" + randomUUID(),
    site: { unexpected: true },
  });
  assert.ok(badSite.errors.some((e) => /site/i.test(e.error)));
});

test("root export envelopes reject omitted data and unexpected account/table fields", async () => {
  for (const input of [
    {
      source: "header-review",
      areas: [{ id: 1, area_name: "Wrong envelope" }],
    },
    {
      source: "header-review",
      data: {},
      users: [{ id: 1, password: "must-never-be-accepted" }],
    },
    { source: "header-review", data: {}, rooms: [] },
    { source: "header-review", data: { areas: null } },
    { source: "header-review", data: { entries: false } },
  ])
    await assert.rejects(importExport(admin, input), (e) => e.status === 400);
});

test("repeating the additive metadata migration preserves existing rooms, contacts and recurring reservations", async () => {
  const area = await createArea({
      sort_key: "Migration area",
      admin_emails: ["area@example.invalid"],
    }),
    room = await createRoom(area, {
      description: "Persisted migration room",
      sort_key: "Migration room",
      admin_emails: ["room@example.invalid"],
    });
  const made = await request("/reservations", admin, "POST", {
    room_id: room.id,
    title: "Migration retention",
    start: "2027-09-01T09:00",
    end: "2027-09-01T10:00",
    recurrence: { frequency: "daily", count: 2 },
  });
  assert.equal(made.status, 200);
  const snapshot = async () => ({
    area: await query("SELECT * FROM booking_areas WHERE id=?", [area.id]),
    room: await query("SELECT * FROM booking_rooms WHERE id=?", [room.id]),
    reservations: await query(
      "SELECT * FROM booking_reservations WHERE room_id=? ORDER BY id",
      [room.id],
    ),
    series: await query("SELECT * FROM booking_series WHERE id=?", [
      made.body.data.series_id,
    ]),
  });
  const before = await snapshot();
  const migration = spawnSync(
    process.execPath,
    [path.resolve(__dirname, "../src/booking/migrate.js")],
    {
      cwd: path.resolve(__dirname, "../.."),
      env: process.env,
      encoding: "utf8",
      timeout: 30000,
    },
  );
  assert.equal(
    migration.status,
    0,
    migration.error?.message || migration.stderr,
  );
  assert.deepEqual(await snapshot(), before);
});
