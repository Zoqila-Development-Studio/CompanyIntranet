// Review-only launcher: retain the real app's middleware/routes without its
// startup port-killing routine. Never load this against a production database.
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const assert = require("node:assert/strict");
const env = JSON.parse(
  fs.readFileSync("tmp/booking-search-pdf-final-private-env.json", "utf8"),
);
assert.equal(env.DB_NAME, "company_intranet_booking_search_ui_review");
assert.equal(env.DB_HOST, "127.0.0.1");
assert.equal(env.DB_PORT, "3317");
assert.equal(env.PORT, "3224");
Object.assign(process.env, env);
const filename = path.resolve("backend/src/index.js");
const source = fs.readFileSync(filename, "utf8");
assert.equal(
  source.split("startServer();").length,
  2,
  "Unexpected app entry point",
);
const child = new Module(filename, module);
child.filename = filename;
child.paths = Module._nodeModulePaths(path.dirname(filename));
child._compile(
  source.replace(
    "startServer();",
    'app.listen(Number(process.env.PORT), "127.0.0.1", () => console.log("Booking Search review API ready on loopback " + process.env.PORT));',
  ),
  filename,
);
