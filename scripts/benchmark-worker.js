'use strict';
const { performance } = require('node:perf_hooks');
const os = require('node:os');
const assert = require('node:assert/strict');
const loadBenchmarkLibrary = require('./load-benchmark-library');
const template = loadBenchmarkLibrary(process.argv[2]);
const cases = require('../benchmarks/cases')(template);
const rounds = Number(process.env.BENCH_ROUNDS || 7);
const targetMs = Number(process.env.BENCH_MS || 20);
if (!Number.isInteger(rounds) || rounds < 3 || !Number.isFinite(targetMs) || targetMs <= 0) {
  throw new Error('BENCH_ROUNDS must be an integer >= 3; BENCH_MS must be positive');
}
// Observable retention avoids dropping arrays/renderers. Character access forces string
// content to be consumed, rather than just timing the construction of deferred ropes.
const retained = new Array(256);
let checksum = 0;
function runCase(item) {
  const render = template(item.text, item.options);
  const inputs = item.values;
  const functions = new Array(256);
  function batch(count) {
    let sum = 0;
    const start = performance.now();
    if (item.mode === 'compile') {
      for (let i = 0; i < count; i++) functions[i & 255] = template(item.text, item.options);
    } else {
      for (let i = 0; i < count; i++) {
        const result = item.mode === 'both' ? template(item.text, item.options)(inputs[i & 3]) : render(inputs[i & 3]);
        if (typeof result === 'string') {
          sum = (sum + result.length + (result.charCodeAt(i % (result.length || 1)) || 0)) | 0;
        } else {
          retained[i & 255] = result;
          sum = (sum + result.length + (typeof result[0] === 'string' ? result[0].length : 0)) | 0;
        }
      }
    }
    const elapsed = performance.now() - start;
    if (item.mode === 'compile') {
      for (const fn of functions) {
        if (fn) assert.deepEqual(fn(inputs[0]), render(inputs[0]));
      }
      retained[0] = functions[0];
    }
    checksum = (checksum + sum) | 0;
    return elapsed;
  }
  batch(3000);
  let iterations = 1000;
  let elapsed;
  do {
    elapsed = batch(iterations);
    if (elapsed < targetMs / 2) iterations *= 2;
  } while (elapsed < targetMs / 2 && iterations < 4194304);
  const samples = [];
  for (let round = 0; round < rounds; round++) samples.push((batch(iterations) * 1e6) / iterations);
  const sorted = samples.slice().sort((a, b) => a - b);
  return {
    name: item.name,
    mode: item.mode || 'render',
    iterations,
    samplesNs: samples,
    medianNs: sorted[Math.floor(sorted.length / 2)]
  };
}
process.stdout.write(
  JSON.stringify(
    {
      environment: {
        node: process.version,
        v8: process.versions.v8,
        platform: process.platform,
        arch: process.arch,
        cpu: os.cpus()[0].model
      },
      rounds,
      targetMs,
      cases: cases.map(runCase),
      checksum
    },
    null,
    2
  ) + '\n'
);
