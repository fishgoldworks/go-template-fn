'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { build } = require('./build');
const project = path.resolve(__dirname, '..');

test('complete build generates callable function entries and current consumer documentation', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'template-package-layout-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const file of [
    'index.js',
    'index.d.ts',
    'src',
    'package.json',
    'LICENSE.md',
    'CHANGELOG.md',
    'scripts/README.template.md',
    'scripts/API.template.md'
  ]) {
    const target = path.join(root, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.cpSync(path.join(project, file), target, { recursive: true });
  }
  fs.writeFileSync(path.join(root, 'README.md'), 'stale generated documentation');
  await build({ root });
  const output = path.join(root, 'package');
  assert.ok(fs.existsSync(path.join(output, 'package.json')), 'build must produce a complete consumer package');
  assert.notEqual(fs.readFileSync(path.join(output, 'README.md'), 'utf8'), 'stale generated documentation');
  assert.equal(
    fs.readFileSync(path.join(output, 'README.md'), 'utf8'),
    fs.readFileSync(path.join(root, 'README.md'), 'utf8')
  );
  const api = require(path.join(output, 'index.js'));
  assert.equal(api.template, api, 'named compiler must match the callable CommonJS root');
  const rootModule = await import(pathToFileURL(path.join(output, 'index.mjs')).href);
  assert.equal(rootModule.default, api);
  assert.equal(rootModule.template, api);
  for (const name of Object.keys(api)) {
    const fn = require(path.join(output, name));
    assert.equal(fn, api[name], name + ' CommonJS identity');
    const module = await import(pathToFileURL(path.join(output, name + '.mjs')).href);
    assert.equal(module.default, fn, name + ' default identity');
    assert.equal(module[name], fn, name + ' named identity');
    assert.equal(fn[name], fn, name + ' compiled CommonJS named import identity');
  }
  assert.equal(api.render('Hi ${name}', { name: 'Guest' }), 'Hi Guest');
  assert.throws(
    () => api.render('${unit}', {}, { requiredNames: 'all' }),
    (error) => error.code === 'ERR_TEMPLATE_MISSING_VALUE' && error.placeholderName === 'unit'
  );
  assert.deepEqual(api('${a}/${b}/${a}').placeholderNames, ['a', 'b']);
  assert.deepEqual(api('${a}/${b}').findMissingNames({ a: 1 }), ['b']);
  const manifest = JSON.parse(fs.readFileSync(path.join(output, 'package.json'), 'utf8'));
  assert.equal(manifest.private, undefined);
  assert.equal(manifest.scripts, undefined);
  assert.equal(manifest.devDependencies, undefined);
  assert.deepEqual(manifest.engines, { node: '>=8.0.0' });
  assert.equal(Object.hasOwn(api, 'throwMissing'), false);
  assert.equal(Object.hasOwn(rootModule, 'throwMissing'), false);
  assert.equal(Object.hasOwn(manifest.exports, './throwMissing'), false);
  assert.ok(fs.readdirSync(output).every((name) => !name.startsWith('throwMissing.')));
  for (const file of ['dist/go-template-fn.js.map', 'dist/go-template-fn.min.js.map']) {
    assert.ok(manifest.files.includes(file));
    assert.equal(manifest.exports['./' + file], './' + file);
    assert.ok(fs.existsSync(path.join(output, file)));
  }
});
