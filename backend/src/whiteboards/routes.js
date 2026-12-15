const express = require('express');
const { randomUUID } = require('crypto');
const { query } = require('../database/connection');
const { verifyToken } = require('../middleware/auth');
const v = require('./validation');
const router = express.Router();
const wrap = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res)).catch(next);
const metadata = 'id,title,revision,created_at,updated_at';
const ok = (res, data) => res.json({ success: true, data });
const scene = (row) =>
  typeof row.scene === 'string' ? JSON.parse(row.scene) : row.scene;
async function owned(req) {
  const rows = await query(
    'SELECT * FROM whiteboards WHERE id=? AND owner_id=?',
    [req.params.id, req.user.id],
  );
  if (!rows.length) throw new v.WhiteboardError(404, 'Whiteboard not found');
  return rows[0];
}
async function conflict(req) {
  const row = await owned(req);
  throw new v.WhiteboardError(
    409,
    'This board changed in another tab or device. Your unsaved work is preserved. Save a separate copy or reload the latest board.',
    'REVISION_CONFLICT',
  );
}
router.use(verifyToken);
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
router.get(
  '/',
  wrap(async (req, res) =>
    ok(
      res,
      await query(
        `SELECT ${metadata} FROM whiteboards WHERE owner_id=? ORDER BY updated_at DESC,id DESC`,
        [req.user.id],
      ),
    ),
  ),
);
router.post(
  '/validate',
  wrap(async (req, res) => ok(res, v.validateScene(req.body.scene))),
);
router.post(
  '/',
  wrap(async (req, res) => {
    const title = v.title(
        req.body.title === undefined ? 'Untitled whiteboard' : req.body.title,
      ),
      data = v.validateScene(
        req.body.scene || {
          elements: [],
          appState: { viewBackgroundColor: '#ffffff' },
          files: {},
        },
      ),
      id = randomUUID();
    await query(
      'INSERT INTO whiteboards (id,owner_id,title,scene) VALUES (?,?,?,?)',
      [id, req.user.id, title, JSON.stringify(data)],
    );
    ok(res, { id, title, revision: 1 });
  }),
);
router.get(
  '/:id',
  wrap(async (req, res) => {
    const row = await owned(req);
    ok(res, {
      id: row.id,
      title: row.title,
      revision: row.revision,
      created_at: row.created_at,
      updated_at: row.updated_at,
      scene: scene(row),
    });
  }),
);
router.get(
  '/:id/files/:file',
  wrap(async (req, res) => {
    const row = await owned(req),
      files = scene(row).files,
      file = Object.hasOwn(files, req.params.file)
        ? files[req.params.file]
        : null;
    if (!file) throw new v.WhiteboardError(404, 'Image not found');
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Content-Security-Policy', "default-src 'none'; sandbox");
    res
      .type(file.mimeType)
      .send(Buffer.from(file.dataURL.split(',')[1], 'base64'));
  }),
);
router.put(
  '/:id',
  wrap(async (req, res) => {
    await owned(req);
    const revision = v.revision(req.body.revision),
      title = v.title(req.body.title),
      data = v.validateScene(req.body.scene);
    const result = await query(
      'UPDATE whiteboards SET title=?,scene=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP(3) WHERE id=? AND owner_id=? AND revision=?',
      [title, JSON.stringify(data), req.params.id, req.user.id, revision],
    );
    if (!result.affectedRows) return conflict(req);
    ok(res, { id: req.params.id, title, revision: revision + 1 });
  }),
);
router.patch(
  '/:id',
  wrap(async (req, res) => {
    await owned(req);
    const revision = v.revision(req.body.revision),
      title = v.title(req.body.title);
    const result = await query(
      'UPDATE whiteboards SET title=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP(3) WHERE id=? AND owner_id=? AND revision=?',
      [title, req.params.id, req.user.id, revision],
    );
    if (!result.affectedRows) return conflict(req);
    ok(res, { id: req.params.id, title, revision: revision + 1 });
  }),
);
router.post(
  '/:id/duplicate',
  wrap(async (req, res) => {
    const row = await owned(req),
      id = randomUUID();
    // Ownership is derived again in the INSERT SELECT; no administrator bypass exists.
    const result = await query(
      'INSERT INTO whiteboards (id,owner_id,title,scene) SELECT ?,owner_id,?,scene FROM whiteboards WHERE id=? AND owner_id=?',
      [
        id,
        (row.title.slice(0, 153) + ' (copy)').slice(0, 160),
        row.id,
        req.user.id,
      ],
    );
    if (!result.affectedRows)
      throw new v.WhiteboardError(404, 'Whiteboard not found');
    ok(res, { id, revision: 1 });
  }),
);
router.delete(
  '/:id',
  wrap(async (req, res) => {
    await owned(req);
    const revision = v.revision(Number(req.query.revision));
    const result = await query(
      'DELETE FROM whiteboards WHERE id=? AND owner_id=? AND revision=?',
      [req.params.id, req.user.id, revision],
    );
    if (!result.affectedRows) return conflict(req);
    ok(res, { deleted: true });
  }),
);
router.use((err, req, res, next) => {
  if (err instanceof v.WhiteboardError)
    return res
      .status(err.status)
      .json({ success: false, message: err.message, code: err.code });
  next(err);
});
module.exports = router;
