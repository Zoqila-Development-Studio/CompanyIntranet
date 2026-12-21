// Independent, immutable-candidate privacy/search acceptance. Expected source
// contracts stay asserted even when the native candidate does not implement them.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID, createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const root = process.env.CANDIDATE_ROOT;
const commit = process.env.CANDIDATE_COMMIT;
if (!root || !/^[a-f0-9]{40}$/.test(commit || ""))
  throw Error("Exact candidate required");
if (
  process.env.DB_HOST !== "127.0.0.1" ||
  process.env.DB_PORT !== "3317" ||
  process.env.DB_NAME !== "company_intranet_privacy_fix_acceptance_test"
)
  throw Error("Dedicated owned local database required");
const git = (...args) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
assert.equal(git("rev-parse", "HEAD"), commit);
assert.equal(
  git(
    "diff",
    "--name-only",
    "HEAD",
    "--",
    "backend/src",
    "backend/test",
    "backend/package.json",
  ),
  "",
);
const names = git(
  "ls-files",
  "backend/src",
  "backend/test",
  "backend/package.json",
  "backend/package-lock.json",
).split(/\r?\n/);
const hash = (file) =>
  createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const fingerprints = () =>
  Object.fromEntries(names.map((name) => [name, hash(path.join(root, name))]));
const beforeHashes = fingerprints();
const sourceRoot = path.join(root, "..", "mrbs");
const sourcePin = execFileSync("git", ["rev-parse", "HEAD"], {
  cwd: sourceRoot,
  encoding: "utf8",
}).trim();
assert.equal(sourcePin, "87e8b90a77554915cf0386fae1abd343e01969b3");
const sourceNames = [
  "web/areadefaults.inc.php",
  "web/import.php",
  "web/mrbs_sql.inc",
  "web/edit_entry_handler.php",
  "web/edit_entry.php",
  "web/functions.inc",
  "web/search.php",
  "web/view_entry.php",
  "web/lib/MRBS/ICalendar/Event.php",
];
const sourceHashes = () =>
  Object.fromEntries(
    sourceNames.map((name) => [name, hash(path.join(sourceRoot, name))]),
  );
const sourceBefore = sourceHashes();
const express = require(path.join(root, "backend/node_modules/express"));
const jwt = require(path.join(root, "backend/node_modules/jsonwebtoken"));
const ExcelJS = require(path.join(root, "backend/node_modules/exceljs"));
const PDFDocument = require(path.join(root, "backend/node_modules/pdfkit"));
const { DateTime } = require(path.join(root, "backend/node_modules/luxon"));
const { query, pool } = require(
  path.join(root, "backend/src/database/connection"),
);
const s = require(path.join(root, "backend/src/booking/service"));
const actors = ["admin", "user", "user", "editor", "user", "user"].map(
  (role, index) => ({ id: randomUUID(), role, name: "Privacy actor " + index }),
);
const [admin, owner, viewer, editor, detail, manager] = actors;
const tokens = new Map(
  actors.map((actor) => [
    actor.id,
    jwt.sign({ userId: actor.id }, process.env.JWT_SECRET),
  ]),
);
const areas = [],
  observations = [],
  truthTable = [];
const day = DateTime.now()
  .setZone("Africa/Johannesburg")
  .plus({ days: 14 })
  .toISODate();
