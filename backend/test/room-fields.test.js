const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const express = require("express"),
  jwt = require("jsonwebtoken");
if (
  !/test|review/.test(process.env.DB_NAME || "") ||
  !["localhost", "127.0.0.1"].includes(process.env.DB_HOST || "localhost")
)
  throw Error("Use an isolated local review database");
const { query, pool } = require("../src/database/connection");
let admin, user, manager, server, base, originalConfig, originalRooms;
const prefix = "rf_" + randomUUID().replaceAll("-", "").slice(0, 8);
const app = express();
app.use(express.json({ limit: "8mb" }));
app.use("/api/booking", require("../src/booking/routes").router);
before(async () => {
  const actors = [];
  for (const role of ["admin", "user", "editor"]) {
    const id = randomUUID();
    await query(
      "INSERT INTO users (id,email,name,password,role,status) VALUES (?,?,?,?,?,'active')",
      [
        id,
        id + "@example.invalid",
        "Room field review",
        "local-review-only",
        role,
      ],
    );
    actors.push({ id, role });
  }
  [admin, user, manager] = actors;
  const tables = await query(
    "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_NAME='booking_room_fields'",
    [process.env.DB_NAME],
  );
  if (tables.length) {
    originalConfig = (
      await query("SELECT * FROM booking_room_fields WHERE id=1")
    )[0];
    originalRooms = await query("SELECT id,custom_fields FROM booking_rooms");
  }
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = "http://127.0.0.1:" + server.address().port + "/api/booking";
});
after(async () => {
  if (originalConfig) {
    await query(
      "UPDATE booking_room_fields SET definitions=?,revision=revision+1 WHERE id=1",
      [
        typeof originalConfig.definitions === "string"
          ? originalConfig.definitions
          : JSON.stringify(originalConfig.definitions),
      ],
    );
    for (const room of originalRooms)
      await query("UPDATE booking_rooms SET custom_fields=? WHERE id=?", [
        typeof room.custom_fields === "string"
          ? room.custom_fields
          : JSON.stringify(room.custom_fields),
        room.id,
      ]);
  }
  await query("UPDATE users SET status='inactive' WHERE id IN (?,?,?)", [
    admin.id,
    user.id,
    manager.id,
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
  const text = await r.text();
  return {
    status: r.status,
    body: r.headers.get("content-type")?.includes("application/json")
      ? JSON.parse(text)
      : text,
  };
}
async function configure(definitions) {
  const current = await request("/room-fields");
  assert.equal(current.status, 200);
  const next = current.body.data.definitions
    .filter((d) => !definitions.some((n) => n.key === d.key))
    .concat(definitions);
  const r = await request("/room-fields", admin, "PUT", {
    revision: current.body.data.revision,
    definitions: next,
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.data;
}
async function makeRoom(values = {}, revision) {
  const a = await request("/areas", admin, "POST", {
    name: "Fields " + randomUUID(),
    site: "Local review",
  });
  assert.equal(a.status, 200);
  const name = "Room " + randomUUID();
  const r = await request("/rooms", admin, "POST", {
    name,
    area_id: a.body.data.id,
    ...(revision !== undefined
      ? { custom_fields: values, room_fields_revision: revision }
      : {}),
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return { id: r.body.data.id, name, area_id: a.body.data.id };
}
async function room(id, actor = admin) {
  const r = await request("/rooms?include_inactive=true", actor);
  assert.equal(r.status, 200);
  return r.body.data.find((r) => r.id === id);
}
test("typed room fields preserve false, zero, nullable values, exact integers/decimals and escaped text through current room access", async () => {
  const definitions = [
    {
      key: prefix + "_flag",
      label: "Has a screen",
      type: "boolean",
      nullable: true,
    },
    {
      key: prefix + "_count",
      label: "Connections",
      type: "integer",
      nullable: false,
    },
    {
      key: prefix + "_price",
      label: "Rate",
      type: "decimal",
      precision: 20,
      scale: 2,
      nullable: true,
    },
    {
      key: prefix + "_note",
      label: "Room note",
      type: "textarea",
      maxLength: 1000,
      nullable: true,
    },
  ];
  const cfg = await configure(definitions),
    values = {
      [prefix + "_flag"]: false,
      [prefix + "_count"]: "9007199254740993",
      [prefix + "_price"]: "1234567890123456.50",
      [prefix + "_note"]: '<img src="https://example.invalid/field"> & notes',
    };
  const r = await makeRoom(values, cfg.revision),
    saved = await room(r.id, user);
  assert.deepEqual(saved.custom_fields, values);
  assert.equal(saved.room_fields_revision, cfg.revision);
  assert.ok(
    saved.room_field_definitions.some((d) => d.key === definitions[0].key),
  );
  const zero = await request("/rooms/" + r.id, admin, "PUT", {
    name: r.name,
    custom_fields: {
      [prefix + "_count"]: "0",
      [prefix + "_price"]: "0.00",
      [prefix + "_flag"]: null,
    },
    room_fields_revision: cfg.revision,
  });
  assert.equal(zero.status, 200);
  const changed = await room(r.id);
  assert.equal(changed.custom_fields[prefix + "_count"], "0");
  assert.equal(changed.custom_fields[prefix + "_price"], "0.00");
  assert.equal(changed.custom_fields[prefix + "_flag"], null);
  assert.equal(
    changed.custom_fields[prefix + "_note"],
    values[prefix + "_note"],
  );
  await query("UPDATE booking_rooms SET restricted=1 WHERE id=?", [r.id]);
  assert.equal(await room(r.id, user), undefined);
  assert.equal(
    (
      await request("/rooms/" + r.id, manager, "PUT", {
        name: r.name,
        custom_fields: values,
        room_fields_revision: cfg.revision,
      })
    ).status,
    403,
  );
  const group = randomUUID();
  await query("INSERT INTO `groups` (id,name) VALUES (?,?)", [
    group,
    "Field managers " + group,
  ]);
  await query("INSERT INTO user_groups (user_id,group_id) VALUES (?,?)", [
    manager.id,
    group,
  ]);
  await query(
    "INSERT INTO booking_grants (id,scope_type,scope_id,subject_type,subject_id,permission) VALUES (?,'room',?,'group',?,'manage')",
    [randomUUID(), r.id, group],
  );
  assert.equal(
    (
      await request("/rooms/" + r.id, manager, "PUT", {
        name: r.name,
        custom_fields: { [prefix + "_flag"]: true },
        room_fields_revision: cfg.revision,
      })
    ).status,
    200,
  );
  await query("DELETE FROM user_groups WHERE user_id=? AND group_id=?", [
    manager.id,
    group,
  ]);
  assert.equal(await room(r.id, manager), undefined);
  assert.equal(
    (
      await request("/rooms/" + r.id, manager, "PUT", {
        name: r.name,
        custom_fields: values,
        room_fields_revision: cfg.revision,
      })
    ).status,
    403,
  );
});
test("definition changes require admin/cohort revisions, reject incompatible data atomically and retain retired history", async () => {
  const key = prefix + "_asset",
    cfg = await configure([
      { key, label: "Asset", type: "text", maxLength: 40, nullable: true },
    ]),
    r = await makeRoom({ [key]: "Retained asset value" }, cfg.revision);
  assert.equal(
    (
      await request("/room-fields", manager, "PUT", {
        revision: cfg.revision,
        definitions: cfg.definitions,
      })
    ).status,
    403,
  );
  const narrowed = cfg.definitions.map((d) =>
    d.key === key ? { ...d, maxLength: 3 } : d,
  );
  assert.equal(
    (
      await request("/room-fields", admin, "PUT", {
        revision: cfg.revision,
        definitions: narrowed,
      })
    ).status,
    409,
  );
  assert.equal((await room(r.id)).custom_fields[key], "Retained asset value");
  assert.equal(
    (await request("/room-fields")).body.data.revision,
    cfg.revision,
  );
  const retired = await configure([
    { ...cfg.definitions.find((d) => d.key === key), active: false },
  ]);
  assert.equal((await room(r.id, user)).custom_fields[key], undefined);
  assert.equal((await room(r.id)).custom_fields[key], "Retained asset value");
  assert.equal(
    (
      await request("/rooms/" + r.id, admin, "PUT", {
        name: r.name,
        custom_fields: { [key]: "Old version" },
        room_fields_revision: cfg.revision,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await request("/rooms/" + r.id, admin, "PUT", {
        name: r.name,
        custom_fields: { [key]: "Cannot replace retired history" },
        room_fields_revision: retired.revision,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await request("/room-fields", admin, "PUT", {
        revision: retired.revision,
        definitions: retired.definitions.filter((d) => d.key !== key),
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await request("/room-fields", admin, "PUT", {
        revision: cfg.revision,
        definitions: cfg.definitions,
      })
    ).status,
    409,
  );
});
test("invalid field values/definitions leave existing metadata intact and reject prototype or precision loss", async () => {
  const key = prefix + "_bounded",
    cfg = await configure([
      { key, label: "Bounded", type: "text", maxLength: 6, nullable: true },
      {
        key: prefix + "_smallint",
        label: "Small integer",
        type: "integer",
        min: "-5",
        max: "5",
        nullable: true,
      },
      {
        key: prefix + "_decimal",
        label: "Exact decimal",
        type: "decimal",
        precision: 8,
        scale: 2,
        nullable: true,
      },
    ]),
    r = await makeRoom({ [key]: "Keep" }, cfg.revision);
  for (const values of [
    { [key]: "Too long" },
    { [prefix + "_smallint"]: "6" },
    { [prefix + "_smallint"]: 9007199254740993 },
    { [prefix + "_decimal"]: "0.001" },
    { unknown: "No field" },
    JSON.parse('{"__proto__":"value"}'),
  ]) {
    assert.equal(
      (
        await request("/rooms/" + r.id, admin, "PUT", {
          name: "Rejected name",
          custom_fields: values,
          room_fields_revision: cfg.revision,
        })
      ).status,
      400,
    );
    assert.equal((await room(r.id)).name, r.name);
    assert.equal((await room(r.id)).custom_fields[key], "Keep");
  }
  for (const definition of [
    {
      key: prefix + "_duplicate_source",
      label: "Duplicate source",
      type: "text",
      source_column: prefix + "_note",
    },
    { key: "__proto__", label: "Bad", type: "text" },
    {
      key: prefix + "_badscale",
      label: "Bad",
      type: "decimal",
      precision: 2,
      scale: 3,
    },
    {
      key: prefix + "_unsafe",
      label: "Bad",
      type: "integer",
      default: 9007199254740993,
    },
  ])
    assert.equal(
      (
        await request("/room-fields", admin, "PUT", {
          revision: cfg.revision,
          definitions: [...cfg.definitions, definition],
        })
      ).status,
      400,
    );
});
test("a concurrent constraint change and room write commits one consistent outcome", async () => {
  const key = prefix + "_race";
  let cfg = await configure([
    { key, label: "Race", type: "text", maxLength: 40, nullable: true },
  ]);
  const r = await makeRoom({ [key]: "Short" }, cfg.revision);
  for (let i = 0; i < 3; i++) {
    cfg = await configure([
      { key, label: "Race", type: "text", maxLength: 40, nullable: true },
    ]);
    assert.equal(
      (
        await request("/rooms/" + r.id, admin, "PUT", {
          name: r.name,
          custom_fields: { [key]: "Short" },
          room_fields_revision: cfg.revision,
        })
      ).status,
      200,
    );
    const narrowed = cfg.definitions.map((d) =>
        d.key === key ? { ...d, maxLength: 6 } : d,
      ),
      responses = await Promise.all([
        request("/room-fields", admin, "PUT", {
          revision: cfg.revision,
          definitions: narrowed,
        }),
        request("/rooms/" + r.id, admin, "PUT", {
          name: r.name,
          custom_fields: { [key]: "Longer concurrent value" },
          room_fields_revision: cfg.revision,
        }),
      ]);
    assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
    const current = (await request("/room-fields")).body.data,
      stored = await room(r.id);
    assert.ok(
      stored.custom_fields[key].length <=
        current.definitions.find((d) => d.key === key).maxLength,
    );
  }
});

test("date, SQL time and datetime metadata retain local values, defaults and decimal precision", async () => {
  const date = prefix + "_date",
    time = prefix + "_time",
    datetime = prefix + "_datetime",
    amount = prefix + "_amount";
  const cfg = await configure([
    { key: date, label: "Inspection", type: "date", nullable: true },
    { key: time, label: "Duration", type: "time", nullable: true },
    {
      key: datetime,
      label: "Local timestamp",
      type: "datetime",
      nullable: true,
    },
    {
      key: amount,
      label: "Amount",
      type: "decimal",
      precision: 8,
      scale: 3,
      nullable: false,
      default: ".5",
    },
  ]);
  const r = await makeRoom(
    {
      [date]: "2028-02-29",
      [time]: "-838:59:59.123456",
      [datetime]: "2028-02-29 23:59:59.000001",
    },
    cfg.revision,
  );
  let stored = (await room(r.id)).custom_fields;
  assert.equal(stored[date], "2028-02-29");
  assert.equal(stored[time], "-838:59:59.123456");
  assert.equal(stored[datetime], "2028-02-29T23:59:59.000001");
  assert.equal(stored[amount], "0.500");
  for (const payload of [
    { [date]: "2027-02-29" },
    { [time]: "839:00:00" },
    { [datetime]: "2028-02-29T24:00:00" },
    { [amount]: ".0001" },
    { [amount]: "100000.000" },
  ]) {
    assert.equal(
      (
        await request("/rooms/" + r.id, admin, "PUT", {
          name: r.name,
          room_fields_revision: cfg.revision,
          custom_fields: payload,
        })
      ).status,
      400,
    );
  }
  for (const [input, expected] of [
    ["1e2", "100.000"],
    ["-0.000", "0.000"],
    [".125000", "0.125"],
  ]) {
    assert.equal(
      (
        await request("/rooms/" + r.id, admin, "PUT", {
          name: r.name,
          room_fields_revision: cfg.revision,
          custom_fields: { [amount]: input },
        })
      ).status,
      200,
    );
    assert.equal((await room(r.id)).custom_fields[amount], expected);
  }
  const next = await configure(
    cfg.definitions.map((d) =>
      d.key === amount ? { ...d, default: "2.5" } : d,
    ),
  );
  assert.equal((await room(r.id)).custom_fields[amount], "0.125");
  assert.equal(
    (await room((await makeRoom({}, next.revision)).id)).custom_fields[amount],
    "2.500",
  );
});

test("MRBS custom room columns dry-run without writes, apply exactly, reject unmapped data and replay without replacing native edits", async () => {
  const { importExport } = require("../src/booking/importer");
  const flag = prefix + "_import_flag",
    count = prefix + "_import_count",
    rate = prefix + "_import_rate";
  const cfg = await configure([
    {
      key: flag,
      label: "Display",
      type: "boolean",
      source_column: "Source_flag",
      nullable: true,
    },
    {
      key: count,
      label: "Asset",
      type: "integer",
      source_column: "Source_count",
      nullable: true,
    },
    {
      key: rate,
      label: "Rate",
      type: "decimal",
      precision: 20,
      scale: 2,
      source_column: "Source_rate",
      nullable: true,
    },
  ]);
  const input = {
    source: prefix + "-import",
    data: {
      areas: [{ id: 1, area_name: "Imported field area" }],
      rooms: [
        {
          id: 1,
          area_id: 1,
          room_name: "Imported field room",
          Source_flag: 0,
          Source_count: "9007199254740993",
          Source_rate: "1234567890123456.50",
        },
      ],
    },
  };
  const before = (await query("SELECT COUNT(*) AS n FROM booking_rooms"))[0].n;
  const plan = await importExport(admin, input);
  assert.deepEqual(plan.errors, []);
  assert.deepEqual(plan.plan.rooms[0].custom_fields[flag], false);
  assert.equal(plan.plan.rooms[0].custom_fields[count], "9007199254740993");
  assert.equal(plan.plan.rooms[0].custom_fields[rate], "1234567890123456.50");
  assert.equal(
    (await query("SELECT COUNT(*) AS n FROM booking_rooms"))[0].n,
    before,
  );
  const unknown = structuredClone(input);
  unknown.data.rooms[0].Unmapped = "Keep me";
  assert.match(
    (await importExport(admin, unknown)).errors[0].error,
    /Unmapped custom room column/,
  );
  const invalid = structuredClone(input);
  invalid.data.rooms[0].Source_flag = 2;
  assert.match(
    (await importExport(admin, invalid)).errors[0].error,
    /choose Yes/,
  );
  const oldApply = process.env.BOOKING_IMPORT_APPLY_ENABLED;
  process.env.BOOKING_IMPORT_APPLY_ENABLED = "true";
  try {
    await assert.rejects(
      importExport(admin, unknown, true),
      (e) => e.status === 409,
    );
    assert.equal(
      (await query("SELECT COUNT(*) AS n FROM booking_rooms"))[0].n,
      before,
    );
    const applied = await importExport(admin, input, true),
      id = applied.plan.rooms[0].id;
    assert.equal((await room(id)).custom_fields[rate], "1234567890123456.50");
    assert.equal(
      (
        await request("/rooms/" + id, admin, "PUT", {
          name: "Locally edited imported room",
          room_fields_revision: cfg.revision,
          custom_fields: { [count]: "0" },
        })
      ).status,
      200,
    );
    const replay = await importExport(admin, input, true);
    assert.equal(replay.plan.rooms[0].id, id);
    assert.equal(
      (await query("SELECT COUNT(*) AS n FROM booking_rooms"))[0].n,
      Number(before) + 1,
    );
    assert.equal((await room(id)).custom_fields[count], "0");
    const blank = structuredClone(input);
    blank.source += "-null";
    blank.data.rooms[0].Source_flag = null;
    assert.equal(
      (await importExport(admin, blank)).plan.rooms[0].custom_fields[flag],
      null,
    );
  } finally {
    if (oldApply === undefined) delete process.env.BOOKING_IMPORT_APPLY_ENABLED;
    else process.env.BOOKING_IMPORT_APPLY_ENABLED = oldApply;
  }
});
