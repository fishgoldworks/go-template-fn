'use strict';
// Clean installation and one ordinary generated-package pack. No publication.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { root, defaultTarball, runNpm, recordDigest, describeTarball, retainTarball } = require('./release-tools');
const packageRoot = path.join(root, 'package');
function hashes() {
  const entries = [];
  function visit(directory, relative = '') {
    for (const name of fs.readdirSync(directory).sort()) {
      const file = path.join(directory, name);
      const entry = relative + name;
      const stat = fs.lstatSync(file);
      if (stat.isDirectory()) visit(file, entry + '/');
      else if (stat.isFile())
        entries.push([entry, crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')]);
      else throw Error('Generated package contains a non-regular entry: ' + entry);
    }
  }
  visit(packageRoot);
  return entries;
}
let temporary;
try {
  runNpm(['ci', '--no-audit', '--no-fund'], { stdio: 'inherit' });
  runNpm(['run', 'build'], { stdio: 'inherit' });
  runNpm(['run', 'verify:checks'], { stdio: 'inherit' });
  temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'template-clean-release-'));
  // Source checks run explicitly: the private root rejects packing, and the
  // generated consumer package has no repository lifecycle hooks.
  runNpm(['pack', packageRoot, '--ignore-scripts=false', '--pack-destination', temporary], { stdio: 'inherit' });
  const packed = fs.readdirSync(temporary).filter((file) => file.endsWith('.tgz'));
  if (packed.length !== 1 || packed[0] !== path.basename(defaultTarball))
    throw Error('Expected exactly one versioned library tarball');
  const candidate = recordDigest(path.join(temporary, packed[0]));
  const before = hashes();
  // This extra build proves deterministic output. Do not repack.
  runNpm(['run', 'build'], { stdio: 'inherit' });
  if (JSON.stringify(before) !== JSON.stringify(hashes()))
    throw Error('Consecutive builds generated different package artifacts');
  runNpm(['run', 'verify:candidate', '--', '--tarball', candidate.tarball], { stdio: 'inherit' });
  if (describeTarball(candidate.tarball).sha256 !== candidate.sha256)
    throw Error('Candidate changed during release checks');
  retainTarball(candidate.tarball, defaultTarball);
  console.log(
    'Clean installation, reproducible build, normal pack and installed release checks passed.\n' +
      defaultTarball +
      '\nSHA-256: ' +
      candidate.sha256
  );
} catch (error) {
  console.error(error);
  process.exitCode = error.status || 1;
} finally {
  if (temporary) {
    try {
      fs.rmSync(temporary, { recursive: true, force: true });
    } catch (error) {
      console.error('Tarball cleanup failed at ' + temporary, error);
      process.exitCode = process.exitCode || 1;
    }
  }
}
