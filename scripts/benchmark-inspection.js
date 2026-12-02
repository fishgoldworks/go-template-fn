'use strict';
// Compare compile-and-inspect with the historical source-query API. No timing threshold.
const { performance } = require('node:perf_hooks');
const { spawnSync } = require('node:child_process');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const loadBenchmarkLibrary = require('./load-benchmark-library');
const manyText = Array.from({ length: 100 }, (_, i) => 'L${x' + i + '}').join('');
const values = Object.fromEntries(Array.from({ length: 50 }, (_, i) => ['x' + i * 2, i]));
const cases = [
  { name: 'names: three placeholders', text: 'Hi ${name}, order ${id}; ${name}', method: 'getPlaceholderNames' },
  { name: 'names: 10000 repetitions', text: 'L${x}'.repeat(10000), method: 'getPlaceholderNames' },
  { name: 'names: 100 unique', text: manyText, method: 'getPlaceholderNames' },
  { name: 'names: 100 unique repeated 10 times', text: manyText.repeat(10), method: 'getPlaceholderNames' },
  { name: 'names: no placeholders', text: 'plain text '.repeat(1000), method: 'getPlaceholderNames' },
  { name: 'missing: 10000 repetitions', text: 'L${x}'.repeat(10000), method: 'getMissingPlaceholderNames', values: {} },
  { name: 'missing: 100 unique, half supplied', text: manyText, method: 'getMissingPlaceholderNames', values },
  {
    name: 'names: custom delimiters and incomplete tail',
    text: 'L[[ x ]][[]]'.repeat(1000) + '[[unfinished',
    method: 'getPlaceholderNames',
    options: { startTag: '[[', endTag: ']]' }
  }
];
function invoke(template, item) {
  // Historical inputs expose standalone helpers. Current inputs attach inspection to the renderer.
  if (typeof template[item.method] !== 'function') {
    const renderer = template(item.text, item.options);
    return item.method === 'getPlaceholderNames' ? renderer.placeholderNames : renderer.findMissingNames(item.values);
  }
  return item.method === 'getPlaceholderNames'
    ? template.getPlaceholderNames(item.text, item.options)
    : template.getMissingPlaceholderNames(item.text, item.values, item.options);
}
if (process.argv[2] === '--worker') {
  const template = loadBenchmarkLibrary(process.argv[3]);
  const retain = new Array(256);
  let checksum = 0;
  const measured = cases.map((item) => {
    function batch(count) {
      let local = 0;
      const start = performance.now();
      for (let i = 0; i < count; i++) {
        const result = invoke(template, item);
        retain[i & 255] = result;
        local += result.length + (result[0] ? result[0].length : 0);
      }
      const elapsed = performance.now() - start;
      checksum = (checksum + local) | 0;
      return elapsed;
    }
    batch(100);
    let iterations = 1;
    while (batch(iterations) < 10 && iterations < 1048576) iterations *= 2;
    const samplesNs = Array.from({ length: 7 }, () => (batch(iterations) * 1e6) / iterations);
    return { name: item.name, iterations, samplesNs, medianNs: samplesNs.slice().sort((a, b) => a - b)[3] };
  });
  console.log(
    JSON.stringify(
      { node: process.version, v8: process.versions.v8, cpu: os.cpus()[0].model, rounds: 7, checksum, cases: measured },
      null,
      2
    )
  );
} else {
  const before = path.resolve(process.argv[2] || path.join(__dirname, '../benchmarks/fixtures/pre-final-review.js'));
  const after = path.resolve(process.argv[3] || path.join(__dirname, '../src/template.js'));
  const beforeTemplate = loadBenchmarkLibrary(before);
  const afterTemplate = loadBenchmarkLibrary(after);
  for (const item of cases) assert.deepEqual(invoke(beforeTemplate, item), invoke(afterTemplate, item), item.name);
  function measure(file) {
    const r = spawnSync(process.execPath, [__filename, '--worker', file], {
      encoding: 'utf8',
      timeout: 60000,
      maxBuffer: 4 * 1024 * 1024
    });
    if (r.error) throw r.error;
    if (r.status !== 0) {
      const reason = r.signal ? 'signal ' + r.signal : 'exit code ' + r.status;
      throw new Error('Benchmark worker failed for ' + file + ' (' + reason + ')\n' + r.stderr);
    }
    return JSON.parse(r.stdout);
  }
  let a, b;
  if (process.env.BENCH_REVERSE === '1') {
    b = measure(after);
    a = measure(before);
  } else {
    a = measure(before);
    b = measure(after);
  }
  console.log(
    JSON.stringify(
      {
        baseline: before,
        current: after,
        equivalenceChecks: cases.length,
        before: a,
        after: b,
        comparison: a.cases.map((item, i) => ({
          name: item.name,
          beforeNs: item.medianNs,
          afterNs: b.cases[i].medianNs,
          speedup: item.medianNs / b.cases[i].medianNs
        }))
      },
      null,
      2
    )
  );
}
