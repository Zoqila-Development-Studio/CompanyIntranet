const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("crypto");
const express = require("express"),
  jwt = require("jsonwebtoken");
if (
  !/review|test/.test(process.env.DB_NAME || "") ||
  !["localhost", "127.0.0.1"].includes(process.env.DB_HOST || "localhost")
)
  throw Error("Use an isolated local review database");
const { query, pool } = require("../src/database/connection");
const { activeNotice } = require("../src/booking/notice");
const app = express();
app.use(express.json());
app.use("/api/booking", require("../src/booking/routes").router);
app.use((e, req, res, next) =>
  res.status(e.status || 500).json({ success: false, message: e.message }),
);
let admin, editor, user, area, room, group, server, base, original;
const request = async (path, actor, method = "GET", body) => {
  const r = await fetch(base + path, {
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
    },
    ...(body && method !== 'GET' ? { body: JSON.stringify(body) } : {}),
  });
  return { status: r.status, ...(await r.json()) };
};
before(async () => {
  const actors = [];
  for (const role of ["admin", "editor", "user"]) {
    const id = randomUUID();
    await query(
      "INSERT INTO users (id,email,name,password,role,status) VALUES (?,?,?,?,?,?)",
      [
        id,
        id + "@example.invalid",
        "Notice review",
        "notice-test-only",
        role,
        "active",
      ],
    );
    actors.push({ id, role });
  }
  [admin, editor, user] = actors;
  area = randomUUID();
  room = randomUUID();
  group = randomUUID();
  await query(
    "INSERT INTO booking_areas (id,name,site,timezone,policy,restricted) VALUES (?,?,?,?,?,TRUE)",
    [area, "Notice area", "Local review", "Pacific/Kiritimati", "{}"],
  );
  await query(
    "INSERT INTO booking_rooms (id,area_id,name,equipment,policy) VALUES (?,?,?,?,?)",
    [room, area, "Notice room", "[]", "{}"],
  );
  await query("INSERT INTO `groups` (id,name) VALUES (?,?)", [
    group,
    "Notice viewers " + group,
  ]);
  original = (await query("SELECT payload FROM booking_notice WHERE id=1"))[0]
    .payload;
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = "http://127.0.0.1:" + server.address().port + "/api/booking";
});
after(async () => {
  if (original)
    await query(
      "UPDATE booking_notice SET payload=?,revision=revision+1 WHERE id=1",
      [typeof original === "string" ? original : JSON.stringify(original)],
    );
  await query("UPDATE users SET status='inactive' WHERE id IN (?,?,?)", [
    admin.id,
    editor.id,
    user.id,
  ]);
  await new Promise((r) => server.close(r));
  await pool.end();
});
test("notice date windows use inclusive area-local dates, open bounds and DST", () => {
  const payload = {
    text: "Notice",
    from: "2030-01-01",
    until: "2030-01-01",
    allowedTags: [],
  };
  assert.equal(
    activeNotice(payload, "Pacific/Kiritimati", Date.parse("2029-12-31T10:00Z"))
      .text,
    "Notice",
  );
  assert.equal(
    activeNotice(
      payload,
      "Pacific/Kiritimati",
      Date.parse("2029-12-31T09:59:59Z"),
    ),
    null,
  );
  assert.equal(
    activeNotice(
      payload,
      "Pacific/Kiritimati",
      Date.parse("2030-01-01T09:59:59Z"),
    ).text,
    "Notice",
  );
  assert.equal(
    activeNotice(
      payload,
      "Pacific/Kiritimati",
      Date.parse("2030-01-01T10:00Z"),
    ),
    null,
  );
  assert.equal(
    activeNotice({ ...payload, from: "", until: "" }, "Africa/Johannesburg", 0)
      .text,
    "Notice",
  );
  assert.equal(
    activeNotice({ ...payload, text: "" }, "Africa/Johannesburg"),
    null,
  );
  const dst = { ...payload, from: "2030-03-10", until: "2030-03-10" };
  assert.equal(
    activeNotice(dst, "America/New_York", Date.parse("2030-03-11T03:59:59Z"))
      .text,
    "Notice",
  );
  assert.equal(
    activeNotice(dst, "America/New_York", Date.parse("2030-03-11T04:00Z")),
    null,
  );
});
test("plain text stays text and optional markup strips attributes, unsafe schemes and network-loading elements", () => {
  const text =
    '<strong onclick="alert(1)">Important</strong><a href="javascript:alert(1)" target="_blank">Bad</a><a href="https://example.invalid/policy" ping="https://example.invalid/track">Policy</a><img src="https://example.invalid/pixel" onerror="alert(1)"><script>alert(1)</script><svg onload="alert(1)"></svg>';
  assert.equal(
    activeNotice(
      { text, from: "", until: "", allowedTags: [] },
      "Africa/Johannesburg",
    ).html,
    null,
  );
  const html = activeNotice(
    { text, from: "", until: "", allowedTags: ["strong", "a"] },
    "Africa/Johannesburg",
  ).html;
  assert.ok(html.includes("<strong>Important</strong>"));
  assert.ok(html.includes("<a>Bad</a>"));
  assert.ok(
    html.includes('<a href="https://example.invalid/policy">Policy</a>'),
  );
  assert.ok(!/<(?:img|script|svg)\b/i.test(html));
  assert.ok(!/<[^>]+(?:onclick|onerror|ping|target)=/i.test(html));
});
test("notice management is administrator-only and current group membership controls area display", async () => {
  assert.equal((await request("/notice/settings")).status, 401);
  for (const actor of [editor, user])
    for (const [path, method] of [
      ["/notice/settings", "GET"],
      ["/notice/settings", "PUT"],
      ["/notice/preview", "POST"],
    ])
      assert.equal((await request(path, actor, method, {})).status, 403);
  const current = (await request("/notice/settings", admin)).data;
  assert.equal(
    (
      await request("/notice/settings", admin, "PUT", {
        ...current,
        text: "Published review notice",
        from: "",
        until: "",
        allowedTags: [],
      })
    ).status,
    200,
  );
  assert.equal((await request("/notice?area=" + area, user)).data, null);
  await query("INSERT INTO user_groups (user_id,group_id) VALUES (?,?)", [
    user.id,
    group,
  ]);
  await query(
    "INSERT INTO booking_grants (id,scope_type,scope_id,subject_type,subject_id,permission) VALUES (?,'area',?,'group',?,'availability')",
    [randomUUID(), area, group],
  );
  assert.equal(
    (await request("/notice?area=" + area, user)).data.text,
    "Published review notice",
  );
  await query("DELETE FROM user_groups WHERE user_id=? AND group_id=?", [
    user.id,
    group,
  ]);
  assert.equal((await request("/notice?area=" + area, user)).data, null);
});
test("concurrent notice changes use revisions and audit exactly the accepted write; invalid dates/tags are rejected", async () => {
  const current = (await request("/notice/settings", admin)).data;
  const count = Number(
    (
      await query(
        "SELECT COUNT(*) n FROM booking_notice_audit WHERE actor_id=?",
        [admin.id],
      )
    )[0].n,
  );
  const attempts = await Promise.all(
    ["One", "Two"].map((text) =>
      request("/notice/settings", admin, "PUT", { ...current, text }),
    ),
  );
  assert.deepEqual(attempts.map((x) => x.status).sort(), [200, 409]);
  assert.equal(
    Number(
      (
        await query(
          "SELECT COUNT(*) n FROM booking_notice_audit WHERE actor_id=?",
          [admin.id],
        )
      )[0].n,
    ),
    count + 1,
  );
  for (const patch of [
    { from: "2030-02-30" },
    { from: "2030-01-02", until: "2030-01-01" },
    { allowedTags: ["script"] },
    { allowedTags: ["img"] },
    { text: "x".repeat(20001) },
  ])
    assert.equal(
      (
        await request("/notice/settings", admin, "PUT", {
          ...current,
          ...patch,
        })
      ).status,
      400,
    );
  const preview = await request("/notice/preview", admin, "POST", {
    ...current,
    text: "<strong>Preview</strong>",
    allowedTags: ["strong"],
    from: "2099-01-01",
    until: "2099-01-01",
  });
  assert.equal(preview.data.html, "<strong>Preview</strong>");
});
