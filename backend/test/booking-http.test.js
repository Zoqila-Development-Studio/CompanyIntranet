const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("crypto");
const express = require("express"),
  jwt = require("jsonwebtoken"),
  ExcelJS = require("exceljs"),
  PDFDocument = require("pdfkit");
if (
  !/test|review/.test(process.env.DB_NAME || "") ||
  !["localhost", "127.0.0.1"].includes(process.env.DB_HOST || "localhost")
)
  throw Error("Use an isolated local review/test database");
const { query, pool } = require("../src/database/connection");
const app = express();
app.use(express.json({ limit: "10mb" }));
app.use("/api/booking", require("../src/booking/routes").router);
app.use((err, req, res, next) =>
  res.status(err.status || 500).json({ success: false, message: err.message }),
);
let server,
  base,
  admin,
  reader,
  area,
  room,
  group,
  publicBooking,
  privateBooking;
const request = (path, actor = reader, method = "GET", body, cookie) =>
  fetch(base + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(actor
        ? {
            Authorization:
              "Bearer " +
              jwt.sign({ userId: actor.id }, process.env.JWT_SECRET),
          }
        : {}),
      ...(cookie ? { cookie } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
const json = async (...args) => {
  const r = await request(...args);
  return { status: r.status, body: await r.json(), headers: r.headers };
};
const range = "start=2030-01-01T00%3A00%3A00Z&end=2030-02-01T00%3A00%3A00Z";
before(async () => {
  const actors = [];
  for (const role of ["admin", "editor"]) {
    const id = randomUUID();
    await query(
      "INSERT INTO users (id,email,name,password,role,status) VALUES (?,?,?,?,?,?)",
      [
        id,
        id + "@example.invalid",
        "HTTP review",
        "service-test-only",
        role,
        "active",
      ],
    );
    actors.push({ id, role });
  }
  [admin, reader] = actors;
  area = randomUUID();
  room = randomUUID();
  group = randomUUID();
  await query(
    "INSERT INTO booking_areas (id,name,site,policy) VALUES (?,?,?,?)",
    [area, "HTTP area", "Local review", "{}"],
  );
  await query(
    "INSERT INTO booking_rooms (id,area_id,name,equipment,policy) VALUES (?,?,?,?,?)",
    [room, area, "HTTP review room", "[]", "{}"],
  );
  await query("INSERT INTO `groups` (id,name) VALUES (?,?)", [
    group,
    "HTTP details " + group,
  ]);
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = "http://127.0.0.1:" + server.address().port + "/api/booking";
  publicBooking = (
    await json("/reservations", admin, "POST", {
      room_id: room,
      title: "Public title requires detail access",
      notes: "Public detail notes",
      start: "2030-01-14T09:00",
      end: "2030-01-14T10:00",
    })
  ).body.data.ids[0];
  privateBooking = (
    await json("/reservations", admin, "POST", {
      room_id: room,
      title: "Private secret title",
      notes: "Private secret notes",
      private: true,
      start: "2030-01-14T10:00",
      end: "2030-01-14T11:00",
    })
  ).body.data.ids[0];
});
after(async () => {
  await new Promise((r) => server.close(r));
  await pool.end();
});
test("availability is separate from detail access for direct reads and search", async () => {
  assert.equal((await request("/reservations?" + range, null)).status, 401);
  for (const id of [publicBooking, privateBooking]) {
    const r = await json("/reservations/" + id);
    assert.equal(r.status, 200);
    assert.equal(r.body.data.title, "Busy");
    assert.equal(r.body.data.notes, undefined);
    assert.equal(r.body.data.owner_id, undefined);
    assert.equal(r.body.data.owner_name, undefined);
    assert.equal(r.body.data.owner_email, undefined);
    assert.equal(r.body.data.can_edit, false);
  }
  const searched = await json(
    "/reservations?" + range + "&room=" + room + "&search=secret",
  );
  assert.equal(searched.body.data.length, 0);
  const byOwner = await json(
    "/reservations?" +
      range +
      "&room=" +
      room +
      "&search=" +
      encodeURIComponent(admin.id + "@example.invalid"),
  );
  assert.equal(byOwner.body.data.length, 0);
});
test("a live group detail grant enables details, and removal revokes it on the same JWT", async () => {
  await json("/rooms/" + room + "/grants", admin, "PUT", {
    grants: [
      { subject_type: "group", subject_id: group, permission: "details" },
    ],
  });
  await query("INSERT INTO user_groups (user_id,group_id) VALUES (?,?)", [
    reader.id,
    group,
  ]);
  assert.equal(
    (await json("/reservations/" + privateBooking)).body.data.title,
    "Private secret title",
  );
  await query("DELETE FROM user_groups WHERE user_id=? AND group_id=?", [
    reader.id,
    group,
  ]);
  assert.equal(
    (await json("/reservations/" + privateBooking)).body.data.title,
    "Busy",
  );
});
test("JSON, CSV, XLSX, PDF, HTML and ICS reports redact details and carry area-local time", async () => {
  const url = "/reports?" + range + "&room=" + room;
  const data = await json(url);
  assert.ok(data.body.data.rows.every((x) => x.title === "Busy"));
  assert.equal(data.body.data.rows[0].timezone, "Africa/Johannesburg");
  assert.ok(data.body.data.rows[0].local_start.includes("09:00:00.000+02:00"));
  for (const format of ["csv", "html", "ical"]) {
    const r = await request(url + "&format=" + format);
    assert.equal(r.status, 200);
    const text = await r.text();
    assert.ok(text.includes("Busy"));
    assert.ok(!text.includes("Private secret"));
    assert.ok(!text.includes("Public title requires"));
    if (format === "csv") assert.ok(text.includes("Africa/Johannesburg"));
  }
  const xlsx = await request(url + "&format=xlsx"),
    workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(await xlsx.arrayBuffer()));
  let text = "";
  workbook.getWorksheet("Bookings").eachRow((row) => {
    text += JSON.stringify(row.values);
  });
  assert.ok(text.includes("Busy"));
  assert.ok(!text.includes("Private secret"));
  assert.ok(text.includes("Africa/Johannesburg"));
  const calls = [],
    original = PDFDocument.prototype.text;
  PDFDocument.prototype.text = function (value, ...args) {
    calls.push(String(value));
    return original.call(this, value, ...args);
  };
  try {
    const pdf = await request(url + "&format=pdf&locale=en-ZA");
    const bytes = Buffer.from(await pdf.arrayBuffer());
    assert.equal(bytes.subarray(0, 4).toString(), "%PDF");
    assert.ok(calls.some((x) => x.includes("Africa/Johannesburg")));
    assert.ok(calls.some((x) => x.includes("Busy")));
    assert.ok(!calls.join("\n").includes("Private secret"));
  } finally {
    PDFDocument.prototype.text = original;
  }
});
test("private-safe room device pairing is single-use, room-scoped and revocable", async () => {
  assert.equal(
    (await request("/rooms/" + room + "/devices", reader, "POST", {})).status,
    403,
  );
  const provision = await json("/rooms/" + room + "/devices", admin, "POST", {
      name: "HTTP test tablet",
    }),
    device = provision.body.data;
  const paired = await json("/display/" + room + "/pair", null, "POST", {
    code: device.code,
  });
  assert.equal(paired.status, 200);
  const cookie = paired.headers.get("set-cookie").split(";")[0];
  const live = await json(
    "/display/" + room + "/status",
    null,
    "GET",
    null,
    cookie,
  );
  assert.equal(live.status, 200);
  for (const key of ["title", "notes", "owner_id", "organiser"])
    assert.ok(!JSON.stringify(live.body).includes('"' + key + '"'));
  assert.equal(
    (
      await request("/display/" + room + "/pair", null, "POST", {
        code: device.code,
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await request(
        "/display/" + randomUUID() + "/status",
        null,
        "GET",
        null,
        cookie,
      )
    ).status,
    401,
  );
  const rotated = await json(
    "/rooms/" + room + "/devices/" + device.id + "/rotate",
    admin,
    "POST",
    {},
  );
  assert.equal(
    (await request("/display/" + room + "/status", null, "GET", null, cookie))
      .status,
    401,
  );
  const pairAgain = await json("/display/" + room + "/pair", null, "POST", {
      code: rotated.body.data.code,
    }),
    newCookie = pairAgain.headers.get("set-cookie").split(";")[0];
  await json(
    "/rooms/" + room + "/devices/" + device.id + "/revoke",
    admin,
    "POST",
    {},
  );
  assert.equal(
    (
      await request(
        "/display/" + room + "/status",
        null,
        "GET",
        null,
        newCookie,
      )
    ).status,
    401,
  );
});
test("maintenance closures show Closed on a paired display and cancellation restores availability", async () => {
  const made = await json("/rooms", admin, "POST", {
      name: "Maintenance display test",
      area_id: area,
      policy: { open: "00:00", close: "24:00" },
    }),
    r = made.body.data.id;
  const device = await json("/rooms/" + r + "/devices", admin, "POST", {
      name: "Maintenance tablet",
    }),
    pair = await json("/display/" + r + "/pair", null, "POST", {
      code: device.body.data.code,
    }),
    cookie = pair.headers.get("set-cookie").split(";")[0];
  assert.equal(
    (await json("/display/" + r + "/status", null, "GET", null, cookie)).body
      .data.status,
    "Available",
  );
  const closure = await json("/reservations", admin, "POST", {
      room_id: r,
      title: "Private maintenance instructions",
      kind: "maintenance",
      start: new Date(Date.now() - 60000).toISOString(),
      end: new Date(Date.now() + 60000).toISOString(),
    }),
    id = closure.body.data.ids[0];
  const closed = await json(
    "/display/" + r + "/status",
    null,
    "GET",
    null,
    cookie,
  );
  assert.equal(closed.body.data.status, "Closed");
  assert.ok(
    !JSON.stringify(closed.body).includes("Private maintenance instructions"),
  );
  await json("/reservations/" + id + "/cancel", admin, "POST", { revision: 1 });
  assert.equal(
    (await json("/display/" + r + "/status", null, "GET", null, cookie)).body
      .data.status,
    "Available",
  );
});
test("paired displays include the next future reservation and remain Closed when a room is deactivated", async () => {
  const r = (
      await json("/rooms", admin, "POST", {
        name: "Future display room",
        area_id: area,
        policy: { open: "00:00", close: "24:00", allowMultiDay: true },
      })
    ).body.data.id,
    device = await json("/rooms/" + r + "/devices", admin, "POST", {
      name: "Future tablet",
    }),
    pair = await json("/display/" + r + "/pair", null, "POST", {
      code: device.body.data.code,
    }),
    cookie = pair.headers.get("set-cookie").split(";")[0];
  const start = new Date(Date.now() + 2 * 86400000).toISOString(),
    end = new Date(Date.now() + 2 * 86400000 + 3600000).toISOString(),
    reservation = await json("/reservations", admin, "POST", {
      room_id: r,
      title: "Future private title",
      private: true,
      start,
      end,
    });
  const current = (
    await json(
      "/display/" + r + "/status?request=fixture-freshness",
      null,
      "GET",
      null,
      cookie,
    )
  ).body.data;
  assert.equal(current.status, "Available");
  assert.equal(current.next.start, start);
  assert.equal(current.verification, "fixture-freshness");
  assert.ok(!JSON.stringify(current).includes("Future private title"));
  const closed = await json("/rooms/" + r, admin, "PUT", {
    name: "Future display room",
    area_id: area,
    active: false,
    policy: { open: "00:00", close: "24:00" },
    ack_future: reservation.body.data.ids,
  });
  assert.equal(closed.status, 200);
  assert.equal(
    (await json("/display/" + r + "/status", null, "GET", null, cookie)).body
      .data.status,
    "Closed",
  );
});

test("availability omits superseded revisions while authorised reports and history retain them", async () => {
  const r = (
    await json("/rooms", admin, "POST", {
      name: "History display test",
      area_id: area,
    })
  ).body.data.id;
  const old = (
    await json("/reservations", admin, "POST", {
      room_id: r,
      title: "Original revision",
      start: "2030-01-16T09:00",
      end: "2030-01-16T10:00",
    })
  ).body.data.ids[0];
  await json("/reservations/" + old, admin, "PUT", {
    room_id: r,
    title: "Updated revision",
    start: "2030-01-16T10:00",
    end: "2030-01-16T11:00",
    revision: 1,
  });
  const active = (await json("/reservations?" + range + "&room=" + r, admin))
    .body.data;
  assert.equal(active.length, 1);
  assert.equal(active[0].title, "Updated revision");
  const history = (
    await json(
      "/reservations?" + range + "&room=" + r + "&include_history=true",
      admin,
    )
  ).body.data;
  assert.equal(history.length, 2);
  assert.equal(history.find((row) => row.id === old).can_edit, false);
  const report = (await json("/reports?" + range + "&room=" + r, admin)).body
    .data;
  assert.equal(report.rows.length, 2);
  assert.equal(Object.values(report.summary)[0].count, 1);
  assert.equal(
    (
      await json(
        "/reservations?" + range + "&room=" + r + "&include_history=true",
        reader,
      )
    ).body.data.length,
    1,
  );
});

test("CSV neutralises formula/control prefixes and XLSX retains them as literal strings", async () => {
  const r = (
    await json("/rooms", admin, "POST", {
      name: "Export literal test",
      area_id: area,
    })
  ).body.data.id;
  await json("/reservations", admin, "POST", {
    room_id: r,
    title: "=1+1 Formula check",
    notes: "\n=1+2",
    start: "2030-01-17T09:00",
    end: "2030-01-17T10:00",
  });
  const csv = await request(
      "/reports?" + range + "&room=" + r + "&format=csv",
      admin,
    ),
    text = await csv.text();
  assert.ok(text.includes('"\'=1+1 Formula check"'));
  assert.ok(text.includes('"\'\n=1+2"'));
  const xlsx = await request(
      "/reports?" + range + "&room=" + r + "&format=xlsx",
      admin,
    ),
    workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(await xlsx.arrayBuffer()));
  const sheet = workbook.getWorksheet("Bookings"),
    headers = sheet.getRow(1).values;
  const cell = sheet.getCell(2, headers.indexOf("title"));
  assert.equal(cell.type, ExcelJS.ValueType.String);
  assert.equal(cell.value, "=1+1 Formula check");
});

test("future availability review and historical retention are enforced through HTTP", async () => {
  const metadata = {
    name: "HTTP review room",
    area_id: area,
    active: false,
    policy: {},
  };
  const blocked = await json("/rooms/" + room, admin, "PUT", metadata);
  assert.equal(blocked.status, 409);
  assert.ok(blocked.body.future.some((x) => x.id === publicBooking));
  const changed = await json("/rooms/" + room, admin, "PUT", {
    ...metadata,
    ack_future: blocked.body.future.map((x) => x.id),
  });
  assert.equal(changed.status, 200);
  assert.equal(
    (await json("/reservations/" + privateBooking, admin)).body.data.title,
    "Private secret title",
  );
  assert.equal(
    (
      await request("/reservations", admin, "POST", {
        room_id: room,
        title: "Inactive",
        start: "2030-01-15T09:00",
        end: "2030-01-15T10:00",
      })
    ).status,
    409,
  );
});
