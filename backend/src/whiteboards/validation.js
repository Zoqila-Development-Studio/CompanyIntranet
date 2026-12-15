const { imageSize } = require('image-size');
const MAX_SCENE_BYTES = 8 * 1024 * 1024,
  MAX_FILE_BYTES = 4 * 1024 * 1024;
const elementTypes = new Set([
  'rectangle',
  'diamond',
  'ellipse',
  'line',
  'arrow',
  'freedraw',
  'text',
  'image',
  'frame',
  'magicframe',
]);
const appKeys = new Set([
  'viewBackgroundColor',
  'gridSize',
  'gridStep',
  'gridModeEnabled',
  'scrollX',
  'scrollY',
  'zoom',
  'theme',
  'currentItemStrokeColor',
  'currentItemBackgroundColor',
  'currentItemFillStyle',
  'currentItemStrokeWidth',
  'currentItemStrokeStyle',
  'currentItemRoughness',
  'currentItemOpacity',
  'currentItemFontFamily',
  'currentItemFontSize',
  'currentItemTextAlign',
  'currentItemStartArrowhead',
  'currentItemEndArrowhead',
  'currentItemRoundness',
  'exportBackground',
  'exportWithDarkMode',
  'exportScale',
  'exportEmbedScene',
]);
class WhiteboardError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const bad = (message) => {
  throw new WhiteboardError(400, message);
};
const object = (value) =>
  value && typeof value === 'object' && !Array.isArray(value);
const finite = (value) =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 1e7;
const id = (value) =>
  typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