const endDay = DateTime.fromISO(day).plus({ days: 1 }).toISODate();
let server, base, originalGlobal, databaseRuntime;
async function request(route, actor = viewer, method = "GET", body) {
  return fetch(base + route, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(actor ? { Authorization: "Bearer " + tokens.get(actor.id) } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
async function json(
  route,
  actor = viewer,
  method = "GET",
  body,
  expected = 200,
) {
  const r = await request(route, actor, method, body),
    value = await r.json();
  assert.equal(r.status, expected, value.message || JSON.stringify(value));
  return value.data;
}
async function grant(f, actor, permission, scope = "room", subject = "user") {
  const id = randomUUID();
  await query(
    "INSERT INTO booking_grants(id,scope_type,scope_id,subject_type,subject_id,permission)VALUES(?,?,?,?,?,?)",
    [
      id,
      scope,
      scope === "area" ? f.area : f.room,
      subject,
      actor.id,
      permission,
    ],
  );
  return id;
}
async function fixture(policy = {}, options = {}) {
  const area = randomUUID(),
    room = randomUUID();
  areas.push(area);
  await query(
    "INSERT INTO booking_areas(id,name,site,timezone,restricted,policy)VALUES(?,?,?,?,?,?)",
    [
      area,
      "Privacy area " + area,
      "Local acceptance",
      "Africa/Johannesburg",
      !!options.areaRestricted,
      JSON.stringify({
        open: "00:00",
        close: "24:00",
        minAdvanceMinutes: null,
        maxAdvanceDays: null,
        minCancelMinutes: null,
        maxCancelDays: null,
        maxDurationMinutes: null,
        privateEnabled: true,
        customFields: [
          { key: "public_text", label: "Visible custom text", required: false },
          {
            key: "hidden_text",
            label: "Hidden custom text",
            required: false,
            hidden: true,
          },
        ],
        ...policy,
      }),
    ],
  );
  await query(
    "INSERT INTO booking_rooms(id,area_id,name,equipment,restricted,policy)VALUES(?,?,?,?,?,?)",
    [room, area, "Privacy room " + room, "[]", !!options.roomRestricted, "{}"],
  );
  return {
    area,
    room,
    title: "PVS_SECRET_TITLE_" + area,
    notes: "PVS_SECRET_NOTES_" + area,
  };
}
const input = (f, extra = {}) => ({
  room_id: f.room,
  start: day + "T09:00",
  end: day + "T10:00",
  title: f.title,
  notes: f.notes,
  private: true,
  fields: {
    public_text: "PVS_VISIBLE_CUSTOM_VALUE",
    hidden_text: "PVS_HIDDEN_CUSTOM_VALUE",
  },
  ...extra,
});
async function create(f, actor = owner, extra = {}) {
  return (await json("/reservations", actor, "POST", input(f, extra))).ids[0];
}
const params = (f, extra = {}) =>
  new URLSearchParams({
    area: f.area,
    room: f.room,
    start_date: day,
    end_date: endDay,
    ...extra,
  });
const list = (f, actor, extra) =>
  json("/reservations?" + params(f, extra), actor);
const columns =
  "title,notes,type,owner_email,fields.public_text,fields.hidden_text,local_start,local_end";
const report = (f, actor, extra) =>
  json("/reports?" + params(f, { columns, ...extra }), actor);
function noSecrets(value, f) {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  for (const secret of [
    f.title,
    f.notes,
    owner.id,
    owner.id + "@example.invalid",
    "PVS_VISIBLE_CUSTOM_VALUE",
    "PVS_HIDDEN_CUSTOM_VALUE",
  ])
    assert.ok(!text.includes(secret), "Private detail leaked: " + secret);
}
before(async () => {
  databaseRuntime = (
    await query("SELECT VERSION() version,@@port port,DATABASE() databaseName")
  )[0];
  assert.equal(databaseRuntime.port, 3317);
  assert.equal(databaseRuntime.databaseName, process.env.DB_NAME);
  originalGlobal = (
    await query("SELECT policy FROM booking_global_policy WHERE id=1")
  )[0].policy;
  for (const actor of actors)
    await query(
      "INSERT INTO users(id,email,name,password,role,status)VALUES(?,?,?,?,?,'active')",
      [
        actor.id,
        actor.id + "@example.invalid",
        actor.name,
        "synthetic-local-only",
        actor.role,
      ],
    );
  const app = express();
  app.use(express.json());
  app.use(
    "/api/booking",
    require(path.join(root, "backend/src/booking/routes")).router,
  );
  app.use((error, req, res, next) =>
    res
      .status(error.status || 500)
      .json({ success: false, message: error.message }),
  );
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  base = "http://127.0.0.1:" + server.address().port + "/api/booking";
});
after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  try {
    if (originalGlobal !== undefined)
      await query("UPDATE booking_global_policy SET policy=? WHERE id=1", [
        typeof originalGlobal === "string"
          ? originalGlobal
          : JSON.stringify(originalGlobal),
      ]);
    for (const area of areas)
      await query(
        "UPDATE booking_areas SET active=FALSE,restricted=TRUE WHERE id=?",
        [area],
      );
    for (const actor of actors) {
      await query("UPDATE users SET status='inactive',role=? WHERE id=?", [
        actor.role,
        actor.id,
      ]);
      await query(
        "UPDATE booking_calendar_tokens SET revoked=TRUE WHERE owner_id=?",
        [actor.id],
      );
      await query("DELETE FROM user_groups WHERE user_id=?", [actor.id]);
      assert.equal(
        (await query("SELECT status FROM users WHERE id=?", [actor.id]))[0]
          .status,
        "inactive",
      );
    }
    assert.deepEqual(
      s.json(
        (await query("SELECT policy FROM booking_global_policy WHERE id=1"))[0]
          .policy,
      ),
      s.json(originalGlobal),
    );
    for (const area of areas) {
      const row = (
        await query("SELECT active,restricted FROM booking_areas WHERE id=?", [
          area,
        ])
      )[0];
      assert.equal(Number(row.active), 0);
      assert.equal(Number(row.restricted), 1);
    }
    assert.equal(git("rev-parse", "HEAD"), commit);
    const afterHashes = fingerprints();
    assert.deepEqual(afterHashes, beforeHashes);
    assert.deepEqual(sourceHashes(), sourceBefore);
    if (process.env.PRIVACY_ACCEPTANCE_OUTPUT)
      fs.writeFileSync(
        process.env.PRIVACY_ACCEPTANCE_OUTPUT,
        JSON.stringify(
          {
            commit,
            node: process.version,
            databaseRuntime,
            beforeHashes,
            afterHashes,
            sourcePin,
            sourceHashes: sourceBefore,
            scriptSha256: hash(__filename),
            day,
            observations,
            truthTable,
            cleanup: {
              originalGlobalRestored: true,
              inactiveRestrictedAreas: areas.length,
              deactivatedActors: actors.length,
              subscriptionsRevoked: true,
              groupMembershipsRemoved: true,
              historyRetained: true,
              productionRequests: 0,
            },
          },
          null,
          2,
        ),
      );
  } finally {
    await pool.end();
  }
});

test("actual private direct/list access follows owner/detail/manage/admin grants; hidden fields remain owner/manager-only", async () => {
  const f = await fixture(),
    id = await create(f);
  await grant(f, detail, "details");
  await grant(f, manager, "manage");
  for (const actor of actors) {
    const row = await json("/reservations/" + id, actor),
      rows = await list(f, actor);
    const permitted = [owner, admin, detail, manager].includes(actor);
    assert.equal(row.title, permitted ? f.title : "Busy");
    assert.equal(rows.length, 1);
    assert.equal(rows[0].title, row.title);
    assert.equal(row.start, new Date(day + "T07:00Z").toISOString());
    assert.equal(row.end, new Date(day + "T08:00Z").toISOString());
    if (!permitted) {
      noSecrets(row, f);
      assert.equal(row.approval_messages, undefined);
      assert.equal(row.fields, undefined);
    } else {
      assert.equal(row.fields.public_text, "PVS_VISIBLE_CUSTOM_VALUE");
      assert.equal(
        row.fields.hidden_text,
        actor === detail ? undefined : "PVS_HIDDEN_CUSTOM_VALUE",
      );
    }
    observations.push({
      case: "role-matrix",
      actor:
        actor === admin
          ? "admin"
          : actor === owner
            ? "owner"
            : actor === detail
              ? "detail"
              : actor === manager
                ? "manager"
                : actor === editor
                  ? "editor"
                  : "viewer",
      detailVisible: permitted,
      canEdit: row.can_edit,
    });
  }
});

test("private title/notes/type/owner/custom filters do not become calendar/report search oracles", async () => {
  const f = await fixture();
  await create(f);
  for (const secret of [
    f.title,
    f.notes,
    owner.id,
    owner.name,
    owner.id + "@example.invalid",
    "PVS_VISIBLE_CUSTOM_VALUE",
    "PVS_HIDDEN_CUSTOM_VALUE",
  ]) {
    assert.equal((await list(f, viewer, { search: secret })).length, 0);
    assert.equal((await report(f, viewer, { search: secret })).rows.length, 0);
  }
  for (const filter of [
    { title: f.title },
    { notes: f.notes },
    { creator: owner.name },
    { type: "Internal" },
    { private: "true" },
    {
      fields: JSON.stringify({
        public_text: "PVS_VISIBLE_CUSTOM_VALUE",
      }),
    },
    {
      fields: JSON.stringify({ hidden_text: "PVS_HIDDEN_CUSTOM_VALUE" }),
    },
  ]) {
    const result = await report(f, viewer, filter);
    assert.equal(
      result.rows.length,
      0,
      "Private filter matched: " + JSON.stringify(filter),
    );
    noSecrets(result, f);
  }
  const busy = await list(f, viewer, { search: "Busy" });
  assert.equal(busy.length, 1);
  noSecrets(busy, f);
  assert.equal((await list(f, viewer, { mine: "true" })).length, 0);
  assert.equal((await list(f, owner, { mine: "true" })).length, 1);
});

test("authorised employee search finds title, notes, type and persisted organiser identity within area-local dates", async () => {
  const f = await fixture();
  await create(f);
  await grant(f, detail, "details");
  for (const term of [
    f.title,
    f.notes,
    "Internal",
    owner.id,
    owner.name,
    owner.id + "@example.invalid",
  ])
    assert.equal((await list(f, detail, { search: term })).length, 1, term);
  assert.equal(
    (
      await list(f, detail, {
        start_date: endDay,
        end_date: DateTime.fromISO(endDay).plus({ days: 1 }).toISODate(),
      })
    ).length,
    0,
  );
});

test("all six actual report formats redact before projection/export; parsed XLSX and emitted PDF text contain Busy without private content", async () => {
  const f = await fixture();
  await create(f);
  for (const format of ["json", "csv", "xlsx", "pdf", "html", "ical"]) {
    let captured = [],
      original;
    if (format === "pdf") {
      original = PDFDocument.prototype.text;
      PDFDocument.prototype.text = function (value, ...rest) {
        captured.push(String(value));
        return original.call(this, value, ...rest);
      };
    }
    let response;
    try {
      response = await request(
        "/reports?" + params(f, { columns, format }),
        viewer,
      );
      assert.equal(response.status, 200);
      const bytes = Buffer.from(await response.arrayBuffer());
      let readable;
      if (format === "xlsx") {
        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.load(bytes);
        readable = workbook.worksheets.map((sheet) => sheet.getSheetValues());
      } else if (format === "pdf") {
        assert.equal(bytes.subarray(0, 4).toString(), "%PDF");
        readable = captured.join("\n");
      } else readable = bytes.toString("utf8");
      noSecrets(readable, f);
      assert.match(
        typeof readable === "string" ? readable : JSON.stringify(readable),
        /Busy/,
      );
      observations.push({
        case: "redacted-export",
        format,
        byteLength: bytes.length,
        parsed: true,
      });
    } finally {
      if (original) PDFDocument.prototype.text = original;
    }
  }
});

test("same JWT group removal changes details, custom filters and report/calendar export immediately", async () => {
  const f = await fixture(),
    id = await create(f),
    group = { id: randomUUID() };
  await query("INSERT INTO `groups`(id,name)VALUES(?,?)", [
    group.id,
    "Privacy detail group " + group.id,
  ]);
  await query("INSERT INTO user_groups(user_id,group_id)VALUES(?,?)", [
    editor.id,
    group.id,
  ]);
  await grant(f, group, "details", "room", "group");
  assert.equal((await json("/reservations/" + id, editor)).title, f.title);
  assert.equal((await report(f, editor)).rows[0].title, f.title);
  await query("DELETE FROM user_groups WHERE user_id=? AND group_id=?", [
    editor.id,
    group.id,
  ]);
  noSecrets(await json("/reservations/" + id, editor), f);
  noSecrets(await report(f, editor), f);
  const response = await request(
    "/reports?" + params(f, { format: "ical" }),
    editor,
  );
  assert.equal(response.status, 200);
  noSecrets(await response.text(), f);
  assert.equal((await list(f, editor, { search: f.title })).length, 0);
});

test("area and room restrictions are both required; grants are not trusted from the token or inferred from editor role", async () => {
  const f = await fixture({}, { areaRestricted: true, roomRestricted: true });
  await grant(f, owner, "book", "area");
  await grant(f, owner, "availability", "area");
  const id = await create(f);
  await grant(f, editor, "details");
  assert.equal((await request("/reservations/" + id, editor)).status, 403);
  assert.equal((await list(f, editor)).length, 0);
  assert.equal((await report(f, editor)).rows.length, 0);
  await grant(f, editor, "availability", "area");
  assert.equal((await json("/reservations/" + id, editor)).title, "Busy");
  const areaDetail = await grant(f, editor, "details", "area");
  assert.equal((await json("/reservations/" + id, editor)).title, f.title);
  await query("DELETE FROM booking_grants WHERE id=?", [areaDetail]);
  assert.equal((await json("/reservations/" + id, editor)).title, "Busy");
  assert.equal(
    (await request("/rooms/" + f.room + "/audit", editor)).status,
    403,
  );
  assert.equal(
    (await request("/rooms/" + f.room + "/devices", editor)).status,
    403,
  );
});

test("calendar subscription resolves current detail and availability groups, revocation and account status on every request", async () => {
  const f = await fixture({}, { roomRestricted: true });
  await grant(f, owner, "manage");
  await create(f);
  const group = { id: randomUUID() };
  await query("INSERT INTO `groups`(id,name)VALUES(?,?)", [
    group.id,
    "Privacy feed group " + group.id,
  ]);
  await query("INSERT INTO user_groups(user_id,group_id)VALUES(?,?)", [
    viewer.id,
    group.id,
  ]);
  await grant(f, group, "availability", "room", "group");
  await grant(f, group, "details", "room", "group");
  const subscription = await json("/subscriptions", viewer, "POST", {
    room_id: f.room,
  });
  const feedPath = subscription.path.replace("/api/booking", "");
  let response = await request(feedPath, null);
  assert.equal(response.status, 200);
  assert.match(await response.text(), new RegExp(f.title));
  await query(
    "DELETE FROM booking_grants WHERE subject_type='group' AND subject_id=? AND permission='details'",
    [group.id],
  );
  response = await request(feedPath, null);
  assert.equal(response.status, 200);
  const redacted = await response.text();
  assert.match(redacted, /SUMMARY:Busy/);
  noSecrets(redacted, f);
  await query("DELETE FROM user_groups WHERE user_id=? AND group_id=?", [
    viewer.id,
    group.id,
  ]);
  response = await request(feedPath, null);
  assert.equal(response.status, 200);
  assert.ok(!(await response.text()).includes("BEGIN:VEVENT"));
  await query("UPDATE users SET status='inactive' WHERE id=?", [viewer.id]);
  assert.equal((await request(feedPath, null)).status, 401);
  assert.equal((await request("/rooms", viewer)).status, 401);
  await query("UPDATE users SET status='active' WHERE id=?", [viewer.id]);
  await json("/subscriptions/" + subscription.id, viewer, "DELETE");
  assert.equal((await request(feedPath, null)).status, 401);
});

test("direct private booking writes/approvals and management endpoints remain denied without ownership or explicit permission", async () => {
  const f = await fixture({ approvals: true }),
    id = await create(f),
    row = await json("/reservations/" + id, viewer);
  assert.equal(
    (
      await request("/reservations/" + id, viewer, "PUT", {
        ...input(f),
        revision: row.revision,
      })
    ).status,
    403,
  );
  for (const action of ["cancel", "approve", "reject", "more_info"])
    assert.equal(
      (
        await request("/reservations/" + id + "/" + action, editor, "POST", {
          revision: row.revision,
          reason: "Unauthorised action",
        })
      ).status,
      403,
    );
  assert.equal((await request("/reservations/" + id, null)).status, 401);
  assert.equal((await request("/reports?" + params(f), null)).status, 401);
  assert.equal(
    (
      await request("/rooms/" + f.room + "/devices", editor, "POST", {
        name: "Denied",
      })
    ).status,
    403,
  );
  assert.equal((await json("/reservations/" + id, owner)).status, "pending");
});

test("MRBS mandatory privacy truth table must preserve forced-public default and enabled-mode administrator choice", async () => {
  // Source edit_entry_handler.php:376-383. private_enabled=true here; source
  // administrators may override mandatory status, normal users get the default.
  const cases = [
    {
      label: "employee optional false default explicit true",
      mandatory: false,
      fallback: false,
      supplied: true,
      actor: owner,
    },
    {
      label: "employee optional true default explicit false",
      mandatory: false,
      fallback: true,
      supplied: false,
      actor: owner,
    },
    {
      label: "employee mandatory true default explicit false",
      mandatory: true,
      fallback: true,
      supplied: false,
      actor: owner,
    },
    {
      label: "employee mandatory false default explicit true",
      mandatory: true,
      fallback: false,
      supplied: true,
      actor: owner,
    },
    {
      label: "employee mandatory false default explicit false",
      mandatory: true,
      fallback: false,
      supplied: false,
      actor: owner,
    },
    {
      label: "admin mandatory true default explicit false",
      mandatory: true,
      fallback: true,
      supplied: false,
      actor: admin,
    },
    {
      label: "admin mandatory false default explicit true",
      mandatory: true,
      fallback: false,
      supplied: true,
      actor: admin,
    },
  ];
  for (const entry of cases) {
    const f = await fixture({
      privateMandatory: entry.mandatory,
      privateDefault: entry.fallback,
    });
    const id = await create(f, entry.actor, { private: entry.supplied });
    const stored = !!(
      await query("SELECT private FROM booking_reservations WHERE id=?", [id])
    )[0].private;
    const expected =
      entry.actor === owner && entry.mandatory
        ? entry.fallback
        : entry.supplied;
    truthTable.push({
      case: entry.label,
      sourcePrivateEnabled: true,
      sourcePrivateMandatory: entry.mandatory,
      sourcePrivateDefault: entry.fallback,
      submittedPrivate: entry.supplied,
      sourceExpected: expected,
      nativeStored: stored,
    });
  }
  assert.deepEqual(
    truthTable.map((row) => ({ case: row.case, private: row.nativeStored })),
    truthTable.map((row) => ({ case: row.case, private: row.sourceExpected })),
  );
});

test("authorised employee search must match stored visible custom-field values just as pinned MRBS character-field search does", async () => {
  const f = await fixture();
  const id = await create(f);
  await grant(f, detail, "details");
  const permitted = await json("/reservations/" + id, detail);
  assert.equal(permitted.fields.public_text, "PVS_VISIBLE_CUSTOM_VALUE");
  const matches = await list(f, detail, { search: "PVS_VISIBLE_CUSTOM_VALUE" });
  observations.push({
    case: "visible-custom-field-search",
    directValueVisible: true,
    expectedMatches: 1,
    actualMatches: matches.length,
  });
  assert.equal(
    matches.length,
    1,
    "Visible character custom field is omitted from employee search",
  );
});

test("private_override is accepted and round-trips through area policy API for all three values", async () => {
  const f = await fixture();
  const area = (
    await query("SELECT name,policy FROM booking_areas WHERE id=?", [f.area])
  )[0];
  for (const privateOverride of ["none", "private", "public"]) {
    const policy = { ...s.json(area.policy), privateOverride };
    await json("/areas/" + f.area, admin, "PUT", { name: area.name, policy });
    const rooms = await json("/rooms", admin);
    const room = rooms.find((row) => row.id === f.room);
    assert.equal(room.policy.privateOverride, privateOverride);
    assert.equal(
      s.json(
        (
          await query("SELECT policy FROM booking_areas WHERE id=?", [f.area])
        )[0].policy,
      ).privateOverride,
      privateOverride,
    );
    observations.push({
      case: "private-override-api-roundtrip",
      privateOverride,
      verified: true,
    });
  }
});

test("MRBS private_enabled has a native configurable equivalent rather than being silently dropped", async () => {
  const response = await request("/global-policy", admin, "PUT", {
    privateEnabled: false,
  });
  const body = await response.json();
  observations.push({
    case: "private-enabled-setting",
    expectedStatus: 200,
    actualStatus: response.status,
    response: body,
  });
  assert.equal(
    response.status,
    200,
    "No native private_enabled equivalent: " + body.message,
  );
});

async function areaPolicy(f, changes) {
  const row = (
    await query("SELECT name,policy FROM booking_areas WHERE id=?", [f.area])
  )[0];
  const policy = { ...s.json(row.policy), ...changes };
  const future = await json("/areas/" + f.area + "/future", admin);
  await json("/areas/" + f.area, admin, "PUT", {
    name: row.name,
    policy,
    ack_future: future.map((entry) => entry.id),
  });
  return policy;
}

test("existing-entry override is read-only: effective direct/report/feed privacy changes while persisted flags and reservation revisions stay unchanged", async () => {
  for (const storedPrivate of [false, true]) {
    const f = await fixture({
      privateEnabled: true,
      privateMandatory: false,
      privateDefault: false,
      privateOverride: "none",
    });
    const id = await create(f, owner, { private: storedPrivate });
    await grant(f, detail, "details");
    const initial = (
      await query(
        "SELECT id,private,revision,start_utc_ms,end_utc_ms FROM booking_reservations WHERE id=?",
        [id],
      )
    )[0];
    assert.equal(!!initial.private, storedPrivate);
    const subscription = await json("/subscriptions", detail, "POST", {
      room_id: f.room,
    });
    const feedPath = subscription.path.replace("/api/booking", "");
    for (const privateOverride of ["private", "public", "none"]) {
      await areaPolicy(f, { privateOverride });
      const effective =
        privateOverride === "private" ||
        (privateOverride === "none" && storedPrivate);
      for (const actor of [owner, detail, admin]) {
        const direct = await json("/reservations/" + id, actor);
        assert.equal(direct.private, effective);
        assert.equal(direct.title, f.title);
        const rows = await report(f, actor, { columns: columns + ",private" });
        assert.equal(rows.rows[0].private, effective);
        const response = await request(
          "/reports?" + params(f, { format: "ical" }),
          actor,
        );
        assert.equal(response.status, 200);
        assert.match(
          await response.text(),
          new RegExp("CLASS:" + (effective ? "PRIVATE" : "PUBLIC")),
        );
      }
      const feed = await request(feedPath, null);
      assert.equal(feed.status, 200);
      assert.match(
        await feed.text(),
        new RegExp("CLASS:" + (effective ? "PRIVATE" : "PUBLIC")),
      );
      const restrictedDetail = await json("/reservations/" + id, viewer);
      assert.equal(restrictedDetail.title, "Busy");
      noSecrets(restrictedDetail, f);
      const busyReport = await report(f, viewer);
      noSecrets(busyReport, f);
      assert.equal(busyReport.rows[0].title, "Busy");
      const busyFeed = await request(
        "/reports?" + params(f, { format: "ical" }),
        viewer,
      );
      assert.equal(busyFeed.status, 200);
      const busyText = await busyFeed.text();
      assert.match(busyText, /SUMMARY:Busy/);
      noSecrets(busyText, f);
      const unchanged = (
        await query(
          "SELECT id,private,revision,start_utc_ms,end_utc_ms FROM booking_reservations WHERE id=?",
          [id],
        )
      )[0];
      assert.deepEqual(unchanged, initial);
      observations.push({
        case: "existing-entry-effective-override",
        storedPrivate,
        privateOverride,
        effective,
        rawFlagAndRevisionUnchanged: true,
        availabilityOnlyRemainsBusy: true,
      });
    }
    await json("/subscriptions/" + subscription.id, detail, "DELETE");
  }
});

test("disabled privacy mode applies mandatory/default rules identically to employees, explicit room managers and administrators", async () => {
  const actual = [],
    expected = [];
  for (const actor of [owner, manager, admin]) {
    for (const rule of [
      { mandatory: false, fallback: false, submitted: true, expected: false },
      { mandatory: false, fallback: true, submitted: true, expected: false },
      { mandatory: true, fallback: false, submitted: true, expected: false },
      { mandatory: true, fallback: true, submitted: false, expected: true },
    ]) {
      const f = await fixture({
        privateEnabled: false,
        privateMandatory: rule.mandatory,
        privateDefault: rule.fallback,
        privateOverride: "none",
      });
      if (actor === manager) await grant(f, actor, "manage");
      const id = await create(f, actor, { private: rule.submitted });
      const stored = !!(
        await query("SELECT private FROM booking_reservations WHERE id=?", [id])
      )[0].private;
      const label =
        (actor === owner
          ? "employee"
          : actor === manager
            ? "room-manager"
            : "admin") +
        ":mandatory=" +
        rule.mandatory +
        ":default=" +
        rule.fallback;
      actual.push({ case: label, private: stored });
      expected.push({ case: label, private: rule.expected });
      observations.push({
        case: "privacy-disabled-truth-table",
        role:
          actor === owner
            ? "employee"
            : actor === manager
              ? "room-manager"
              : "admin",
        mandatory: rule.mandatory,
        fallback: rule.fallback,
        submitted: rule.submitted,
        sourceExpected: rule.expected,
        nativeStored: stored,
      });
    }
  }
  assert.deepEqual(actual, expected);
});

test("preserved-series employee edits obey the current mandatory default in both directions without replacing dates or owners", async () => {
  for (const forcedPrivate of [false, true]) {
    const f = await fixture({
      privateEnabled: true,
      privateMandatory: false,
      privateDefault: !forcedPrivate,
      privateOverride: "none",
    });
    const first = await create(f, owner, {
      private: !forcedPrivate,
      recurrence: { frequency: "daily", count: 2 },
    });
    const original = await query(
      "SELECT id,owner_id,start_utc_ms,end_utc_ms FROM booking_reservations WHERE room_id=? ORDER BY start_utc_ms,id",
      [f.room],
    );
    await areaPolicy(f, {
      privateMandatory: true,
      privateDefault: forcedPrivate,
    });
    const selected = await json("/reservations/" + first, owner);
    const result = await json("/reservations/" + first, owner, "PUT", {
      ...input(f, {
        private: !forcedPrivate,
        notes: "Mandatory default preserved series",
      }),
      scope: "series",
      preserve_schedule: true,
      revision: selected.revision,
      series_revision: selected.series_revision,
    });
    assert.equal(result.preserved_schedule, true);
    const rows = await query(
      "SELECT id,owner_id,start_utc_ms,end_utc_ms,private,status FROM booking_reservations WHERE room_id=? ORDER BY start_utc_ms,id",
      [f.room],
    );
    assert.equal(rows.length, 2);
    assert.ok(
      rows.every(
        (row) => !!row.private === forcedPrivate && row.status === "approved",
      ),
    );
    assert.deepEqual(
      rows.map(({ private: privacy, status, ...row }) => row),
      original,
    );
    observations.push({
      case: "mandatory-preserved-series-employee",
      forcedPrivate,
      occurrences: rows.length,
      exactOriginalDatesAndOwners: true,
    });
  }
});

test("enabled mandatory privacy permits an explicitly granted room manager to choose public for another owner, and revocation denies further series edits", async () => {
  const f = await fixture({
    privateEnabled: true,
    privateMandatory: true,
    privateDefault: true,
    privateOverride: "none",
  });
  const first = await create(f, owner, {
    private: false,
    recurrence: { frequency: "daily", count: 2 },
  });
  let selected = await json("/reservations/" + first, owner);
  const body = {
    ...input(f, { private: false }),
    scope: "series",
    preserve_schedule: true,
    revision: selected.revision,
    series_revision: selected.series_revision,
  };
  assert.equal(
    (await request("/reservations/" + first, manager, "PUT", body)).status,
    403,
  );
  const permission = await grant(f, manager, "manage");
  selected = await json("/reservations/" + first, manager);
  const updated = await json("/reservations/" + first, manager, "PUT", {
    ...body,
    revision: selected.revision,
    series_revision: selected.series_revision,
  });
  assert.equal(updated.preserved_schedule, true);
  let rows = await query(
    "SELECT id,owner_id,private FROM booking_reservations WHERE room_id=? ORDER BY id",
    [f.room],
  );
  assert.equal(rows.length, 2);
  assert.ok(rows.every((row) => row.owner_id === owner.id && !row.private));
  await query("DELETE FROM booking_grants WHERE id=?", [permission]);
  selected = await json("/reservations/" + first, owner);
  assert.equal(
    (
      await request("/reservations/" + first, manager, "PUT", {
        ...body,
        private: true,
        revision: selected.revision,
        series_revision: selected.series_revision,
      })
    ).status,
    403,
  );
  rows = await query(
    "SELECT private FROM booking_reservations WHERE room_id=?",
    [f.room],
  );
  assert.ok(rows.every((row) => !row.private));
});

test("visible custom search indexes values, never field keys or currently hidden values, with same-session detail revocation", async () => {
  const f = await fixture();
  const id = await create(f);
  const permission = await grant(f, detail, "details");
  assert.equal(
    (await list(f, detail, { search: "PVS_VISIBLE_CUSTOM_VALUE" })).length,
    1,
  );
  assert.equal(
    (await list(f, detail, { search: "PVS_HIDDEN_CUSTOM_VALUE" })).length,
    0,
  );
  assert.equal((await list(f, detail, { search: "public_text" })).length, 0);
  assert.equal(
    (await list(f, owner, { search: "PVS_HIDDEN_CUSTOM_VALUE" })).length,
    1,
  );
  const row = await json("/reservations/" + id, detail);
  assert.equal(row.fields.hidden_text, undefined);
  await query("DELETE FROM booking_grants WHERE id=?", [permission]);
  assert.equal(
    (await list(f, detail, { search: "PVS_VISIBLE_CUSTOM_VALUE" })).length,
    0,
  );
});

test("manager iCalendar import preserves source CLASS flags independently of editor privacy settings; overrides affect read-time privacy only", async () => {
  // Pinned import.php:391,492-494,639-673 bypasses ordinary editor privacy
  // defaults/mandatory/enabled rewriting. This is distinct from an editor save.
  for (const privateOverride of ["public", "private"]) {
    for (const classification of [null, "PUBLIC", "PRIVATE", "CONFIDENTIAL"]) {
      const f = await fixture({
        privateEnabled: privateOverride === "private",
        privateMandatory: true,
        privateDefault: privateOverride === "public",
        privateOverride,
      });
      await grant(f, manager, "manage");
      const text =
        "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Privacy Acceptance//EN\r\nBEGIN:VEVENT\r\nUID:" +
        randomUUID() +
        "\r\nDTSTART;TZID=Africa/Johannesburg:" +
        day.replaceAll("-", "") +
        "T090000\r\nDTEND;TZID=Africa/Johannesburg:" +
        day.replaceAll("-", "") +
        "T100000\r\nRRULE:FREQ=DAILY;COUNT=2\r\nSUMMARY:" +
        f.title +
        "\r\nDESCRIPTION:" +
        f.notes +
        "\r\nORGANIZER:mailto:" +
        owner.id +
        "@example.invalid\r\n" +
        (classification ? "CLASS:" + classification + "\r\n" : "") +
        "END:VEVENT\r\nEND:VCALENDAR\r\n";
      const body = {
        room_id: f.room,
        calendar: text,
        owners: { [owner.id + "@example.invalid"]: owner.id },
      };
      const preview = await json(
        "/imports/ical/dry-run",
        manager,
        "POST",
        body,
      );
      assert.equal(preview.counts.occurrences, 2);
      assert.deepEqual(preview.issues, []);
      assert.equal(
        (
          await query("SELECT id FROM booking_reservations WHERE room_id=?", [
            f.room,
          ])
        ).length,
        0,
      );
      await json("/imports/ical/apply", manager, "POST", body);
      const rawPrivate = ["PRIVATE", "CONFIDENTIAL"].includes(classification);
      let rows = await query(
        "SELECT id,owner_id,private,revision FROM booking_reservations WHERE room_id=? ORDER BY id",
        [f.room],
      );
      assert.equal(rows.length, 2);
      assert.ok(
        rows.every(
          (row) => row.owner_id === owner.id && !!row.private === rawPrivate,
        ),
      );
      const initial = rows;
      for (const row of rows)
        assert.equal(
          (await json("/reservations/" + row.id, owner)).private,
          privateOverride === "private",
        );
      const response = await request(
        "/reports?" + params(f, { format: "ical" }),
        owner,
      );
      assert.equal(response.status, 200);
      assert.match(
        await response.text(),
        new RegExp(
          "CLASS:" + (privateOverride === "private" ? "PRIVATE" : "PUBLIC"),
        ),
      );
      rows = await query(
        "SELECT id,owner_id,private,revision FROM booking_reservations WHERE room_id=? ORDER BY id",
        [f.room],
      );
      assert.deepEqual(rows, initial);
      observations.push({
        case: "calendar-import-class-privacy",
        classification: classification || "absent",
        rawPrivate,
        privateOverride,
        occurrences: rows.length,
        editorPrivacyRulesBypassed: true,
        rawFlagsAndRevisionsUnchangedByReads: true,
      });
    }
  }
});

test("MRBS data migration retains raw entry privacy bits and imports disabled/enforced privacy settings without rewriting historical flags", async () => {
  const source = "privacy-fix-" + randomUUID();
  const start =
    DateTime.fromISO(day + "T09:00", {
      zone: "Africa/Johannesburg",
    }).toMillis() / 1000;
  const body = {
    source,
    owners: { "source-owner": owner.id },
    data: {
      areas: [
        {
          id: 1,
          area_name: "Privacy migration " + source,
          timezone: "Africa/Johannesburg",
          private_enabled: 0,
          private_mandatory: 1,
          private_default: 1,
          private_override: "public",
        },
      ],
      rooms: [
        { id: 1, area_id: 1, room_name: "Privacy migrated room", capacity: 4 },
      ],
      repeats: [],
      entries: [
        {
          id: 1,
          room_id: 1,
          create_by: "source-owner",
          name: "Source public flag",
          type: "I",
          status: 0,
          start_time: start,
          end_time: start + 3600,
        },
        {
          id: 2,
          room_id: 1,
          create_by: "source-owner",
          name: "Source private flag",
          type: "I",
          status: 1,
          start_time: start + 3600,
          end_time: start + 7200,
        },
      ],
    },
  };
  const dry = await json("/imports/mrbs/dry-run", admin, "POST", body);
  assert.deepEqual(dry.errors, []);
  assert.deepEqual(dry.unmatched, []);
  assert.deepEqual(dry.conflicts, []);
  assert.equal(
    (
      await query(
        "SELECT id FROM booking_reservations WHERE source_id IN (?,?)",
        [source + ":entry:1", source + ":entry:2"],
      )
    ).length,
    0,
  );
  const importer = require(path.join(root, "backend/src/booking/importer"));
  const oldEnable = process.env.BOOKING_IMPORT_APPLY_ENABLED;
  assert.equal(process.env.NODE_ENV, "test");
  try {
    process.env.BOOKING_IMPORT_APPLY_ENABLED = "true";
    const applied = await importer.importExport(admin, body, true);
    const area = applied.plan.areas[0].id;
    areas.push(area);
    const policy = s.json(
      (await query("SELECT policy FROM booking_areas WHERE id=?", [area]))[0]
        .policy,
    );
    assert.equal(policy.privateEnabled, false);
    assert.equal(policy.privateMandatory, true);
    assert.equal(policy.privateDefault, true);
    assert.equal(policy.privateOverride, "public");
    const rows = await query(
      "SELECT id,owner_id,private,source_id FROM booking_reservations WHERE source_id IN (?,?) ORDER BY source_id",
      [source + ":entry:1", source + ":entry:2"],
    );
    assert.equal(rows.length, 2);
    assert.deepEqual(
      rows.map((row) => !!row.private),
      [false, true],
    );
    assert.ok(rows.every((row) => row.owner_id === owner.id));
    for (const row of rows)
      assert.equal(
        (await json("/reservations/" + row.id, owner)).private,
        false,
      );
    const repeated = await importer.importExport(admin, body, true);
    assert.equal(repeated.counts.skipped, 2);
    const after = await query(
      "SELECT id,owner_id,private,source_id FROM booking_reservations WHERE source_id IN (?,?) ORDER BY source_id",
      [source + ":entry:1", source + ":entry:2"],
    );
    assert.deepEqual(after, rows);
    observations.push({
      case: "mrbs-migration-raw-privacy",
      entries: rows.length,
      storedPrivacyFlags: rows.map((row) => !!row.private),
      effectivePublicOverride: true,
      importedEnabledMandatoryDefault: true,
      rerunSkipped: repeated.counts.skipped,
    });
  } finally {
    if (oldEnable === undefined)
      delete process.env.BOOKING_IMPORT_APPLY_ENABLED;
    else process.env.BOOKING_IMPORT_APPLY_ENABLED = oldEnable;
  }
});
