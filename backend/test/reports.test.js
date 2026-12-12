const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const ICAL = require("ical.js");
const { ical } = require("../src/booking/reports");
after(() => require("../src/database/connection").pool.end());
test("Unicode iCalendar lines fold within 75 octets and round-trip without changing text", () => {
  const title = "会議🖊️".repeat(40),
    notes = "line 1\nline 2; literal, slash\\";
  const text = ical([
    {
      id: "review",
      revision: 2,
      start: "2030-01-01T08:00:00.000Z",
      end: "2030-01-01T09:00:00.000Z",
      title,
      notes,
      status: "approved",
      confirmed: false,
    },
  ]);
  for (const line of text.split("\r\n"))
    assert.ok(Buffer.byteLength(line) <= 75);
  const event = new ICAL.Component(ICAL.parse(text)).getFirstSubcomponent(
    "vevent",
  );
  assert.equal(event.getFirstPropertyValue("summary"), title);
  assert.equal(event.getFirstPropertyValue("description"), notes);
  assert.equal(event.getFirstPropertyValue("status"), "TENTATIVE");
  assert.ok(
    ical([
      {
        id: "rejected",
        start: "2030-01-01T08:00:00.000Z",
        end: "2030-01-01T09:00:00.000Z",
        status: "rejected",
      },
    ]).includes("STATUS:CANCELLED"),
  );
});
