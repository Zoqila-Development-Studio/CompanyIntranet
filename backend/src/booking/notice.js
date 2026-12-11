const express = require("express");
const { randomUUID } = require("crypto");
const { DateTime } = require("luxon");
const { z } = require("zod");
const sanitize = require("sanitize-html");
const s = require("./service");
const router = express.Router();
const safeTags = [
  "a",
  "abbr",
  "b",
  "blockquote",
  "br",
  "code",
  "em",
  "h2",
  "h3",
  "h4",
  "hr",
  "i",
  "li",
  "mark",
  "ol",
  "p",
  "pre",
  "s",
  "small",
  "span",
  "strong",
  "sub",
  "sup",
  "table",
  "tbody",
  "td",
  "th",
  "thead",
  "tr",
  "u",
  "ul",
];
const date = z
  .string()
  .refine(
    (value) =>
      value === "" ||
      (/^\d{4}-\d{2}-\d{2}$/.test(value) && DateTime.fromISO(value).isValid),
    "Use a valid date",
  );
const schema = z
  .object({
    text: z.string().max(20000),
    from: date,
    until: date,
    allowedTags: z.array(z.enum(safeTags)).max(safeTags.length),
    revision: z.number().int().positive(),
  })
  .strict()
  .refine(
    (x) => !x.from || !x.until || x.from <= x.until,
    "Display until must be on or after display from",
  );
const wrap = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res)).catch(next);
function activeNotice(payload, zone, now = Date.now()) {
  const local = DateTime.fromMillis(now, { zone });
  if (!local.isValid) throw new s.BookingError(400, "Invalid area timezone");
  const today = local.toISODate();
  if (
    !payload.text ||
    (payload.from && today < payload.from) ||
    (payload.until && today > payload.until)
  )
    return null;
  return {
    text: payload.text,
    html: payload.allowedTags.length
      ? sanitize(payload.text, {
          allowedTags: payload.allowedTags,
          allowedAttributes: { a: ["href", "title"], abbr: ["title"] },
          allowedSchemes: ["https", "http", "mailto", "tel"],
          allowProtocolRelative: false,
          disallowedTagsMode: "escape",
          parseStyleAttributes: false,
          nestingLimit: 30,
        })
      : null,
  };
}
async function settings(conn) {
  const rows = await conn.query(
    "SELECT payload,revision FROM booking_notice WHERE id=1",
  );
  return { ...s.json(rows[0].payload), revision: rows[0].revision };
}
router.get(
  "/notice/settings",
  wrap(async (req, res) => {
    if (req.user.role !== "admin")
      throw new s.BookingError(403, "Administrator required");
    res.json({ success: true, data: await s.transaction(settings) });
  }),
);
router.put(
  "/notice/settings",
  wrap(async (req, res) => {
    if (req.user.role !== "admin")
      throw new s.BookingError(403, "Administrator required");
    const data = s.parse(schema, req.body),
      { revision, ...payload } = data;
    const saved = await s.transaction(async (conn) => {
      const result = await conn.query(
        "UPDATE booking_notice SET payload=?,revision=revision+1 WHERE id=1 AND revision=?",
        [JSON.stringify(payload), revision],
      );
      if (!result.affectedRows)
        throw new s.BookingError(
          409,
          "Notice changed. Reload the current notice before saving your changes.",
        );
      await conn.query(
        "INSERT INTO booking_notice_audit (id,actor_id,revision,payload) VALUES (?,?,?,?)",
        [randomUUID(), req.user.id, revision + 1, JSON.stringify(payload)],
      );
      return { ...payload, revision: revision + 1 };
    });
    res.json({ success: true, data: saved });
  }),
);
router.post(
  "/notice/preview",
  wrap(async (req, res) => {
    if (req.user.role !== "admin")
      throw new s.BookingError(403, "Administrator required");
    const data = s.parse(schema, req.body);
    res.json({
      success: true,
      data: activeNotice(
        { ...data, from: "", until: "" },
        "Africa/Johannesburg",
      ),
    });
  }),
);
router.get(
  "/notice",
  wrap(async (req, res) => {
    const data = await s.transaction(async (conn) => {
      const rooms = (await s.listRooms(conn, req.user)).filter(
        (r) =>
          r.permissions.availability &&
          (!req.query.area || r.area_id === req.query.area),
      );
      if (!rooms.length) return null;
      // Dates are local calendar dates in the relevant area, matching MRBS's
      // floating date window. Never accept an arbitrary client timezone.
      return activeNotice(await settings(conn), rooms[0].timezone);
    });
    res.json({ success: true, data });
  }),
);
module.exports = { router, activeNotice, schema, safeTags };
