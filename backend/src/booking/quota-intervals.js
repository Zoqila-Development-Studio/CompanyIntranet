const { DateTime } = require("luxon");

// Reservations and quota windows are half-open UTC intervals. Civil windows
// belong to the proposed booking's area, including global quota calculations.
function windows(
  occurrences,
  interval,
  zone,
  weekStartsOn = 0,
  now = Date.now(),
) {
  if (interval === "future")
    return occurrences.some((entry) => entry.end > now)
      ? [{ start: now, end: 8640000000000000 }]
      : [];
  if (!["day", "week", "month", "year"].includes(interval))
    throw Error("Unknown booking quota interval");
  const result = new Map();
  for (const entry of occurrences) {
    if (!(entry.end > entry.start)) throw Error("Invalid booking quota range");
    let start = DateTime.fromMillis(entry.start, { zone }).startOf(
      interval === "week" ? "day" : interval,
    );
    if (!start.isValid) throw Error("Invalid booking quota timezone");
    if (interval === "week")
      start = start.minus({
        days: ((start.weekday % 7) - weekStartsOn + 7) % 7,
      });
    while (start.toMillis() < entry.end) {
      const end = start.plus({ [interval + "s"]: 1 });
      result.set(start.toMillis(), {
        start: start.toMillis(),
        end: end.toMillis(),
      });
      start = end;
    }
  }
  return [...result.values()].sort((a, b) => a.start - b.start);
}

function usage(
  entries,
  window,
  countExemptTypes = [],
  durationExemptTypes = [],
) {
  const countExempt = new Set(countExemptTypes);
  const durationExempt = new Set(durationExemptTypes);
  let count = 0,
    milliseconds = 0;
  for (const entry of entries) {
    const start = Math.max(Number(entry.start), window.start);
    const end = Math.min(Number(entry.end), window.end);
    if (!(end > start)) continue;
    if (!countExempt.has(entry.type)) count++;
    // Named period coordinates (with or without a clock mapping) never become
    // elapsed clock-duration quota usage. They still consume count quotas.
    if (!entry.period && !durationExempt.has(entry.type))
      milliseconds += end - start;
  }
  return { count, milliseconds };
}

module.exports = { windows, usage };
