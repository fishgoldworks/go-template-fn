'use strict';
const { root, run } = require('./release-tools');
require('./artifact-contract')(root, require('node:path').join(root, 'package/dist'));
run(
  process.execPath,
  ['--test', 'test/distribution.test.js', 'test/interop.test.js', 'test/optional-capabilities.test.js'],
  { stdio: 'inherit' }
);
