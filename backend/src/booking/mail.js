const nodemailer = require("nodemailer");
const { randomUUID } = require("crypto");
const { query } = require("../database/connection");
const s = require("./service");
const { ical } = require("./reports");
let running = false;
async function deliver(transportOverride) {
  if (running) return;
  running = true;
  try {
    const settings = await query(
      "SELECT setting_key,setting_value FROM settings WHERE setting_key IN ('email_enabled','smtp_host','smtp_port','smtp_secure','smtp_user','smtp_password','from_email','from_name')",
    );
    const config = Object.fromEntries(
      settings.map((x) => [x.setting_key, x.setting_value]),
    );
    if (
      !transportOverride &&
      (config.email_enabled !== "true" || !config.smtp_host)
    )
      return;
    const transport =
      transportOverride ||
      nodemailer.createTransport({
        host: config.smtp_host,
        port: Number(config.smtp_port) || 587,
        secure: config.smtp_secure === "true",
        auth: config.smtp_user
          ? { user: config.smtp_user, pass: config.smtp_password }
          : undefined,
      });
    const messages = await query(
      "SELECT * FROM booking_mail_outbox WHERE sent_at IS NULL AND attempts<8 ORDER BY created_at LIMIT 30",
    );
    for (const m of messages) {
      try {
        const result = await s.transaction(async (conn) => {
          const users = await conn.query(
            "SELECT id,email,name,role,status FROM users WHERE id=?",
            [m.recipient_id],
          );
          const u = users[0];
          if (!u || u.status !== "active") return null;
          const preferences = await conn.query(
            "SELECT pref_value FROM user_preferences WHERE user_id=? AND pref_key='email_notifications_enabled'",
            [u.id],
          );
          if (
            preferences.length &&
            [false, "false"].includes(s.json(preferences[0].pref_value))
          )
            return null;
          const rows = await conn.query(
            "SELECT * FROM booking_reservations WHERE id=?",
            [m.reservation_id],
          );
          if (!rows.length) return null;
          const row = rows[0],
            r = await s.room(conn, row.room_id),
            p = await s.permissions(conn, u, r);
          if (!p.availability) return null;
          return {
            user: u,
            row: { ...s.redacted(row, p, u, r), room_name: r.name },
            room: r,
          };
        });
        if (result) {
          const { user, row, room } = result;
          const range = row.period_mode
            ? `${row.period_start_date} ${row.period_range || "Period mapping requires review"}${row.period_end_date !== row.period_start_date ? " through " + row.period_end_date : ""}`
            : `${row.start} to ${row.end} (UTC)`;
          const attachments =
            row.period_mode === "untimed"
              ? []
              : [
                  {
                    filename: "booking.ics",
                    content: ical([
                      {
                        ...row,
                        ...(row.period_mode
                          ? {
                              _calendar_intervals:
                                require("./periods").calendarIntervals(
                                  room,
                                  Date.parse(row.start),
                                  Date.parse(row.end),
                                ),
                            }
                          : {}),
                      },
                    ]),
                    contentType: "text/calendar",
                  },
                ];
          await transport.sendMail({
            from: {
              name: config.from_name || "Company Portal",
              address:
                config.from_email ||
                config.smtp_user ||
                "noreply@example.invalid",
            },
            to: user.email,
            subject: "Boardroom booking: " + m.event,
            text: `${row.title}\n${room.name}\n${range}\nStatus: ${row.status}\n${Object.entries(row.field_labels || {}).map(([key, value]) => `${room.policy.customFields.find((field) => field.key === key)?.label || key}: ${value}`).join("\n")}\nOpen the intranet for current details.`,
            attachments,
          });
        }
        await query(
          "UPDATE booking_mail_outbox SET sent_at=CURRENT_TIMESTAMP,last_error=NULL WHERE id=?",
          [m.id],
        );
      } catch (e) {
        await query(
          "UPDATE booking_mail_outbox SET attempts=attempts+1,last_error=? WHERE id=?",
          [String(e.message).slice(0, 500), m.id],
        );
      }
    }
  } finally {
    running = false;
  }
}
function startMailWorker() {
  const timer = setInterval(
    () =>
      deliver().catch((e) => console.error("Booking mail worker:", e.message)),
    60000,
  );
  timer.unref();
  return timer;
}
module.exports = { deliver, startMailWorker };
