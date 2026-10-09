'use strict';
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const independentTestEnv = require('./independent-test-env');
// This is a new test coordinator, not a child owned by the parent test runner.
const env = independentTestEnv();
// Keep Node flags before paths so coverage and filters reach the shared runtime suite.
const result = spawnSync(process.execPath, ['--test', ...process.argv.slice(2), 'test/*.test.js'], {
  cwd: path.resolve(__dirname, '..'),
  stdio: 'inherit',
  env
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
