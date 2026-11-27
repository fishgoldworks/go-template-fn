'use strict';
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const independentTestEnv = require('./independent-test-env');
const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const coverage = args.includes('--experimental-test-coverage');
// This is a new test coordinator, not a child owned by the parent test runner.
const env = independentTestEnv();
// Keep Node flags before paths so coverage and filters reach the shared runtime suite.
const result = spawnSync(process.execPath, ['--test', ...args, 'test/*.test.js'], {
  cwd: root,
  stdio: coverage ? ['inherit', 'pipe', 'inherit'] : 'inherit',
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
  env
});
if (result.error) throw result.error;
if (coverage) {
  process.stdout.write(result.stdout);
  if (result.status === 0) require('./coverage-inventory')(root, result.stdout);
}
process.exitCode = result.status ?? 1;
