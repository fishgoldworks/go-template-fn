'use strict';
const { name, version } = require('../package.json');

console.error(
  `This private development root cannot be packed or published. Run npm run verify:release, then publish the verified artifacts/${name}-${version}.tgz candidate.`
);
process.exitCode = 1;
