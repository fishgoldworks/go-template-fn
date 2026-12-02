'use strict';
const path = require('node:path');
const assert = require('node:assert/strict');
const benchmarkCases = require('../benchmarks/cases');
const { spawnSync } = require('node:child_process');
const loadBenchmarkLibrary = require('./load-benchmark-library');
const baseline = path.resolve(process.argv[2] || path.join(__dirname, '../benchmarks/fixtures/pre-optimization.js'));
const optimized = path.resolve(process.argv[3] || path.join(__dirname, '../src/template.js'));
function measure(file) {
  const result = spawnSync(process.execPath, [path.join(__dirname, 'benchmark-worker.js'), file], {
    encoding: 'utf8',
    timeout: 180000,
    maxBuffer: 8 * 1024 * 1024,
    env: process.env
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const reason = result.signal ? 'signal ' + result.signal : 'exit code ' + result.status;
    throw new Error('Benchmark worker failed for ' + file + ' (' + reason + ')\n' + result.stderr);
  }
  return JSON.parse(result.stdout);
}
// Check outputs outside timing before comparing speed; inputs are intentionally stable.
let outputEquivalenceChecks = 0;
const beforeTemplate = loadBenchmarkLibrary(baseline);
const afterTemplate = loadBenchmarkLibrary(optimized);
const beforeCases = benchmarkCases(beforeTemplate);
const afterCases = benchmarkCases(afterTemplate);
for (const [index, item] of beforeCases.entries()) {
  for (const input of item.values) {
    assert.deepEqual(
      afterTemplate(item.text, afterCases[index].options)(input),
      beforeTemplate(item.text, item.options)(input),
      item.name
    );
    outputEquivalenceChecks++;
  }
}
// Separate processes prevent the before/after implementation from making the same
// hot call sites polymorphic. BENCH_REVERSE=1 checks order/thermal bias.
let before, after;
if (process.env.BENCH_REVERSE === '1') {
  after = measure(optimized);
  before = measure(baseline);
} else {
  before = measure(baseline);
  after = measure(optimized);
}
process.stdout.write(
  JSON.stringify(
    {
      baseline,
      optimized,
      outputEquivalenceChecks,
      before,
      after,
      comparison: before.cases.map((item, i) => ({
        name: item.name,
        beforeNs: item.medianNs,
        afterNs: after.cases[i].medianNs,
        speedup: item.medianNs / after.cases[i].medianNs
      }))
    },
    null,
    2
  ) + '\n'
);
