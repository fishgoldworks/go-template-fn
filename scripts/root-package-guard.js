'use strict';
console.error(
  'This private development root cannot be packed or published. Run npm run verify:release, then publish the verified artifacts/go-template-fn-2.0.0.tgz candidate.'
);
process.exitCode = 1;
