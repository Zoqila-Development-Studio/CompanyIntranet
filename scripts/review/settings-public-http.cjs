// Run only with the dedicated local review database; never sends email.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { randomUUID, randomBytes } = require('node:crypto');
const { createRequire } = require('node:module');
const backendRequire = createRequire(path.resolve('backend/package.json'));
const express = backendRequire('express');
const jwt = backendRequire('jsonwebtoken');
if (process.env.DB_NAME !== 'company_intranet_settings_privacy_review' || !['127.0.0.1', 'localhost'].includes(process.env.DB_HOST) || String(process.env.DB_PORT) !== '3317' || !process.env.JWT_SECRET) throw Error('Dedicated local settings review environment required');
const { query, pool } = require('../../backend/src/database/connection');
const { audit } = require('./settings-public-inventory.cjs');
const result = { groups: [], database: process.env.DB_NAME, databasePort: 3317, framework: 'actual Express router/current-user auth + MariaDB', productionAccess: false, smtpConnections: false };
const actors = {};
let server, base;
async function group(name, check) {
  result.activeGroup = name;
  await check(); result.groups.push({ name, passed: true }); delete result.activeGroup; console.log('PASS ' + name);
}
async function request(route, role, method = 'GET', body) {
  const headers = {};
  if (role) headers.Authorization = 'Bearer ' + actors[role].token;
  if (body) headers['Content-Type'] = 'application/json';
  const response = await fetch(base + route, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, body: await response.json() };
}
async function setting(key, value, type = 'string') {
  const stored = type === 'json' ? JSON.stringify(value) : String(value);
  await query('INSERT INTO settings(id,setting_key,setting_value,setting_type) VALUES(?,?,?,?)', [randomUUID(), key, stored, type]);
}
async function run() {
  const count = await query('SELECT COUNT(*) AS total FROM settings');
  assert.equal(Number(count[0].total), 0, 'Existing fixture/settings are preserved; use a fresh dedicated review database');
  const inventory = audit();
  const publicValues = Object.fromEntries(inventory.publicKeys.map(key => [key, 'Public ' + key]));
  Object.assign(publicValues, {
    site_name: 'Settings review portal', admin_email: 'help@example.invalid', logo_url: '/uploads/branding/company.png',
    logo_size: 48, favicon_url: '/uploads/branding/settings.ico', show_welcome: true,
    allow_registration: false, maintenance_mode: false, articles_per_page: 10,
    theme_palette: { primary: '#405038', foreground: '#14201d' },
    role_permissions: { user: { news: true } }, custom_roles: ['custom-review'],
    quick_access_resource_ids: ['resource-b', 'resource-a']
  });
  for (const [key, value] of Object.entries(publicValues)) await setting(key, value, typeof value === 'object' ? 'json' : typeof value === 'boolean' ? 'boolean' : typeof value === 'number' ? 'number' : 'string');
  const secret = randomBytes(32).toString('hex'); // Synthetic fixture, never printed or exported.
  const privateKeys = ['smtp_host','smtp_port','smtp_secure','smtp_user','smtp_password','from_email','from_name','email_enabled','email_template_password_reset_subject','email_template_password_reset_body','future_provider_credential','__proto__'];
  for (const key of privateKeys) await setting(key, secret);
  for (const role of ['admin', 'editor', 'user']) {
    const id = randomUUID();
    await query("INSERT INTO users(id,email,password,name,role,status) VALUES(?,?,?,?,?,'active')", [id, `settings-${id}@example.invalid`, 'no-login-test-account', 'Settings Review ' + role, role]);
    actors[role] = { id, token: jwt.sign({ userId: id, role: 'admin' }, process.env.JWT_SECRET, { expiresIn: '10m' }) };
  }
  const app = express(); app.use(express.json()); app.use('/api/settings', require('../../backend/src/routes/settings'));
  server = await new Promise(resolve => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
  base = `http://127.0.0.1:${server.address().port}/api/settings`;
  await group('anonymous/user/editor/admin generic lists expose only exact public keys and retain typed values', async () => {
    for (const role of [undefined, 'user', 'editor', 'admin']) {
      const response = await request('/', role); assert.equal(response.status, 200);
      assert.deepEqual(response.body.data, publicValues);
      assert(!JSON.stringify(response.body).includes(secret), 'Private fixture must not appear in public response');
    }
  });
  await group('private/unknown/direct/encoded keys are uniformly unavailable to every generic reader', async () => {
    for (const role of [undefined, 'user', 'editor', 'admin']) for (const key of [...privateKeys, 'not_created_yet', 'SMTP_PASSWORD', 'smtp_password ']) {
      const response = await request('/' + encodeURIComponent(key), role);
      assert.equal(response.status, 404); assert.deepEqual(response.body, { success: false, message: 'Setting not found' });
    }
  });
  await group('public scalar reads preserve number/boolean/JSON and JSON null/empty distinctions', async () => {
    for (const [key, expected] of Object.entries(publicValues)) {
      const response = await request('/' + key); assert.equal(response.status, 200); assert.deepEqual(response.body.data.value, expected);
    }
    for (const value of [[], null, ['resource-a']]) {
      assert.equal((await request('/quick_access_resource_ids', 'admin', 'PUT', { value, type: 'json' })).status, 200);
      assert.deepEqual((await request('/quick_access_resource_ids')).body.data.value, value);
    }
  });
  await group('case-insensitive and trailing-space MariaDB matches cannot expand the public policy', async () => {
    for (const variant of ['SITE_DESCRIPTION', 'site_description ']) {
      await query('UPDATE settings SET setting_key=? WHERE setting_key=?', [variant, 'site_description']);
      assert(!Object.hasOwn((await request('/')).body.data, variant));
      assert(!Object.hasOwn((await request('/')).body.data, 'site_description'));
      assert.equal((await request('/site_description')).status, 404);
      assert.equal((await request('/' + encodeURIComponent(variant))).status, 404);
      await query('UPDATE settings SET setting_key=? WHERE setting_key=?', ['site_description', variant]);
    }
  });
  await group('theme branding fallback preserves logo precedence and active favicon behavior', async () => {
    const themeId = randomUUID();
    await query('INSERT INTO theme_settings(id,name,logo_url,favicon_url,is_active) VALUES(?,?,?,?,TRUE)', [themeId, 'Settings review', '/theme/logo.png', '/theme/icon.ico']);
    let data = (await request('/')).body.data; assert.equal(data.logo_url, publicValues.logo_url); assert.equal(data.favicon_url, '/theme/icon.ico');
    await query('DELETE FROM settings WHERE setting_key=?', ['logo_url']);
    data = (await request('/')).body.data; assert.equal(data.logo_url, '/theme/logo.png'); assert.equal(data.favicon_url, '/theme/icon.ico');
    await setting('logo_url', publicValues.logo_url);
  });
  await group('dedicated email/template GET and PUT enforce current persisted administrator role', async () => {
    for (const role of [undefined, 'user', 'editor']) for (const route of ['/email', '/email/templates']) {
      const expected = role ? 403 : 401;
      assert.equal((await request(route, role)).status, expected);
      assert.equal((await request(route, role, 'PUT', {})).status, expected);
    }
    const config = { smtp_host: 'mail.example.invalid', smtp_port: 2525, smtp_secure: true, smtp_user: 'review-account', smtp_password: secret, from_email: 'review@example.invalid', from_name: 'Review mail', email_enabled: false };
    assert.equal((await request('/email', 'admin', 'PUT', config)).status, 200);
    const read = await request('/email', 'admin'); assert.equal(read.status, 200);
    assert(JSON.stringify(read.body.data) === JSON.stringify(config), 'Administrator email readback must match synthetic configuration');
    const stored = await query('SELECT setting_key,setting_type FROM settings WHERE setting_key IN (?,?)', ['smtp_port','smtp_secure']);
    assert.equal(stored.find(row => row.setting_key === 'smtp_port').setting_type, 'number');
    assert.equal(stored.find(row => row.setting_key === 'smtp_secure').setting_type, 'boolean');
    assert.equal((await request('/email/templates', 'admin', 'PUT', { email_template_password_reset_subject: 'Local review subject' })).status, 200);
    assert.equal((await request('/email/templates', 'admin')).body.data.email_template_password_reset_subject, 'Local review subject');
    const publicData = (await request('/')).body.data;
    for (const key of privateKeys) assert(!Object.hasOwn(publicData, key));
    assert(!JSON.stringify(publicData).includes(secret));
  });
  await group('generic writes remain admin-only and new configuration remains private by default', async () => {
    for (const role of [undefined,'user','editor']) {
      assert.equal((await request('/site_name', role, 'PUT', { value: 'denied' })).status, role ? 403 : 401);
      assert.equal((await request('/bulk', role, 'POST', { settings: { site_name: 'denied' } })).status, role ? 403 : 401);
    }
    assert.equal((await request('/bulk', 'admin', 'POST', { settings: { site_name: 'Public updated name', new_credential_kind: secret } })).status, 200);
    assert.equal((await request('/site_name')).body.data.value, 'Public updated name');
    assert.equal((await request('/new_credential_kind')).status, 404);
    assert(!Object.hasOwn((await request('/')).body.data, 'new_credential_kind'));
  });
  await group('same administrator JWT loses email access immediately on demotion and inactivity', async () => {
    await query("UPDATE users SET role='user' WHERE id=?", [actors.admin.id]);
    for (const route of ['/email', '/email/templates']) {
      assert.equal((await request(route, 'admin')).status, 403);
      assert.equal((await request(route, 'admin', 'PUT', {})).status, 403);
    }
    await query("UPDATE users SET status='inactive' WHERE id=?", [actors.admin.id]);
    assert.equal((await request('/email', 'admin')).status, 401);
  });
}
run().then(() => { result.passed = result.groups.length; result.failed = 0; }).catch(() => { result.failed = 1; process.exitCode = 1; console.error('Settings HTTP acceptance failed; response/credential values are intentionally omitted'); }).finally(async () => {
  for (const actor of Object.values(actors)) await query("UPDATE users SET status='inactive' WHERE id=?", [actor.id]);
  const status = actors.admin && await query('SELECT status FROM users WHERE id IN (?,?,?)', Object.values(actors).map(actor => actor.id));
  result.cleanup = { ownedAccountsInactive: status?.length === 3 && status.every(row => row.status === 'inactive') };
  if (server) await new Promise(resolve => server.close(resolve));
  await pool.end();
  fs.mkdirSync('tmp', { recursive: true }); fs.writeFileSync('tmp/settings-http-results.json', JSON.stringify(result, null, 2) + '\n');
});
