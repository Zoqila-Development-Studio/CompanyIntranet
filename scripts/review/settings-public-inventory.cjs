// Audit actual generic settings consumers; no database or configuration values are read.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const ts = require('typescript');

function parse(file) {
  return ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true,
    file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
}
function walk(node, fn) { fn(node); ts.forEachChild(node, child => walk(child, fn)); }
function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? files(file) : /\.tsx?$/.test(file) ? [file] : [];
  });
}
function enclosingFunction(node) {
  while (node && !ts.isFunctionLike(node)) node = node.parent;
  return node;
}
function audit(root = process.cwd(), policyRoot = process.cwd()) {
  const policy = parse(path.join(policyRoot, 'backend/src/routes/settings.js'));
  let publicKeys;
  walk(policy, node => {
    if (ts.isVariableDeclaration(node) && node.name.getText(policy) === 'publicSettingKeys') {
      const values = node.initializer?.arguments?.[0];
      assert(values && ts.isArrayLiteralExpression(values), 'Explicit public settings policy required');
      publicKeys = values.elements.map(value => { assert(ts.isStringLiteral(value)); return value.text; });
    }
  });
  assert(publicKeys?.length, 'Public policy was not found');
  const allowed = new Set(publicKeys);
  const sources = files(path.join(root, 'src')).map(file => ({ file, source: parse(file) }));
  const constants = new Map();
  for (const { source } of sources) walk(source, node => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && ts.isStringLiteral(node.initializer)) {
      const previous = constants.get(node.name.text);
      constants.set(node.name.text, previous && previous !== node.initializer.text ? null : node.initializer.text);
    }
  });
  const consumers = [];
  for (const { file, source } of sources) walk(source, node => {
    if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression) || node.expression.expression.getText(source) !== 'settingsAPI') return;
    const method = node.expression.name.text;
    if (!['getAll', 'get'].includes(method)) return;
    const keys = new Set();
    if (method === 'get') {
      assert(node.arguments.length === 1 && ts.isStringLiteral(node.arguments[0]), 'Review dynamic generic setting reads explicitly');
      keys.add(node.arguments[0].text);
    } else {
      let alias, scope;
      const parent = node.parent;
      if (ts.isPropertyAccessExpression(parent) && parent.name.text === 'then') {
        const callback = parent.parent.arguments?.[0];
        assert(callback && ts.isArrowFunction(callback));
        alias = callback.parameters[0].name.getText(source); scope = callback;
      } else {
        let declaration = node.parent;
        while (declaration && !ts.isVariableDeclaration(declaration) && !ts.isFunctionLike(declaration)) declaration = declaration.parent;
        assert(declaration && ts.isVariableDeclaration(declaration), `Unrecognised getAll result at ${file}`);
        if (ts.isIdentifier(declaration.name)) alias = declaration.name.text;
        else {
          assert(ts.isArrayBindingPattern(declaration.name), 'Review other destructuring explicitly');
          let call = node;
          while (call.parent && !ts.isArrayLiteralExpression(call.parent)) call = call.parent;
          const index = call.parent?.elements.indexOf(call);
          assert(index >= 0, 'Promise.all settings position was not found');
          alias = declaration.name.elements[index].name.getText(source);
        }
        scope = enclosingFunction(declaration);
      }
      assert(scope, 'Settings result must have a scoped consumer');
      walk(scope, value => {
        if (!ts.isPropertyAccessExpression(value) || value.expression.getText(source) !== alias || value.name.text !== 'data') return;
        // Include captured results inside state callbacks, but exclude shadowed aliases.
        let owner = enclosingFunction(value);
        while (owner && owner !== scope) {
          if (owner.parameters.some(parameter => parameter.name.getText(source) === alias)) return;
          let shadowed = false;
          walk(owner, declaration => {
            if (ts.isVariableDeclaration(declaration) && declaration.name.getText(source) === alias && enclosingFunction(declaration) === owner) shadowed = true;
          });
          if (shadowed) return;
          owner = enclosingFunction(owner.parent);
        }
        if (owner !== scope) return;
        const access = value.parent;
        if (ts.isPropertyAccessExpression(access) && access.expression === value) keys.add(access.name.text);
        else if (ts.isElementAccessExpression(access) && access.expression === value) {
          const argument = access.argumentExpression;
          const key = ts.isStringLiteral(argument) ? argument.text : constants.get(argument.getText(source));
          assert(key, 'Review unresolved dynamic settings key explicitly'); keys.add(key);
        }
      });
      assert(keys.size, `No generic settings keys inventoried at ${file}`);
    }
    for (const key of keys) assert(allowed.has(key), `Generic settings consumer requires omitted key: ${key}`);
    consumers.push({ file: path.relative(root, file).replaceAll('\\', '/'), line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1, method, keys: [...keys].sort() });
  });
  const seed = parse(path.join(root, 'backend/src/database/seed.js'));
  const seededKeys = [];
  walk(seed, node => {
    if (ts.isPropertyAssignment(node) && node.name.getText(seed) === 'key' && ts.isStringLiteral(node.initializer)) {
      const key = node.initializer.text;
      assert(allowed.has(key), `Seeded public setting omitted: ${key}`); seededKeys.push(key);
    }
  });
  assert(consumers.length >= 8 && seededKeys.length >= 13, 'Expected consumer and seed inventory was not found');
  const admin = fs.readFileSync(path.join(root, 'src/pages/AdminPanel.tsx'), 'utf8');
  assert(admin.includes('settingsAPI.getEmailSettings()') && admin.includes('settingsAPI.getEmailTemplates()'), 'Mail administration must retain dedicated routes');
  return { publicKeys, seededKeys: [...new Set(seededKeys)].sort(), consumers, mailUsesDedicatedAdminRoutes: true };
}
module.exports = { audit };
if (require.main === module) console.log(JSON.stringify(audit(process.argv[2] || process.cwd()), null, 2));
