const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('crypto');
const fs = require('fs');
const path = require('path');
if (
  !/test|review/.test(process.env.DB_NAME || '') ||
  !['localhost', '127.0.0.1'].includes(process.env.DB_HOST || 'localhost')
)
  throw Error('Use an isolated local review/test database');
const express = require('express'),
  jwt = require('jsonwebtoken');
const { query, pool } = require('../src/database/connection');
const app = express();
app.use(express.json({ limit: '10mb' }));
app.use('/api/whiteboards', require('../src/whiteboards/routes'));
app.use((err, req, res, next) =>
  res.status(err.status || 500).json({ success: false, message: err.message }),
);
let server, base, owner, other, admin, board;
const png = fs.readFileSync(path.resolve(__dirname, '../../public/logo.png'));
const element = (id, type = 'rectangle', extra = {}) => ({
  id,
  type,
  x: 100,
  y: 100,
  width: 120,
  height: 80,
  angle: 0,
  version: 1,
  ...extra,
});
const drawing = () => ({
  elements: [
    element('shape'),
    element('text', 'text', { text: 'Private whiteboard note' }),
    element('image', 'image', { fileId: 'image-fixture' }),
  ],
  appState: {
    viewBackgroundColor: '#ffffff',
    scrollX: 10,
    scrollY: 20,
    zoom: { value: 1 },
    collaborators: {},
  },
  files: {
    'image-fixture': {
      id: 'image-fixture',
      mimeType: 'image/png',
      dataURL: 'data:image/png;base64,' + png.toString('base64'),
      created: Date.now(),
    },
  },
});
async function request(method, path, actor = owner, body) {
  const response = await fetch(base + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(actor
        ? {
            Authorization:
              'Bearer ' +
              jwt.sign({ userId: actor.id }, process.env.JWT_SECRET),
          }
        : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return {
    status: response.status,
    json: response.headers.get('content-type')?.includes('application/json')
      ? await response.json()
      : null,
    response,
  };
}
before(async () => {
  const actors = [];
  for (const role of ['user', 'user', 'admin']) {
    const id = randomUUID();
    await query(
      'INSERT INTO users (id,email,name,password,role,status) VALUES (?,?,?,?,?,?)',
      [
        id,
        id + '@example.invalid',
        'Whiteboard test',
        'service-test-only',
        role,
        'active',
      ],
    );
    actors.push({ id, role });
  }
  [owner, other, admin] = actors;
  server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  base = 'http://127.0.0.1:' + server.address().port + '/api/whiteboards';
});
after(async () => {
  await new Promise((r) => server.close(r));
  await pool.end();
});
test('authenticated creation derives ownership and persists scene, settings and image bytes', async () => {
  assert.equal((await request('GET', '', null)).status, 401);
  const created = await request('POST', '', owner, {
    title: 'Private board',
    owner_id: other.id,
    scene: drawing(),
  });
  assert.equal(created.status, 200);
  board = created.json.data;
  const read = await request('GET', '/' + board.id);
  assert.equal(read.json.data.scene.elements.length, 3);
  assert.equal(read.json.data.scene.appState.scrollX, 10);
  assert.equal(read.json.data.scene.appState.collaborators, undefined);
  assert.equal(
    (await query('SELECT owner_id FROM whiteboards WHERE id=?', [board.id]))[0]
      .owner_id,
    owner.id,
  );
  const file = await request('GET', '/' + board.id + '/files/image-fixture');
  assert.equal(file.status, 200);
  assert.deepEqual(Buffer.from(await file.response.arrayBuffer()), png);
});
test('second users and administrators cannot list, read, mutate, duplicate, delete or download an owner board', async () => {
  for (const actor of [other, admin]) {
    const list = await request('GET', '', actor);
    assert.ok(!list.json.data.some((x) => x.id === board.id));
    for (const [method, path, body] of [
      ['GET', '/' + board.id],
      ['GET', '/' + board.id + '/files/image-fixture'],
      [
        'PUT',
        '/' + board.id,
        { title: 'Hijack', revision: 1, scene: drawing() },
      ],
      ['PATCH', '/' + board.id, { title: 'Hijack', revision: 1 }],
      ['POST', '/' + board.id + '/duplicate', {}],
      ['DELETE', '/' + board.id + '?revision=1'],
    ])
      assert.equal(
        (await request(method, path, actor, body)).status,
        404,
        method + ' ' + path + ' ' + actor.role,
      );
  }
});
test('concurrent saves use compare-and-swap and return an explicit conflict', async () => {
  const bodies = ['Tab A', 'Tab B'].map((title) => ({
    title,
    revision: 1,
    scene: drawing(),
  }));
  const results = await Promise.all(
    bodies.map((body) => request('PUT', '/' + board.id, owner, body)),
  );
  assert.equal(results.filter((x) => x.status === 200).length, 1);
  assert.equal(results.filter((x) => x.status === 409).length, 1);
  assert.equal(
    results.find((x) => x.status === 409).json.code,
    'REVISION_CONFLICT',
  );
  const read = await request('GET', '/' + board.id);
  assert.equal(read.json.data.revision, 2);
  assert.ok(['Tab A', 'Tab B'].includes(read.json.data.title));
  const staleDelete = await request('DELETE', '/' + board.id + '?revision=1');
  assert.equal(staleDelete.status, 409);
});
test('revision-checked renaming retains the drawing and duplication embeds independent images', async () => {
  const renamed = await request('PATCH', '/' + board.id, owner, {
    title: 'Renamed board',
    revision: 2,
  });
  assert.equal(renamed.json.data.revision, 3);
  const duplicate = await request(
    'POST',
    '/' + board.id + '/duplicate',
    owner,
    { owner_id: other.id },
  );
  assert.equal(duplicate.status, 200);
  const copy = await request('GET', '/' + duplicate.json.data.id);
  assert.equal(
    copy.json.data.scene.elements[1].text,
    'Private whiteboard note',
  );
  assert.ok(copy.json.data.title.endsWith('(copy)'));
  const deleted = await request('DELETE', '/' + board.id + '?revision=3');
  assert.equal(deleted.status, 200);
  assert.equal((await request('GET', '/' + board.id)).status, 404);
  assert.equal(
    (await request('GET', '/' + board.id + '/files/image-fixture')).status,
    404,
  );
  assert.equal(
    (await request('GET', '/' + copy.json.data.id + '/files/image-fixture'))
      .status,
    200,
  );
});
test('imports reject external files, SVG, mismatched image MIME, missing files and invalid geometry', async () => {
  const cases = [];
  let data = drawing();
  data.files['image-fixture'].dataURL = 'https://example.com/image.png';
  cases.push(data);
  data = drawing();
  data.files['image-fixture'] = {
    id: 'image-fixture',
    mimeType: 'image/svg+xml',
    dataURL: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
  };
  cases.push(data);
  data = drawing();
  data.files['image-fixture'].mimeType = 'image/jpeg';
  cases.push(data);
  data = drawing();
  data.files = {};
  cases.push(data);
  data = drawing();
  data.elements[0].x = null;
  cases.push(data);
  data = drawing();
  data.elements.push({ ...data.elements[0] });
  cases.push(data);
  for (const scene of cases)
    assert.equal(
      (await request('POST', '/validate', owner, { scene })).status,
      400,
    );
});
test('import and save enforce size, title, depth, unsafe keys and revision validation', async () => {
  const huge = drawing();
  huge.oversize = 'x'.repeat(8 * 1024 * 1024);
  assert.equal(
    (await request('POST', '/validate', owner, { scene: huge })).status,
    413,
  );
  assert.equal(
    (await request('POST', '', owner, { title: ' ', scene: drawing() })).status,
    400,
  );
  const dangerous = JSON.parse(
    '{"elements":[],"files":{},"appState":{"__proto__":{"polluted":true}}}',
  );
  assert.equal(
    (await request('POST', '/validate', owner, { scene: dangerous })).status,
    400,
  );
  assert.equal({}.polluted, undefined);
  const deep = drawing();
  deep.appState.extra = {};
  let cur = deep.appState.extra;
  for (let i = 0; i < 32; i++) {
    cur.next = {};
    cur = cur.next;
  }
  assert.equal(
    (await request('POST', '/validate', owner, { scene: deep })).status,
    400,
  );
});
test('deactivating an owner revokes whiteboard and file access on existing tokens', async () => {
  const b = await request('POST', '', owner, {
    title: 'Deactivated test',
    scene: drawing(),
  });
  await query("UPDATE users SET status='inactive' WHERE id=?", [owner.id]);
  assert.equal((await request('GET', '/' + b.json.data.id)).status, 401);
  assert.equal(
    (await request('GET', '/' + b.json.data.id + '/files/image-fixture'))
      .status,
    401,
  );
});
