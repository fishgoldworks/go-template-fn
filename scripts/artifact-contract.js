'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const normalise = (text) => text.replace(/\r\n/g, '\n');
const withoutStrict = (text) => normalise(text).replace(/^[ \t]*(?:"use strict"|'use strict');?[ \t]*$/gm, '');
const sourceMapLines = (text) => text.split(/\r\n|[\n\r\u2028\u2029]/);
const base64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function decodeSegment(segment, location) {
  const fields = [];
  let encoded = 0;
  let scale = 1;
  for (const character of segment) {
    const digit = base64.indexOf(character);
    assert.notEqual(digit, -1, 'Invalid source map VLQ character: ' + location);
    const payload = digit & 31;
    if (payload !== 0) encoded += payload * scale;
    assert.ok(encoded <= 0xffffffff, 'Source map VLQ exceeds 32 bits: ' + location);
    if (digit & 32) {
      scale *= 32;
      continue;
    }
    const magnitude = Math.floor(encoded / 2);
    // ECMA-426 uses the negative zero encoding for the smallest signed 32-bit value.
    fields.push(encoded === 1 ? -(2 ** 31) : encoded % 2 ? -magnitude : magnitude);
    encoded = 0;
    scale = 1;
  }
  assert.equal(scale, 1, 'Unterminated source map VLQ: ' + location);
  assert.ok([1, 4, 5].includes(fields.length), 'Invalid source map segment length: ' + location);
  return fields;
}

function checkMappingPositions(map, code, filename) {
  const generatedLines = sourceMapLines(code);
  const sourceLines = map.sourcesContent.map((content) => (content === null ? null : sourceMapLines(content)));
  const names = map.names ?? [];
  assert.ok(
    Array.isArray(names) && names.every((name) => typeof name === 'string'),
    'Invalid source map names: ' + filename
  );
  const mappedSources = new Set();
  let sourceIndex = 0;
  let originalLine = 0;
  let originalColumn = 0;
  let nameIndex = 0;

  // Generated columns reset on each line. Source, original position and name deltas carry across lines.
  for (const [generatedLine, row] of map.mappings.split(';').entries()) {
    if (!row) continue;
    const generated = generatedLines[generatedLine];
    const lineLocation = filename + ', generated line ' + (generatedLine + 1);
    assert.notEqual(generated, undefined, 'Generated source map line out of bounds: ' + lineLocation);
    let generatedColumn = 0;
    for (const [index, segment] of row.split(',').entries()) {
      const location = lineLocation + ', segment ' + (index + 1);
      const fields = decodeSegment(segment, location);
      generatedColumn += fields[0];
      assert.ok(
        generatedColumn >= 0 && generatedColumn <= generated.length,
        'Generated source map column out of bounds: ' + location
      );
      if (fields.length === 1) continue;

      sourceIndex += fields[1];
      originalLine += fields[2];
      originalColumn += fields[3];
      assert.ok(
        sourceIndex >= 0 && sourceIndex < sourceLines.length,
        'Source map source index out of bounds: ' + location
      );
      const original = sourceLines[sourceIndex];
      assert.notEqual(original, null, 'Source map lacks embedded ' + map.sources[sourceIndex] + ': ' + location);
      assert.ok(
        originalLine >= 0 && originalLine < original.length,
        'Original source map line out of bounds: ' + location
      );
      assert.ok(
        originalColumn >= 0 && originalColumn <= original[originalLine].length,
        'Original source map column out of bounds: ' + location
      );
      mappedSources.add(sourceIndex);
      if (fields.length === 5) {
        nameIndex += fields[4];
        assert.ok(nameIndex >= 0 && nameIndex < names.length, 'Source map name index out of bounds: ' + location);
      }
    }
  }
  return mappedSources;
}

function checkSourceMap(root, dist, name, code, namespace) {
  const filename = name + '.map';
  assert.equal(code.trimEnd().split('\n').at(-1), '//# sourceMappingURL=' + filename, 'Bundle map reference: ' + name);
  const map = JSON.parse(fs.readFileSync(path.join(dist, filename), 'utf8'));
  assert.equal(map.version, 3);
  assert.equal(map.file, name);
  assert.ok(typeof map.mappings === 'string' && map.mappings, 'Missing or invalid source map mappings: ' + filename);
  assert.ok(
    Array.isArray(map.sources) && map.sources.every((source) => typeof source === 'string'),
    'Invalid source map sources: ' + filename
  );
  assert.ok(
    Array.isArray(map.sourcesContent) &&
      map.sourcesContent.length === map.sources.length &&
      map.sourcesContent.every((content) => content === null || typeof content === 'string'),
    'Invalid source map embedded content: ' + filename
  );
  const mappedSources = checkMappingPositions(map, code, filename);
  const prefix = 'webpack://' + namespace + '/';
  for (const original of ['index.js', 'src/template.js']) {
    const index = map.sources.findIndex(
      (source) => source === prefix + original || source === prefix + './' + original
    );
    assert.notEqual(index, -1, 'Source map omits ' + original + ': ' + filename);
    const content = map.sourcesContent[index];
    assert.equal(typeof content, 'string', 'Source map lacks embedded ' + original + ': ' + filename);
    assert.equal(
      normalise(content),
      normalise(fs.readFileSync(path.join(root, original), 'utf8')),
      'Source map content does not match ' + original + ': ' + filename
    );
    assert.ok(mappedSources.has(index), 'Source map has no mapping for ' + original + ': ' + filename);
  }
}

module.exports = function checkArtifacts(root, dist = path.join(root, 'dist')) {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const source = fs.readFileSync(path.join(root, 'src/template.js'), 'utf8').trim();
  const readable = fs.readFileSync(path.join(dist, 'go-template-fn.js'), 'utf8');
  const minified = fs.readFileSync(path.join(dist, 'go-template-fn.min.js'), 'utf8');
  assert.ok(withoutStrict(readable).includes(withoutStrict(source)), 'Bundle is stale relative to source');
  assert.ok(
    Buffer.byteLength(minified) < Buffer.byteLength(readable) * 0.75,
    'Minified bundle is not meaningfully compressed'
  );
  checkSourceMap(root, dist, 'go-template-fn.js', readable, pkg.name);
  checkSourceMap(root, dist, 'go-template-fn.min.js', minified, pkg.name);
  const licence = normalise(fs.readFileSync(path.join(root, 'LICENSE.md'), 'utf8')).trim();
  for (const code of [readable, minified]) {
    assert.ok(normalise(code).includes(licence), 'Standalone bundle omits complete licence text');
    assert.ok(code.includes(pkg.name + ' v' + pkg.version), 'Stale bundle version banner');
  }
  assert.equal(pkg.license, 'MIT');
  assert.ok(source.includes('SPDX-License-Identifier: MIT'));
};
