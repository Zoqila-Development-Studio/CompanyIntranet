const { DateTime } = require("luxon");

// MRBS period reservations use logical minutes from local noon. Optional
// clock mappings are separate so changing them never moves reservations.
const untimed = (policy) =>
  !!policy.periods?.length && !policy.periods[0].start;
function windows(policy, date, timezone) {
  const day = DateTime.fromISO(date, { zone: timezone }).set({
    hour: 12,
    minute: 0,
    second: 0,
    millisecond: 0,
  });
  return (policy.periods || []).map((period, index) => ({
    name: period.name,
    start: day.plus({ minutes: index }),
    end: day.plus({ minutes: index + 1 }),
  }));
}
function realWindows(policy, date, timezone) {
  const day = DateTime.fromISO(date, { zone: timezone }).startOf("day");
  return (policy.periods || []).map((period, index) => {
    const start = period.start
      ? DateTime.fromISO(date + "T" + period.start, { zone: timezone })
      : day.set({ hour: 12 }).plus({ minutes: index });
    const end = period.end
      ? DateTime.fromISO(start.toISODate() + "T" + period.end, {
          zone: timezone,
        })
      : start.plus({ minutes: 1 });
    return { name: period.name, start, end };
  });
}
function validate(periods) {
  if (!periods?.length) return "";
  const timed = !!periods[0].start;
  if (periods.some((p) => !!p.start !== timed || !!p.end !== timed))
    return "Define clock times for every period, or leave every period untimed";
  if (
    new Set(periods.map((p) => p.name.trim().toLowerCase())).size !==
    periods.length
  )
    return "Period names must be unique";
  if (!timed) return "";
  const values = realWindows({ periods }, "2030-01-07", "UTC");
  if (
    values.some(
      (p, i) => p.end <= p.start || (i && p.start < values[i - 1].end),
    ) ||
    values[values.length - 1].end.toMillis() - values[0].start.toMillis() >
      86400000
  )
    return "Periods must be in chronological order, without overlaps, within one operating day";
  return "";
}
function metadata(room, start, end) {
  if (!room.policy.periods?.length) return {};
  const from = DateTime.fromMillis(start, { zone: room.timezone });
  const to = DateTime.fromMillis(end - 1, { zone: room.timezone });
  let first, last;
  for (const date of [from.toISODate(), from.minus({ days: 1 }).toISODate()]) {
    const periods = windows(room.policy, date, room.timezone);
    const index = periods.findIndex((p) => p.start.toMillis() === start);
    if (index >= 0) first = { ...periods[index], date, index };
  }
  for (const date of [to.toISODate(), to.minus({ days: 1 }).toISODate()]) {
    const periods = windows(room.policy, date, room.timezone);
    const index = periods.findIndex((p) => p.end.toMillis() === end);
    if (index >= 0) last = { ...periods[index], date, index };
  }
  if (!first || !last)
    return { period_mode: untimed(room.policy) ? "untimed" : "timed" };
  const days = Math.round(
    DateTime.fromISO(last.date).diff(DateTime.fromISO(first.date), "days").days,
  );
  const actualFirst = untimed(room.policy)
    ? null
    : realWindows(room.policy, first.date, room.timezone)[first.index];
  const actualLast = untimed(room.policy)
    ? null
    : realWindows(room.policy, last.date, room.timezone)[last.index];
  return {
    period_mode: untimed(room.policy) ? "untimed" : "timed",
    period_start: first.name,
    period_end: last.name,
    period_start_date: first.date,
    period_end_date: last.date,
    period_count:
      days * room.policy.periods.length + last.index - first.index + 1,
    period_range:
      first.name + (days || first.index !== last.index ? "–" + last.name : ""),
    ...(actualFirst && actualLast
      ? {
          period_clock_start: actualFirst.start.toUTC().toISO(),
          period_clock_end: actualLast.end.toUTC().toISO(),
        }
      : {}),
  };
}
function clockBlocks(room, rows, dates) {
  if (untimed(room.policy)) return [];
  const result = [];
  for (const row of rows) {
    const meta = metadata(
      room,
      Number(row.start_utc_ms),
      Number(row.end_utc_ms),
    );
    if (!meta.period_count)
      throw Error("A reservation has unmapped period boundaries");
    const selected = new Set([...dates, meta.period_start_date]);
    for (const date of selected) {
      const nominal = windows(room.policy, date, room.timezone),
        actual = realWindows(room.policy, date, room.timezone);
      nominal.forEach((p, i) => {
        if (
          p.start.toMillis() >= Number(row.start_utc_ms) &&
          p.end.toMillis() <= Number(row.end_utc_ms)
        )
          result.push({
            start_utc_ms: actual[i].start.toMillis(),
            end_utc_ms: actual[i].end.toMillis(),
            kind: row.kind,
          });
      });
    }
  }
  return result.sort((a, b) => a.start_utc_ms - b.start_utc_ms);
}
function calendarIntervals(room, start, end) {
  if (untimed(room.policy))
    throw Error(
      "Define clock times for named periods before exporting an iCalendar",
    );
  const meta = metadata(room, start, end);
  if (!meta.period_count)
    throw Error(
      "Review this reservation's period boundaries before exporting an iCalendar",
    );
  const result = [];
  for (
    let day = DateTime.fromISO(meta.period_start_date, { zone: room.timezone });
    day.toISODate() <= meta.period_end_date;
    day = day.plus({ days: 1 })
  ) {
    const units = windows(room.policy, day.toISODate(), room.timezone),
      actual = realWindows(room.policy, day.toISODate(), room.timezone);
    units.forEach((unit, index) => {
      if (unit.start.toMillis() < start || unit.end.toMillis() > end) return;
      const last = result.at(-1),
        first = actual[index].start.toUTC().toISO(),
        finish = actual[index].end.toUTC().toISO();
      if (last && last.end === first) last.end = finish;
      else
        result.push({
          key: day.toISODate() + "-" + index,
          start: first,
          end: finish,
        });
    });
  }
  return result;
}
function aheadMinutes(policy, instant, now, timezone) {
  const wall = (ms) => {
    const d = DateTime.fromMillis(ms, { zone: timezone });
    return DateTime.utc(
      d.year,
      d.month,
      d.day,
      d.hour,
      d.minute,
      d.second,
      d.millisecond,
    ).toMillis();
  };
  const opening = (policy.periodBookingOpens || "00:00")
    .split(":")
    .reduce(
      (sum, part, index) => sum + Number(part) * [60, 1, 1 / 60][index],
      0,
    );
  return (wall(instant) - wall(now)) / 60000 - (720 - opening);
}
function needsRemap(before, after) {
  const previous = before.policy.periods || [],
    next = after.policy.periods || [];
  if (!previous.length && !next.length) return false;
  // Appending at the end is MRBS's documented no-remap case. Existing start
  // and end indices retain their meaning, including the exclusive end edge.
  return (
    before.timezone !== after.timezone ||
    !previous.length ||
    !next.length ||
    previous.length > next.length ||
    previous.some((period, index) => period.name !== next[index]?.name)
  );
}
module.exports = {
  untimed,
  windows,
  realWindows,
  validate,
  metadata,
  clockBlocks,
  calendarIntervals,
  aheadMinutes,
  needsRemap,
};
