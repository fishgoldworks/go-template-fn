'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { root, defaultTarball, runNpm, retainTarball, cleanupTemporary } = require('./release-tools');

function packPackage(destination = path.dirname(defaultTarball)) {
  runNpm(['run', 'build'], { stdio: 'inherit' });
  fs.mkdirSync(destination, { recursive: true });
  const temporary = fs.mkdtempSync(path.join(destination, '.pack-'));
  let failure;
  try {
    const [packed] = JSON.parse(
      runNpm(['pack', path.join(root, 'package'), '--ignore-scripts', '--json', '--pack-destination', temporary])
    );
    if (path.basename(packed.filename) !== packed.filename) throw Error('Unexpected tarball filename');
    const tarball = path.join(destination, packed.filename);
    return retainTarball(path.join(temporary, packed.filename), tarball);
  } catch (error) {
    failure = error;
    throw error;
  } finally {
    cleanupTemporary(temporary, failure);
  }
}
module.exports = packPackage;
if (require.main === module) {
  const { values } = parseArgs({ options: { destination: { type: 'string' } } });
  try {
    console.log(
      JSON.stringify(packPackage(values.destination !== undefined ? path.resolve(values.destination) : undefined))
    );
  } catch (error) {
    console.error(error);
    process.exitCode = error.status || 1;
  }
}
