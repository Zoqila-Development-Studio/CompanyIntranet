"use strict";
const roomId = location.pathname.split("/").filter(Boolean).pop();
const endpoint = "/api/booking/display/" + encodeURIComponent(roomId);
let verifiedAt = 0,
  receivedAt = 0,
  validFor = 0,
  zone = "Africa/Johannesburg",
  timer,
  generation = 0;
let lastAccepted = 0;
let unverifiedReason = "";
const $ = (id) => document.getElementById(id);
const time = (value) =>
  new Intl.DateTimeFormat(navigator.language, {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(value));
const day = (value) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(value));
const dateTime = (value) =>
  new Intl.DateTimeFormat(navigator.language, {
    timeZone: zone,
    dateStyle: "medium",
    timeStyle: "medium",
  }).format(new Date(value));
const range = (start, end) =>
  (day(start) === day(verifiedAt) ? time(start) : dateTime(start)) +
  " – " +
  (day(end) === day(start) ? time(end) : dateTime(end));
function unverified(message) {
  unverifiedReason = message;
  $("status").textContent = "Status unverified";
  $("status").dataset.status = "Unknown";
  $("freshness").textContent = message;
  $("next").textContent = "";
  $("reserved-heading").textContent = "Last verified reserved times";
  $("empty").textContent = "Reserved times may be out of date.";
}
function tick() {
  const elapsed = performance.now() - receivedAt;
  // Trust server time for the clock; use monotonic time for freshness even if
  // the tablet clock is changed. Expire the snapshot at a reservation boundary.
  const now = new Date(verifiedAt ? verifiedAt + elapsed : Date.now());
  $("clock").textContent = time(now);
  $("date").textContent = new Intl.DateTimeFormat(navigator.language, {
    timeZone: zone,
    dateStyle: "full",
  }).format(now);
  if (!verifiedAt || elapsed >= validFor)
    unverified(
      !verifiedAt && unverifiedReason
        ? unverifiedReason
        : "Data is stale. Reconnecting…",
    );
}
async function refresh() {
  clearTimeout(timer);
  const request = ++generation,
    started = performance.now();
  const verification = Array.from(
    crypto.getRandomValues(new Uint32Array(4)),
  ).join("-");
  const controller = new AbortController(),
    timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(endpoint + "/status?request=" + verification, {
      cache: "no-store",
      credentials: "same-origin",
      signal: controller.signal,
    });
    if (request !== generation) return;
    if (response.status === 401) {
      $("pair").hidden = false;
      throw Error("This tablet needs pairing.");
    }
    if (response.status === 409) {
      $("pair").hidden = true;
      const problem = await response.json();
      throw Error(problem.message || "Live room status is unavailable.");
    }
    if (!response.ok) throw Error("Live room status is unavailable.");
    const result = await response.json(),
      data = result.data;
    if (request !== generation) return;
    const verified = Date.parse(data?.verified_at),
      until = Date.parse(data?.valid_until),
      elapsed = performance.now() - started;
    if (
      !data ||
      data.verification !== verification ||
      verified <= lastAccepted ||
      !["Available", "Busy", "Closed", "Unknown"].includes(data.status) ||
      !Number.isFinite(verified) ||
      !Number.isFinite(until) ||
      until <= verified ||
      until - verified > 45000 ||
      !Array.isArray(data.blocks) ||
      elapsed >= until - verified
    )
      throw Error("Status response is stale.");
    zone = data.timezone;
    time(verified);
    verifiedAt = verified;
    unverifiedReason = "";
    lastAccepted = verified;
    receivedAt = performance.now();
    validFor = until - verified - elapsed;
    $("pair").hidden = true;
    $("room").textContent = data.room;
    $("status").textContent =
      data.status === "Unknown" ? "Status unverified" : data.status;
    $("status").dataset.status = data.status;
    $("freshness").textContent =
      (data.status_reason ? data.status_reason + " " : "") +
      "Updated " +
      time(verifiedAt);
    $("next").textContent =
      data.period_mode === "untimed"
        ? "Current and next status need clock mappings."
        : data.next
          ? "Next reserved: " + range(data.next.start, data.next.end)
          : "No upcoming reservations";
    $("reserved-heading").textContent =
      data.period_mode === "untimed"
        ? "Today’s reserved periods"
        : "Today’s reserved times";
    $("blocks").replaceChildren(
      ...data.blocks.map((block) => {
        const li = document.createElement("li");
        li.textContent =
          (data.period_mode === "untimed"
            ? block.period_start +
              (block.period_end === block.period_start
                ? ""
                : "–" + block.period_end)
            : range(block.start, block.end)) + " · Reserved";
        return li;
      }),
    );
    $("empty").textContent = data.blocks.length
      ? ""
      : data.period_mode === "untimed"
        ? "No reserved periods today"
        : "No reserved times today";
    tick();
  } catch (error) {
    if (request !== generation) return;
    verifiedAt = 0;
    unverified(error.message + " Status cannot be verified.");
  } finally {
    clearTimeout(timeout);
  }
  if (request === generation) timer = setTimeout(refresh, 15000);
}
$("pair").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("pair-error").textContent = "";
  try {
    const response = await fetch(endpoint + "/pair", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: $("code").value.trim() }),
    });
    if (!response.ok)
      throw Error("Pairing failed. Check the code and try again.");
    $("code").value = "";
    $("pair").hidden = true;
    await refresh();
  } catch (error) {
    $("pair-error").textContent = error.message;
  }
});
$("fullscreen").addEventListener("click", () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
});
window.addEventListener("online", refresh);
window.addEventListener("offline", () => {
  generation++;
  clearTimeout(timer);
  verifiedAt = 0;
  unverified("Offline. Data is stale.");
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    verifiedAt = 0;
    unverified("Checking live room status…");
    refresh();
  }
});
window.addEventListener("pageshow", () => {
  verifiedAt = 0;
  unverified("Checking live room status…");
  refresh();
});
setInterval(tick, 1000);
refresh();
