const { test } = require("node:test");
const assert = require("node:assert/strict");
const { effectivePolicy } = require("../src/booking/resolution");
const saved = { open: "00:00", close: "24:00", slotMinutes: 30, periods: [] };

test("a shared slot must not create overlapping operating days", () => {
  const before = JSON.stringify(saved);
  assert.throws(
    () =>
      effectivePolicy(saved, {
        forceResolution: true,
        newAreaPolicy: { slotMinutes: 420 },
      }),
    /single operating day/,
  );
  assert.equal(JSON.stringify(saved), before);
});

test("an exact twenty-four-hour shared day retains its next-day boundary", () => {
  const policy = effectivePolicy(saved, {
    forceResolution: true,
    newAreaPolicy: { slotMinutes: 1440 },
  });
  assert.equal(policy.open, "00:00");
  assert.equal(policy.close, "00:00:00");
  assert.equal(policy._closingDayOffset, 1);
});

test("a shared slot that leaves no complete unit is rejected before presentation", () => {
  assert.throws(
    () =>
      effectivePolicy(
        { ...saved, close: "00:20", slotMinutes: 30 },
        { forceResolution: true, newAreaPolicy: { slotMinutes: 10 } },
      ),
    /complete slot/,
  );
});
