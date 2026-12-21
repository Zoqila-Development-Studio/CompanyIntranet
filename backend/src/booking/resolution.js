// MRBS stores the start of its last slot; native policy stores an exclusive
// closing boundary. Keep raw policy intact and derive one effective window for
// the calendar, form and server, including overnight and full-day schedules.
const seconds = (value) =>
  String(value)
    .split(":")
    .reduce(
      (total, part, index) => total + Number(part) * [3600, 60, 1][index],
      0,
    );
function effectivePolicy(policy, settings = {}) {
  if (!settings.forceResolution || policy.periods?.length) return policy;
  const slot = Math.round((settings.newAreaPolicy?.slotMinutes ?? 30) * 60);
  const savedSlot = Math.round(policy.slotMinutes * 60);
  const start = seconds(policy.open);
  let duration = seconds(policy.close) - start;
  if (duration <= 0) duration += 86400;
  const count = Math.floor((duration - savedSlot + slot) / slot);
  if (
    !Number.isSafeInteger(slot) ||
    slot < 1 ||
    duration < savedSlot ||
    count < 1 ||
    count * slot > 86400
  )
    throw new RangeError(
      "The saved opening, closing and slot length must produce a complete slot within a single operating day before applying the shared resolution",
    );
  const end = start + count * slot;
  const clock = end % 86400;
  const close = [
    Math.floor(clock / 3600),
    Math.floor(clock / 60) % 60,
    clock % 60,
  ]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
  return {
    ...policy,
    slotMinutes: slot / 60,
    close,
    _closingDayOffset: Math.floor(end / 86400),
  };
}
module.exports = { effectivePolicy };
