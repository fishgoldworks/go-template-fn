'use strict';
// Consume the candidate already packed by verify/verify:release; never repack it.
const { parseArgs } = require('node:util');
const { runNpm, describeTarball } = require('./release-tools');
const { values } = parseArgs({ options: { tarball: { type: 'string' } } });
try {
  const candidate = describeTarball(values.tarball);
  runNpm(['run', 'test:package', '--', '--tarball', candidate.tarball, '--browser'], { stdio: 'inherit' });
  // The release policy includes every dependency type, regardless of local omit settings.
  runNpm(['audit', '--audit-level=high', '--include=dev', '--include=optional', '--include=peer'], {
    stdio: 'inherit'
  });
  if (describeTarball(candidate.tarball).sha256 !== candidate.sha256)
    throw Error('Candidate changed during release checks');
} catch (error) {
  console.error(error);
  process.exitCode = error.status || 1;
}
