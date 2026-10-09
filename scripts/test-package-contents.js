'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const checkPackageContents = require('./package-contract');
const { root, metadata } = require('./release-tools');

// Exercise the real content contract with isolated filesystem payloads. These
// packing-safe tests do not invoke npm, install dependencies or create tarballs.
function payload(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'template-package-content-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  for (const file of ['package.json', ...metadata.files]) {
    const destination = path.join(directory, file);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(path.join(root, file), destination);
  }
  return directory;
}

test('package content contract accepts a matching payload', (t) => {
  checkPackageContents(payload(t), root);
});

test('package content contract allows npm-added bookkeeping fields', (t) => {
  const directory = payload(t);
  const manifest = path.join(directory, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  pkg._id = pkg.name + '@' + pkg.version;
  pkg._from = 'file:diagnostic.tgz';
  pkg._resolved = 'file:diagnostic.tgz';
  pkg._integrity = 'sha512-npm-bookkeeping';
  fs.writeFileSync(manifest, JSON.stringify(pkg));
  checkPackageContents(directory, root);
});

for (const file of metadata.files) {
  test('package content contract rejects a changed ' + file, (t) => {
    const directory = payload(t);
    fs.appendFileSync(path.join(directory, file), '\nChanged candidate payload.\n');
    assert.throws(
      () => checkPackageContents(directory, root),
      (error) => error.code === 'ERR_ASSERTION' && error.message === 'Packaged file differs: ' + file
    );
  });
}

test('package content contract rejects an unexpected file', (t) => {
  const directory = payload(t);
  fs.writeFileSync(path.join(directory, 'unintended.txt'), 'not public package content');
  assert.throws(() => checkPackageContents(directory, root), /unintended\.txt/);
});

test('package content contract rejects an omitted declaration', (t) => {
  const directory = payload(t);
  fs.unlinkSync(path.join(directory, 'index.d.ts'));
  assert.throws(() => checkPackageContents(directory, root), /index\.d\.ts/);
});

for (const key of ['name', 'version', 'main', 'types', 'engines']) {
  test('package content contract rejects changed ' + key + ' metadata', (t) => {
    const directory = payload(t);
    const manifest = path.join(directory, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(manifest, 'utf8'));
    pkg[key] = 'incorrect candidate metadata';
    fs.writeFileSync(manifest, JSON.stringify(pkg));
    assert.throws(() => checkPackageContents(directory, root), new RegExp('Packed metadata differs: ' + key));
  });
}

for (const [key, value] of Object.entries({
  browser: { './index.js': false },
  exports: { '.': './dist/go-template-fn.js' },
  imports: { '#entry': './missing.js' },
  module: './missing.mjs',
  typesVersions: { '*': { '*': ['./missing.d.ts'] } },
  type: 'module',
  bin: './missing-cli.js',
  optionalDependencies: { 'unexpected-runtime': '1.0.0' },
  peerDependencies: { 'unexpected-peer': '1.0.0' },
  os: ['win32'],
  cpu: ['x64'],
  sideEffects: true
})) {
  test('package content contract rejects different ' + key + ' metadata', (t) => {
    const directory = payload(t);
    const manifest = path.join(directory, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(manifest, 'utf8'));
    pkg[key] = value;
    fs.writeFileSync(manifest, JSON.stringify(pkg));
    assert.throws(() => checkPackageContents(directory, root), new RegExp('Packed metadata differs: ' + key));
  });
}

for (const key of ['files', 'sideEffects']) {
  test('package content contract rejects omitted ' + key + ' metadata', (t) => {
    const directory = payload(t);
    const manifest = path.join(directory, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(manifest, 'utf8'));
    delete pkg[key];
    fs.writeFileSync(manifest, JSON.stringify(pkg));
    assert.throws(() => checkPackageContents(directory, root), new RegExp('Packed metadata differs: ' + key));
  });
}

for (const hook of ['preinstall', 'install', 'postinstall']) {
  test('package content contract rejects an added ' + hook + ' hook', (t) => {
    const directory = payload(t);
    const manifest = path.join(directory, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(manifest, 'utf8'));
    pkg.scripts[hook] = 'node -e "process.exit(17)"';
    fs.writeFileSync(manifest, JSON.stringify(pkg));
    assert.throws(() => checkPackageContents(directory, root), /Packed metadata differs: scripts/);
  });
}

for (const change of ['changed', 'removed', 'all removed']) {
  test('package content contract rejects ' + change + ' lifecycle scripts', (t) => {
    const directory = payload(t);
    const manifest = path.join(directory, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(manifest, 'utf8'));
    if (change === 'changed') pkg.scripts.prepack = 'node -e "process.exit(17)"';
    else if (change === 'removed') delete pkg.scripts.prepack;
    else delete pkg.scripts;
    fs.writeFileSync(manifest, JSON.stringify(pkg));
    assert.throws(() => checkPackageContents(directory, root), /Packed metadata differs: scripts/);
  });
}

test('release notes agree with the advertised native ESM support floors', () => {
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  const notes = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
  const advertised =
    /Native default and named imports work on Node\.js ([\d.]+) or later, or Node\.js ([\d.]+)\+ within 12\.x/.exec(
      readme
    );
  assert.ok(advertised, 'The README must identify both native ESM support floors.');
  const recorded =
    /Native default and named ESM imports\s+require Node\.js ([\d.]+) or newer(?:, or Node\.js ([\d.]+)\+ within 12\.x)?/.exec(
      notes
    );
  assert.ok(recorded, 'The release notes must identify native ESM support.');
  assert.deepEqual(recorded.slice(1), advertised.slice(1), 'Release notes contradict the advertised support floors.');
});
