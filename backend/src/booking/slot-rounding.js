// Use the same operating-day origin as the native calendar. In particular,
// post-midnight intervals belong to their overnight operating day, and UTC
// arithmetic keeps the selected fold when local clocks repeat.
function alignmentMode(policy) {
  if (policy.forceSlots || policy.slotAlignment === "strict") return "strict";
  return policy.slotAlignment || "free";
}
function roundRange(occurrence, room, operatingWindow) {
  const { start, end } = occurrence;
  const slot = Math.round(Number(room.policy.slotMinutes) * 60) * 1000;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end < start)
    throw new RangeError(
      "Choose valid timestamps with the end at or after the start",
    );
  if (!Number.isSafeInteger(slot) || slot < 1000 || slot > 86400000)
    throw new RangeError("Choose a valid whole-second slot length");
  const first = operatingWindow(start, room).start.toMillis();
  const last = operatingWindow(
    end > start ? end - 1 : end,
    room,
  ).start.toMillis();
  if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last))
    throw new RangeError("The operating-day boundary is invalid");
  const roundedStart = first + Math.floor((start - first) / slot) * slot;
  let roundedEnd = last + Math.ceil((end - last) / slot) * slot;
  if (roundedEnd === roundedStart) roundedEnd += slot;
  if (roundedEnd <= roundedStart)
    throw new RangeError("The rounded end must be after the start");
  return { start: roundedStart, end: roundedEnd };
}
module.exports = { alignmentMode, roundRange };
