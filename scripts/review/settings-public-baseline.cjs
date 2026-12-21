// Read-only negative control. Outputs key-presence booleans, never configuration values.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { createRequire } = require('node:module');
if (process.env.DB_NAME !== 'company_intranet_settings_privacy_review' || !['127.0.0.1','localhost'].includes(process.env.DB_HOST) || String(process.env.DB_PORT) !== '3317') throw Error('Dedicated local settings review environment required');
const file = path.resolve(process.argv[2] || '');
const sourceHash = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
// Exact original route bytes from9ba11bf, also recorded in the Quick Access packet.
assert.equal(sourceHash, '5f159f559868fab39a3169afc3d265f3f7ad062ff106d9a3ad7bd926d70e5352', 'Pinned original settings route required');
const backendRequire = createRequire(path.resolve('backend/package.json'));
const express = backendRequire('express');
const app = express(); app.use('/api/settings', require(file));
let server;
(async () => {
  server = await new Promise(resolve => { const listener = app.listen(0,'127.0.0.1',()=>resolve(listener)); });
  const base = `http://127.0.0.1:${server.address().port}/api/settings`;
  const list = await (await fetch(base)).json();
  const direct = await fetch(base + '/smtp_password');
  const report = { baseline: '9ba11bf2cecbbe2cda5740d03ecae0a41b650796', routeSha256: sourceHash, anonymousListIncludesSmtpPassword: Object.hasOwn(list.data,'smtp_password'), anonymousDirectPrivateStatus: direct.status, expectedRegressionReproduced: false, readOnly: true, productionAccess: false };
  report.expectedRegressionReproduced = report.anonymousListIncludesSmtpPassword && direct.status === 200;
  assert(report.expectedRegressionReproduced, 'Original privacy regression was not reproduced');
  fs.writeFileSync('tmp/settings-baseline-results.json', JSON.stringify(report,null,2)+'\n');
  console.log('PASS pinned baseline reproduces anonymous private-key exposure using synthetic local fixtures');
})().catch(()=>{process.exitCode=1;console.error('Baseline control failed; values omitted');}).finally(async()=>{
  if(server) await new Promise(resolve=>server.close(resolve));
  const sourceRequire=createRequire(file);
  await sourceRequire('../database/connection').pool.end();
});