function title(value) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 160)
    bad('Title must be between 1 and 160 characters');
  return value.trim();
}
function revision(value) {
  if (!Number.isSafeInteger(value) || value < 1)
    bad('A valid board revision is required');
  return value;
}
function image(file, key) {
  if (
    !object(file) ||
    !id(key) ||
    file.id !== key ||
    typeof file.dataURL !== 'string'
  )
    bad('Invalid embedded image');
  const match =
    /^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(
      file.dataURL,
    );
  if (
    !match ||
    match[1] !== file.mimeType ||
    match[2].length > Math.ceil(MAX_FILE_BYTES / 3) * 4
  )
    bad('Images must be embedded PNG, JPEG, GIF or WebP files up to 4 MB');
  const bytes = Buffer.from(match[2], 'base64');
  if (
    !bytes.length ||
    bytes.length > MAX_FILE_BYTES ||
    bytes.toString('base64') !== match[2]
  )
    bad('Invalid image encoding');
  let dimensions;
  try {
    dimensions = imageSize(bytes);
  } catch {
    bad('Invalid or truncated image');
  }
  const expected = {
    png: 'image/png',
    jpg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
  }[dimensions.type];
  if (
    expected !== file.mimeType ||
    !dimensions.width ||
    !dimensions.height ||
    dimensions.width > 8192 ||
    dimensions.height > 8192 ||
    dimensions.width * dimensions.height > 32000000
  )
    bad(
      'Invalid image type or dimensions (maximum 8192 pixels per side and 32 megapixels)',
    );
  if (
    (dimensions.type === 'png' &&
      !bytes.subarray(-12).includes(Buffer.from('IEND'))) ||
    (dimensions.type === 'jpg' &&
      !(bytes.at(-2) === 0xff && bytes.at(-1) === 0xd9)) ||
    (dimensions.type === 'webp' && bytes.readUInt32LE(4) + 8 > bytes.length)
  )
    bad('Truncated image data');
  return {
    id: key,
    mimeType: file.mimeType,
    dataURL: file.dataURL,
    created: Number.isFinite(file.created) ? file.created : Date.now(),
  };
}
function validateScene(raw) {
  if (
    !object(raw) ||
    !Array.isArray(raw.elements) ||
    !object(raw.appState) ||
    !object(raw.files)
  )
    bad('Scene requires elements, appState and embedded files');
  let serialized;
  try {
    serialized = JSON.stringify(raw);
  } catch {
    bad('Invalid scene JSON');
  }
  if (Buffer.byteLength(serialized) > MAX_SCENE_BYTES)
    throw new WhiteboardError(413, 'Whiteboard exceeds the 8 MB storage limit');
  const stack = [{ value: raw, depth: 0 }];
  while (stack.length) {
    const { value, depth } = stack.pop();
    if (depth > 30) bad('Scene is too deeply nested');
    if (value && typeof value === 'object')
      for (const key of Object.keys(value)) {
        if (['__proto__', 'prototype', 'constructor'].includes(key))
          bad('Unsafe scene property');
        stack.push({ value: value[key], depth: depth + 1 });
      }
  }
  if (raw.elements.length > 10000 || Object.keys(raw.files).length > 100)
    bad('Scene has too many elements or images');
  const seen = new Set();
  for (const e of raw.elements) {
    if (!object(e) || !id(e.id) || seen.has(e.id) || !elementTypes.has(e.type))
      bad('Invalid or duplicate drawing element');
    seen.add(e.id);
    if (!['x', 'y', 'width', 'height', 'angle'].every((k) => finite(e[k])))
      bad('Invalid drawing geometry');
    if (
      e.version !== undefined &&
      (!Number.isSafeInteger(e.version) || e.version < 1)
    )
      bad('Invalid element version');
    if (
      e.opacity !== undefined &&
      (!finite(e.opacity) || e.opacity < 0 || e.opacity > 100)
    )
      bad('Invalid opacity');
    if (
      e.type === 'text' &&
      (typeof e.text !== 'string' || e.text.length > 100000)
    )
      bad('Invalid drawing text');
    for (const key of [
      'strokeColor',
      'backgroundColor',
      'fillStyle',
      'strokeStyle',
      'textAlign',
      'verticalAlign',
    ])
      if (
        e[key] !== undefined &&
        (typeof e[key] !== 'string' || e[key].length > 100)
      )
        bad('Invalid element style');
    for (const key of [
      'fontSize',
      'fontFamily',
      'lineHeight',
      'strokeWidth',
      'roughness',
      'seed',
      'versionNonce',
      'updated',
    ])
      if (
        e[key] !== undefined &&
        (typeof e[key] !== 'number' || !Number.isFinite(e[key]))
      )
        bad('Invalid numeric element setting');
    if (e.fontSize !== undefined && (e.fontSize <= 0 || e.fontSize > 10000))
      bad('Invalid font size');
    if (
      e.pressures !== undefined &&
      (!Array.isArray(e.pressures) ||
        e.pressures.length > 100000 ||
        !e.pressures.every(
          (p) =>
            typeof p === 'number' && Number.isFinite(p) && p >= 0 && p <= 1,
        ))
    )
      bad('Invalid pen pressure data');
    if (
      e.points !== undefined &&
      (!Array.isArray(e.points) ||
        e.points.length > 100000 ||
        e.points.some(
          (p) => !Array.isArray(p) || p.length !== 2 || !p.every(finite),
        ))
    )
      bad('Invalid drawing points');
    if (
      e.link !== undefined &&
      e.link !== null &&
      (typeof e.link !== 'string' || !/^(https?:\/\/|\/|#)/i.test(e.link))
    )
      bad('Unsupported drawing link');
    if (
      e.type === 'image' &&
      !e.isDeleted &&
      (!id(e.fileId) || !raw.files[e.fileId])
    )
      bad('An image is missing its embedded file');
    if (
      e.groupIds !== undefined &&
      (!Array.isArray(e.groupIds) ||
        e.groupIds.length > 100 ||
        !e.groupIds.every(id))
    )
      bad('Invalid drawing group');
  }
  const files = {};
  for (const [key, file] of Object.entries(raw.files))
    files[key] = image(file, key);
  const appState = {};
  for (const [key, value] of Object.entries(raw.appState))
    if (appKeys.has(key)) appState[key] = value;
  for (const key of [
    'scrollX',
    'scrollY',
    'currentItemFontSize',
    'currentItemStrokeWidth',
    'currentItemRoughness',
    'currentItemOpacity',
    'gridSize',
    'gridStep',
  ])
    if (
      appState[key] !== undefined &&
      appState[key] !== null &&
      !finite(appState[key])
    )
      bad('Invalid editor setting');
  if (
    appState.zoom !== undefined &&
    (!object(appState.zoom) ||
      typeof appState.zoom.value !== 'number' ||
      !Number.isFinite(appState.zoom.value) ||
      appState.zoom.value < 0.1 ||
      appState.zoom.value > 30)
  )
    bad('Invalid zoom');
  if (
    appState.viewBackgroundColor !== undefined &&
    (typeof appState.viewBackgroundColor !== 'string' ||
      appState.viewBackgroundColor.length > 80)
  )
    bad('Invalid canvas background');
  for (const key of [
    'currentItemStrokeColor',
    'currentItemBackgroundColor',
    'currentItemFillStyle',
    'currentItemStrokeStyle',
    'currentItemTextAlign',
  ])
    if (
      appState[key] !== undefined &&
      (typeof appState[key] !== 'string' || appState[key].length > 100)
    )
      bad('Invalid editor style');
  if (
    appState.theme !== undefined &&
    !['light', 'dark'].includes(appState.theme)
  )
    bad('Invalid editor theme');
  for (const key of [
    'gridModeEnabled',
    'exportBackground',
    'exportWithDarkMode',
    'exportEmbedScene',
  ])
    if (appState[key] !== undefined && typeof appState[key] !== 'boolean')
      bad('Invalid editor toggle');
  return { elements: raw.elements, appState, files };
}
module.exports = {
  WhiteboardError,
  MAX_SCENE_BYTES,
  MAX_FILE_BYTES,
  title,
  revision,
  image,
  validateScene,
};
