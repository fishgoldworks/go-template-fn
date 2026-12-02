'use strict';

const preservePlaceholder = (_name, placeholder) => placeholder;

// Diagnostic observations only: GC timing and heap deltas are not portable CI thresholds.
// Run with: node --expose-gc scripts/diagnose-retained-state.js [library-file]
// Add --snapshot to inspect a V8 parent-string edge. The temporary snapshot is removed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const v8 = require('node:v8');
const template = require(path.resolve(process.argv[2] || path.join(__dirname, '../src/template.js')));
if (typeof global.gc !== 'function') throw new Error('Run this diagnostic with --expose-gc');
const nextTurn = () => new Promise((resolve) => setImmediate(resolve));
async function collect() {
  await nextTurn();
  for (let i = 0; i < 3; i++) {
    global.gc();
    await nextTurn();
  }
  return process.memoryUsage().heapUsed;
}

function setup(text, config) {
  const options = Object.assign({ unused: { marker: 'ignored option' } }, config);
  const payload = {
    toString() {
      return 'value';
    }
  };
  const values = { a: payload, b: 'B', c: 'C', d: 'D' };
  const render = template(text, options);
  const output = render(values);
  return {
    render,
    output,
    refs: {
      options: new WeakRef(options),
      ignored: new WeakRef(options.unused),
      values: new WeakRef(values),
      payload: new WeakRef(payload)
    }
  };
}
const observe = (refs) =>
  Object.fromEntries(Object.entries(refs).map(([key, ref]) => [key, ref.deref() !== undefined]));
async function lifetimes() {
  const scenarios = [
    ['constant', 'plain'],
    ['single', 'p${a}q'],
    ['double', '${a}/${b}'],
    ['triple', '${a}/${b}/${c}'],
    ['repeated', '${a}/${a}'],
    ['general', '${a}/${b}/${c}/${d}'],
    ['preserve', '${a}/${absent}', { resolveMissing: preservePlaceholder }],
    ['throw', '${a}/${b}', { requiredNames: 'all' }],
    ['raw', '${a}/${a}', { outputMode: 'fragments' }],
    ['raw preserve', '${a}/${absent}', { outputMode: 'fragments', resolveMissing: preservePlaceholder }],
    ['raw throw', '${a}', { outputMode: 'fragments', requiredNames: 'all' }]
  ];
  const results = [];
  for (const [name, text, config] of scenarios) {
    const state = setup(text, config);
    await collect();
    const holdingOutput = observe(state.refs);
    if (config && config.outputMode === 'fragments') assert.equal(state.output[0], state.refs.payload.deref());
    state.output = null;
    await collect();
    const afterOutputRelease = observe(state.refs);
    const values = { a: 'after', b: 'B', c: 'C', d: 'D' };
    assert.deepEqual(state.render(values), template(text, config)(values));
    results.push({ name, holdingOutput, afterOutputRelease, rendererStillUsable: true });
  }
  return results;
}
async function footprints() {
  const unique = Array.from({ length: 10 }, (_, i) => '${k' + i + '}').join('/');
  const repeated = '${a}/'.repeat(100);
  const scenarios = [
    ['greeting', 'Hi ${a}!'],
    ['ten distinct', unique],
    ['100 repetitions', repeated],
    ['raw repetitions', repeated, { outputMode: 'fragments' }],
    ['preserve', unique, { resolveMissing: preservePlaceholder }],
    ['throw', unique, { requiredNames: 'all' }]
  ];
  const values = { a: 'A' };
  for (let i = 0; i < 10; i++) values['k' + i] = 'V';
  const rows = [],
    count = 2000;
  for (const [name, text, options] of scenarios) {
    for (let i = 0; i < 200; i++) template('warm ' + i + text, options)(values);
    const before = await collect();
    let keep = Array.from({ length: count }, (_, i) => template('message ' + i + ' ' + text, options));
    const live = await collect();
    const outputLengths = keep.reduce((n, render) => n + render(values).length, 0);
    assert.ok(outputLengths > count);
    // eslint-disable-next-line no-useless-assignment -- Release the measured references before collection.
    keep = null;
    const released = await collect();
    rows.push({
      name,
      count,
      before,
      live,
      released,
      heldDelta: live - before,
      releasedDelta: live - released,
      outputLengths
    });
  }
  return rows;
}
function snapshotEdges() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'gtf-a09-snapshot-'));
  try {
    const file = path.join(directory, 'heap.heapsnapshot');
    v8.writeHeapSnapshot(file);
    const heap = JSON.parse(fs.readFileSync(file, 'utf8'));
    const fields = heap.snapshot.meta.node_fields,
      types = heap.snapshot.meta.node_types[0];
    const ef = heap.snapshot.meta.edge_fields,
      N = fields.length,
      E = ef.length;
    const typeAt = fields.indexOf('type'),
      nameAt = fields.indexOf('name');
    const countAt = fields.indexOf('edge_count'),
      sizeAt = fields.indexOf('self_size');
    let edgeAt = 0;
    const evidence = [];
    for (let i = 0; i < heap.nodes.length; i += N) {
      const count = heap.nodes[i + countAt];
      if (types[heap.nodes[i + typeAt]] === 'sliced string') {
        for (let e = edgeAt; e < edgeAt + count * E; e += E) {
          const to = heap.edges[e + ef.indexOf('to_node')];
          const parentName = heap.strings[heap.nodes[to + nameAt]];
          if (parentName.startsWith('prefix-long-enough-to-slice${')) {
            evidence.push({
              type: 'sliced string',
              edge: heap.strings[heap.edges[e + ef.indexOf('name_or_index')]],
              parentType: types[heap.nodes[to + typeAt]],
              parentSelfSize: heap.nodes[to + sizeAt],
              parentPrefix: parentName.slice(0, 30)
            });
          }
        }
      }
      edgeAt += count * E;
    }
    return evidence;
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}
async function backingString() {
  template('warm ${a}')({ a: 'x' });
  const before = await collect();
  const paddingLength = 16 * 1024 * 1024;
  let keep = (() => {
    const text = 'prefix-long-enough-to-slice' + '${' + ' '.repeat(paddingLength) + '}' + '${a}';
    return template(text);
  })();
  const output = keep({ a: 'x' });
  assert.equal(output, 'prefix-long-enough-to-slicex');
  const live = await collect();
  const edges = process.argv.includes('--snapshot') ? snapshotEdges() : null;
  // eslint-disable-next-line no-useless-assignment -- Release the measured references before collection.
  keep = null;
  const released = await collect();
  return {
    paddingLength,
    outputLength: output.length,
    before,
    live,
    released,
    heldDelta: live - before,
    releasedDelta: live - released,
    edges
  };
}
(async () => {
  const report = {
    environment: { node: process.version, v8: process.versions.v8, platform: process.platform, arch: process.arch },
    limitation:
      'Observed collection/heap deltas after explicit GC, not a portable collection deadline, zero-allocation proof or stable per-object byte cost.',
    lifetimes: await lifetimes(),
    footprints: await footprints(),
    backingString: await backingString()
  };
  console.log(JSON.stringify(report, null, 2));
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
