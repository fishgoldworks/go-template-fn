'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { consumerManifest, functionEntries, bundleFiles } = require('./package-layout');

function inventory(directory, prefix = '') {
  return fs
    .readdirSync(directory, { withFileTypes: true })
    .flatMap((entry) => {
      const relative = prefix + entry.name;
      return entry.isDirectory() ? inventory(path.join(directory, entry.name), relative + '/') : [relative];
    })
    .sort();
}
// Validate the installed payload before executing it. This is a current-checkout
// consistency check, not a signature check or permission to execute untrusted packages.
module.exports = function checkPackageContents(installed, root) {
  const development = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const metadata = consumerManifest(root);
  const pkg = JSON.parse(fs.readFileSync(path.join(installed, 'package.json'), 'utf8'));
  const files = inventory(installed);
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  // Compare all authored metadata, including unexpected consumer-routing fields.
  // npm may add these installation records; an authored value still has to match.
  const npmBookkeeping = new Set(['_id', '_from', '_resolved', '_integrity']);
  for (const key of new Set([...Object.keys(metadata), ...Object.keys(pkg)])) {
    if (!Object.hasOwn(metadata, key) && npmBookkeeping.has(key)) continue;
    assert.deepEqual(pkg[key], metadata[key], 'Packed metadata differs: ' + key);
  }
  for (const key of ['name', 'version', 'license', 'engines', 'devDependencies'])
    assert.deepEqual(development[key], lock.packages[''][key], 'Lockfile differs: ' + key);
  assert.equal(lock.version, metadata.version);
  assert.equal(pkg.license, 'MIT');
  assert.equal(pkg.engine, undefined);
  assert.deepEqual(pkg.engines, { node: '>=8.0.0' });
  assert.deepEqual(Object.keys(pkg.dependencies || {}), []);
  assert.deepEqual(files, ['package.json', ...metadata.files].sort());
  // The manifest has npm-normalised metadata and is checked semantically above.
  // All other shipped files must be the exact bytes from the reviewed checkout;
  // matching documentation alone cannot establish entry/declaration freshness.
  const generated = functionEntries(root);
  for (const file of files) {
    if (file === 'package.json') continue;
    assert.ok(
      fs
        .readFileSync(path.join(installed, file))
        .equals(
          Object.hasOwn(generated, file)
            ? Buffer.from(generated[file])
            : fs.readFileSync(path.join(root, bundleFiles.includes(file) ? 'package' : '', file))
        ),
      'Packaged file differs: ' + file
    );
  }
};
