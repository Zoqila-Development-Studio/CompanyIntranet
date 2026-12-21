const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const { randomUUID, randomBytes } = require("node:crypto");
const requireBackend = require("node:module").createRequire(
  path.resolve("backend/package.json"),
);
const bcrypt = requireBackend("bcryptjs");
if (
  process.env.DB_NAME !== "company_intranet_report_actions_review" ||
  process.env.DB_HOST !== "127.0.0.1" ||
  process.env.DB_PORT !== "3317"
)
  throw Error("Dedicated report-actions database required");
const { query, pool } = require("../../backend/src/database/connection");
const file = "tmp/report-actions-private.json",
  base = "http://127.0.0.1:3214/api";
async function api(route, actor, method = "GET", body) {
  const response = await fetch(base + route, {
    method,
    headers: {
      ...(actor ? { Authorization: "Bearer " + actor.token } : {}),
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const value = await response.json();
  assert(
    response.ok && value.success,
    `${method} ${route} ${response.status} ${value.message || ""}`,
  );
  return value.data;
}
async function run() {
  if (process.argv[2] === "cleanup") {
    const fixture = JSON.parse(fs.readFileSync(file));
    for (const actor of Object.values(fixture.actors))
      await query("UPDATE users SET status='inactive' WHERE id=?", [actor.id]);
    for (const group of fixture.groups)
      await query("DELETE FROM user_groups WHERE group_id=?", [group]);
    for (const room of fixture.rooms)
      await query("UPDATE booking_rooms SET restricted=1 WHERE id=?", [
        room.id,
      ]);
    await query("UPDATE booking_areas SET restricted=1 WHERE id=?", [
      fixture.area.id,
    ]);
    const rows = await query(
      "SELECT status FROM users WHERE id IN (" +
        Object.values(fixture.actors)
          .map(() => "?")
          .join(",") +
        ")",
      Object.values(fixture.actors).map((actor) => actor.id),
    );
    assert(rows.length === 5 && rows.every((row) => row.status === "inactive"));
    const memberships = await query(
      "SELECT COUNT(*) AS total FROM user_groups WHERE group_id IN (?,?)",
      fixture.groups,
    );
    const restrictedRooms = await query(
      "SELECT restricted FROM booking_rooms WHERE id IN (?,?)",
      fixture.rooms.map((room) => room.id),
    );
    const restrictedArea = await query(
      "SELECT restricted FROM booking_areas WHERE id=?",
      [fixture.area.id],
    );
    assert.equal(Number(memberships[0].total), 0);
    assert(
      restrictedRooms.length === 2 &&
        restrictedRooms.every((room) => Number(room.restricted) === 1),
    );
    assert.equal(Number(restrictedArea[0].restricted), 1);
    fs.writeFileSync(
      "tmp/report-actions-cleanup.json",
      JSON.stringify(
        {
          accountsInactive: 5,
          membershipsRemoved: true,
          historyPreserved: true,
          readback: true,
        },
        null,
        2,
      ) + "\n",
    );
    console.log(
      "Report actors retired and owned rooms restricted; history preserved",
    );
    return;
  }
  assert(!fs.existsSync(file), "Existing fixture is preserved");
  const fixture = {
    actors: {},
    groups: [randomUUID(), randomUUID()],
    rooms: [],
    bookings: [],
    password: randomBytes(24).toString("hex"),
  };
  for (const [key, role, name] of [
    ["admin", "admin", "Report Administrator"],
    ["ownerA", "user", "Report Owner A"],
    ["ownerB", "user", "Report Owner B"],
    ["reader", "user", "Report Reader"],
    ["manager", "editor", "Report Room Manager"],
  ]) {
    const id = randomUUID(),
      email = `report-${key}-${id}@example.invalid`;
    await query(
      "INSERT INTO users(id,email,password,name,role,status)VALUES(?,?,?,?,?,'active')",
      [id, email, await bcrypt.hash(fixture.password, 4), name, role],
    );
    const login = await api("/auth/login", null, "POST", {
      email,
      password: fixture.password,
    });
    fixture.actors[key] = { id, email, role, token: login.token };
  }
  fs.writeFileSync(file, JSON.stringify(fixture, null, 2)); // Preserve partial fixture if setup later fails.
  for (const [index, id] of fixture.groups.entries())
    await query("INSERT INTO `groups`(id,name)VALUES(?,?)", [
      id,
      "Report action group " + index,
    ]);
  for (const key of ["ownerA", "ownerB"])
    await query("INSERT INTO user_groups(user_id,group_id)VALUES(?,?)", [
      fixture.actors[key].id,
      fixture.groups[0],
    ]);
  await query("INSERT INTO user_groups(user_id,group_id)VALUES(?,?)", [
    fixture.actors.reader.id,
    fixture.groups[1],
  ]);
  const admin = fixture.actors.admin;
  fixture.area = await api("/booking/areas", admin, "POST", {
    name: "Report acceptance area",
    site: "Local review",
    timezone: "Africa/Johannesburg",
    policy: {
      open: "08:00",
      close: "19:00",
      slotMinutes: 30,
      weekdays: [0, 1, 2, 3, 4, 5, 6],
      minAdvanceMinutes: null,
      maxAdvanceDays: null,
      minCancelMinutes: null,
      maxCancelDays: null,
      maxDurationMinutes: null,
      customFields: [
        { key: "project", label: "Project", required: false },
        {
          key: "internal",
          label: "Internal context",
          required: false,
          hidden: true,
        },
      ],
    },
  });
  const room = await api("/booking/rooms", admin, "POST", {
    area_id: fixture.area.id,
    name: "Report meeting room",
    capacity: 8,
    equipment: ["Display"],
    restricted: true,
    policy: {},
  });
  fixture.rooms.push(room);
  for (const [subject_type, subject_id, permission] of [
    ["group", fixture.groups[0], "availability"],
    ["group", fixture.groups[0], "book"],
    ["group", fixture.groups[1], "availability"],
    ["user", fixture.actors.manager.id, "manage"],
  ])
    await query(
      "INSERT INTO booking_grants(id,scope_type,scope_id,subject_type,subject_id,permission)VALUES(?,?,?,?,?,?)",
      [randomUUID(), "room", room.id, subject_type, subject_id, permission],
    );
  for (let index = 0; index < 13; index++) {
    const actor = fixture.actors[["admin", "ownerA", "ownerB"][index % 3]],
      hour = 8 + Math.floor(index / 2),
      minute = index % 2 ? 30 : 0;
    const start = `2030-01-07T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    const end = `2030-01-07T${String(hour + (minute ? 1 : 0)).padStart(2, "0")}:${minute ? "00" : "30"}`;
    const created = await api("/booking/reservations", actor, "POST", {
      room_id: room.id,
      title:
        index === 0
          ? "Team Standup"
          : index === 12
            ? "Confidential strategy"
            : "Report meeting " + String(index).padStart(2, "0"),
      notes:
        index === 12 ? "Private planning notes" : "Notes for booking " + index,
      private: index === 12,
      start,
      end,
      fields: {
        project: "Apollo",
        ...(actor.role === "admin"
          ? { internal: "Hidden manager context" }
          : {}),
      },
    });
    fixture.bookings.push({ id: created.ids[0], owner: actor.id, index });
  }
  const period = await api("/booking/rooms", admin, "POST", {
    area_id: fixture.area.id,
    name: "Report period room",
    capacity: 4,
    restricted: false,
    policy: {
      periods: [{ name: "Morning session" }, { name: "Afternoon session" }],
    },
  });
  fixture.rooms.push(period);
  const periodBooking = await api("/booking/reservations", admin, "POST", {
    room_id: period.id,
    title: "Named period review",
    notes: "Period booking notes",
    start: "2030-01-07T12:00:00",
    end: "2030-01-07T12:02:00",
  });
  fixture.periodBooking = periodBooking.ids[0];
  const { revision, ...options } = await api(
    "/booking/calendar/configuration",
    admin,
  );
  await api("/booking/calendar/configuration", admin, "PUT", {
    revision,
    options: {
      ...options,
      defaultView: "day",
      defaultAreaId: fixture.area.id,
      defaultRoomId: room.id,
      defaultViewAll: false,
      rememberSelection: true,
      hiddenDays: [],
      showMiniCalendars: false,
      refreshSeconds: 0,
    },
  });
  for (const actor of Object.values(fixture.actors))
    await api("/booking/calendar/selection", actor, "PUT", {
      areaId: fixture.area.id,
      roomId: room.id,
      view: "day",
      date: "2030-01-07",
    });
  await query(
    "INSERT INTO settings(id,setting_key,setting_value,setting_type)VALUES(?,?,?,?)",
    [randomUUID(), "site_name", "Report Review Portal", "string"],
  );
  await query(
    "INSERT INTO settings(id,setting_key,setting_value,setting_type)VALUES(?,?,?,?)",
    [randomUUID(), "favicon_url", "/vite.svg", "string"],
  );
  fs.writeFileSync(file, JSON.stringify(fixture, null, 2));
  const privateId = fixture.bookings.find((row) => row.index === 12).id;
  const busy = await api(
    "/booking/reservations/" + privateId,
    fixture.actors.reader,
  );
  assert.equal(busy.title, "Busy");
  assert(!Object.hasOwn(busy, "notes") && !Object.hasOwn(busy, "owner_email"));
  const managed = await api(
    "/booking/reservations/" + privateId,
    fixture.actors.manager,
  );
  assert.equal(managed.title, "Confidential strategy");
  await query("DELETE FROM user_groups WHERE user_id=? AND group_id=?", [
    fixture.actors.reader.id,
    fixture.groups[1],
  ]);
  const denied = await fetch(base + "/booking/reservations/" + privateId, {
    headers: { Authorization: "Bearer " + fixture.actors.reader.token },
  });
  assert.equal(denied.status, 403);
  await query("INSERT INTO user_groups(user_id,group_id)VALUES(?,?)", [
    fixture.actors.reader.id,
    fixture.groups[1],
  ]);
  fs.writeFileSync(
    "tmp/report-actions-api.json",
    JSON.stringify(
      {
        fixtureCreated: true,
        actors: 5,
        timedRecords: 13,
        periodRecords: 1,
        currentPrivateRedaction: true,
        explicitManagerDetails: true,
        sameTokenGroupRemoval403: true,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    "Report fixtures ready; privacy/manager/current-group API checks passed",
  );
}
run()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
