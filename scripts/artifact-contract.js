'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const normalise = (text) => text.replace(/\r\n/g, '\n');
const withoutStrict = (text) => normalise(text).replace(/^[ \t]*(?:"use strict"|'use strict');?[ \t]*$/gm, '');

module.exports = function checkArtifacts(root, dist = path.join(root, 'dist')) {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const source = fs.readFileSync(path.join(root, 'src/template.js'), 'utf8').trim();
  const readable = fs.readFileSync(path.join(dist, 'go-template-fn.js'), 'utf8');
  const minified = fs.readFileSync(path.join(dist, 'go-template-fn.min.js'), 'utf8');
  const map = JSON.parse(fs.readFileSync(path.join(dist, 'go-template-fn.min.js.map'), 'utf8'));
  assert.ok(withoutStrict(readable).includes(withoutStrict(source)), 'Bundle is stale relative to source');
  assert.ok(
    Buffer.byteLength(minified) < Buffer.byteLength(readable) * 0.75,
    'Minified bundle is not meaningfully compressed'
  );
  assert.equal(map.version, 3);
  assert.equal(map.file, 'go-template-fn.min.js');
  assert.deepEqual(map.sources, ['go-template-fn.js']);
  assert.ok(map.mappings, 'Empty source map');
  assert.deepEqual(
    map.sourcesContent.map(normalise),
    [normalise(readable)],
    'Source map content does not match packaged source'
  );
  assert.ok(minified.includes('sourceMappingURL=go-template-fn.min.js.map'));
  const licence = normalise(fs.readFileSync(path.join(root, 'LICENSE.md'), 'utf8')).trim();
  for (const code of [readable, minified]) {
    assert.ok(normalise(code).includes(licence), 'Standalone bundle omits complete licence text');
    assert.ok(code.includes(pkg.name + ' v' + pkg.version), 'Stale bundle version banner');
  }
  assert.equal(pkg.license, 'MIT');
  assert.ok(source.includes('SPDX-License-Identifier: MIT'));
};
