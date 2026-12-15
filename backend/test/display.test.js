const { test } = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
function display(fetcher) {
  let monotonic = 1000,
    interval;
  const events = {},
    elements = new Map();
  const element = (id) => {
    if (!elements.has(id))
      elements.set(id, {
        textContent: "",
        dataset: {},
        hidden: true,
        addEventListener(name, fn) {
          events[id + ":" + name] = fn;
        },
        replaceChildren() {},
      });
    return elements.get(id);
  };
  const context = {
    location: { pathname: "/boardroom-display/test" },
    document: {
      getElementById: element,
      createElement: () => ({}),
      addEventListener(name, fn) {
        events["document:" + name] = fn;
      },
    },
    window: {
      addEventListener: (name, fn) => {
        events[name] = fn;
      },
    },
    performance: { now: () => monotonic },
    Date,
    Intl,
    navigator: { language: "en-ZA" },
    AbortSignal,
    AbortController,
    crypto: require("node:crypto").webcrypto,
    fetch: fetcher,
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: (fn) => {
      interval = fn;
    },
  };
  vm.runInNewContext(
    fs.readFileSync(require.resolve("../public/boardroom/display.js"), "utf8"),
    context,
  );
  return {
    element,
    events,
    advance: (ms) => {
      monotonic += ms;
      interval();
    },
    settle: () => new Promise((resolve) => setImmediate(resolve)),
  };
}
const payload = {
  room: "Review room",
  timezone: "Africa/Johannesburg",
  status: "Available",
  verified_at: "2035-01-01T07:00:00Z",
  valid_until: "2035-01-01T07:00:30Z",
  next: null,
  blocks: [],
};
const response = (url, data = payload) => ({
  ok: true,
  json: async () => ({
    data: {
      ...data,
      verification: new URL(url, "http://localhost").searchParams.get(
        "request",
      ),
    },
  }),
});
test("tablet status expires monotonically at server validity even with a different device date", async () => {
  const d = display(async (url) => response(url));
  await d.settle();
  assert.equal(d.element("status").textContent, "Available");
  assert.equal(d.element("clock").textContent, "09:00:00");
  d.advance(29999);
  assert.equal(d.element("status").textContent, "Available");
  d.advance(1);
  assert.equal(d.element("status").textContent, "Status unverified");
});
test("a response arriving after the offline event cannot restore Available", async () => {
  let resolve;
  const d = display(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  d.events.offline();
  resolve({ ok: true, json: async () => ({ data: payload }) });
  await d.settle();
  assert.equal(d.element("status").textContent, "Status unverified");
});
test("cached and non-advancing verification responses are stale until a fresh response arrives", async () => {
  let count = 0,
    first;
  const d = display(async (url) => {
    count++;
    if (count === 1) {
      first = response(url);
      return first;
    }
    if (count === 2) return first;
    if (count === 3) return response(url);
    return response(url, { ...payload, verified_at: "2035-01-01T07:00:01Z" });
  });
  await d.settle();
  assert.equal(d.element("status").textContent, "Available");
  d.events.online();
  await d.settle();
  assert.equal(d.element("status").textContent, "Status unverified");
  d.events.online();
  await d.settle();
  assert.equal(d.element("status").textContent, "Status unverified");
  d.events.online();
  await d.settle();
  assert.equal(d.element("status").textContent, "Available");
});
test("returning to a suspended display clears availability before the next fetch completes", async () => {
  let count = 0,
    resolve;
  const d = display(async (url) => {
    if (++count === 1) return response(url);
    return new Promise((r) => {
      resolve = () =>
        r(response(url, { ...payload, verified_at: "2035-01-01T07:00:01Z" }));
    });
  });
  await d.settle();
  d.events["document:visibilitychange"]();
  assert.equal(d.element("status").textContent, "Status unverified");
  resolve();
  await d.settle();
  assert.equal(d.element("status").textContent, "Available");
});
test("successful pairing stays paired when untimed status is unverifiable and its reason survives clock ticks", async () => {
  let paired = false;
  const d = display(async (url, options) => {
    if (options?.method === "POST") {
      paired = true;
      return { ok: true };
    }
    return paired
      ? response(url, {
          ...payload,
          status: "Unknown",
          period_mode: "untimed",
          status_reason: "Configure clock times for this room's periods",
          blocks: [{ period_start: "Assembly", period_end: "Workshop" }],
        })
      : { ok: false, status: 401 };
  });
  await d.settle();
  assert.equal(d.element("pair").hidden, false);
  d.element("code").value = "synthetic-pair-code";
  await d.events["pair:submit"]({ preventDefault() {} });
  await d.settle();
  assert.equal(d.element("pair").hidden, true);
  assert.equal(d.element("status").dataset.status, "Unknown");
  assert.equal(d.element("room").textContent, payload.room);
  assert.match(d.element("freshness").textContent, /Configure clock times/);
  d.advance(5000);
  assert.match(d.element("freshness").textContent, /Configure clock times/);
  assert.equal(d.element("status").textContent, "Status unverified");
});
