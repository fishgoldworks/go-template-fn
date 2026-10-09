'use strict';
const { parseArgs } = require('node:util');
const { runNpm, describeTarball } = require('./release-tools');
const { values } = parseArgs({ options: { all: { type: 'boolean' }, tarball: { type: 'string' } } });
// Resolve supplied files before checks. They must never silently turn into a new pack.
const candidate = values.tarball !== undefined ? describeTarball(values.tarball) : require('./pack-package')();
runNpm(['run', 'verify:checks'], { stdio: 'inherit' });
runNpm(['run', values.all ? 'verify:candidate' : 'test:package', '--', '--tarball', candidate.tarball], {
  stdio: 'inherit'
});
if (describeTarball(candidate.tarball).sha256 !== candidate.sha256)
  throw Error('Candidate changed during verification');
console.log('Verified ' + candidate.tarball + '\nSHA-256: ' + candidate.sha256);
