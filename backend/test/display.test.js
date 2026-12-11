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
        addEventListener() {},
        replaceChildren() {},
      });
    return elements.get(id);
  };
  const context = {
    location: { pathname: "/boardroom-display/test" },
    document: {
      getElementById: element,
      createElement: () => ({}),
      addEventListener() {},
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
test("tablet status expires monotonically at server validity even with a different device date", async () => {
  const d = display(async () => ({
    ok: true,
    json: async () => ({ data: payload }),
  }));
  await d.settle();
  assert.equal(d.element("status").textContent, "Available");
  assert.equal(d.element("clock").textContent, "09:00");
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
