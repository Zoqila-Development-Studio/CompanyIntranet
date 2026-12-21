const fs = require("node:fs");
const assert = require("node:assert/strict");
assert.equal(process.env.DB_NAME, "company_intranet_signature_image_test");
assert.equal(process.env.DB_HOST, "127.0.0.1");
assert.equal(process.env.DB_PORT, "3317");
const { query, pool } = require("../../backend/src/database/connection");
const fixture = JSON.parse(fs.readFileSync("tmp/signature-browser/fixture.json"));
(async () => {
  try {
    await query("UPDATE users SET status='inactive' WHERE id=? AND email=?", [fixture.account.id, fixture.account.email]);
    const rows = await query("SELECT status FROM users WHERE id=?", [fixture.account.id]);
    assert.equal(rows[0]?.status, "inactive");
    fs.writeFileSync("tmp/signature-browser/cleanup.json", JSON.stringify({
      ownSyntheticAccountInactive: true, uploadedReviewFilesRetained: true,
      database: process.env.DB_NAME, productionRequests: 0,
    }, null, 2));
    console.log("Owned synthetic signature account is inactive; review history retained");
  } finally { await pool.end(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
