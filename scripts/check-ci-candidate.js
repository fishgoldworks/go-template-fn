'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const [directory, ...extra] = process.argv.slice(2);
assert.ok(directory && !extra.length, 'Usage: node scripts/check-ci-candidate.js DIRECTORY');

const entries = fs.readdirSync(directory);
const archives = entries.filter((name) => name.endsWith('.tgz'));
assert.equal(archives.length, 1, 'Expected exactly one release-candidate archive');
const [name] = archives;
assert.doesNotMatch(name, /[\r\n]/, 'Invalid candidate archive name');
const recordName = name + '.sha256';
assert.deepEqual(
  entries.filter((entry) => entry.endsWith('.tgz.sha256')),
  [recordName],
  'Expected exactly one matching candidate SHA-256 record'
);

const archive = path.join(directory, name);
const record = path.join(directory, recordName);
assert.ok(
  fs.lstatSync(archive).isFile() && fs.lstatSync(record).isFile(),
  'Candidate and record must be regular files'
);
const digest = createHash('sha256').update(fs.readFileSync(archive)).digest('hex');
assert.equal(
  fs.readFileSync(record, 'utf8'),
  digest + '  ' + name + '\n',
  'Malformed or mismatched candidate SHA-256 record'
);
console.log(archive);
