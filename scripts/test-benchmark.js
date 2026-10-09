'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const loadBenchmarkLibrary = require('./load-benchmark-library');

const source = path.resolve(__dirname, '../src/template.js');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'go-template-fn-benchmark-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

function write(root, file, content) {
  const target = path.join(root, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
  return target;
}

function run(script, args) {
  return spawnSync(process.execPath, [path.join(__dirname, script), ...args], {
    encoding: 'utf8',
    timeout: 30000,
    maxBuffer: 4 * 1024 * 1024,
    env: { ...process.env, BENCH_ROUNDS: '3', BENCH_MS: '0.01', BENCH_REVERSE: '' }
  });
}

function workerLibrary(root, failure) {
  return write(
    root,
    'library.js',
    [
      'const path = require("node:path");',
      'if (path.basename(process.argv[1]) === "benchmark-worker.js" || process.argv[2] === "--worker") {',
      failure,
      '}',
      'module.exports = require(' + JSON.stringify(source) + ');'
    ].join('\n')
  );
}

test('render benchmark loads a file and a consumer directory beside package.json', (t) => {
  const root = fixture(t);
  write(root, 'package.json', JSON.stringify({ name: 'adjacent-manifest' }));
  write(root, 'package/package.json', JSON.stringify({ main: 'lib/entry.js' }));
  write(root, 'package/lib/entry.js', 'module.exports = require(' + JSON.stringify(source) + ');');
  write(root, 'package/index.js', 'throw Error("main must take precedence over index");');
  const directory = path.join(root, 'package');
  const result = run('benchmark.js', [source, directory]);
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.baseline, source);
  assert.equal(report.optimized, directory);
  assert.ok(report.outputEquivalenceChecks > 0);
  assert.equal(report.before.rounds, 3);
  assert.equal(report.after.rounds, 3);
  assert.ok(report.comparison.length > 0);
  assert.equal(report.before.cases.length, report.comparison.length);
  assert.equal(report.after.cases.length, report.comparison.length);
  for (const comparison of report.comparison) {
    assert.equal(typeof comparison.speedup, 'number');
    assert.ok(Number.isFinite(comparison.speedup));
  }
});

test('inspection benchmark loads a consumer directory in its parent and worker', (t) => {
  const root = fixture(t);
  write(root, 'package.json', JSON.stringify({ name: 'adjacent-manifest' }));
  write(root, 'package/package.json', JSON.stringify({ main: 'lib/entry.js' }));
  write(
    root,
    'package/lib/entry.js',
    [
      'if (process.argv[2] === "--worker") throw Error("inspection worker reached declared main");',
      'module.exports = require(' + JSON.stringify(source) + ');'
    ].join('\n')
  );
  const directory = path.join(root, 'package');
  const result = run('benchmark-inspection.js', [directory, source]);
  assert.ifError(result.error);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /inspection worker reached declared main/);
});

for (const script of ['benchmark.js', 'benchmark-inspection.js']) {
  test(script + ' retains an unexpected worker exception', (t) => {
    const library = workerLibrary(fixture(t), 'throw Error("unexpected benchmark worker fault");');
    const result = run(script, [library, source]);
    assert.ifError(result.error);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /unexpected benchmark worker fault/);
  });

  test(script + ' identifies a worker that exits without diagnostics', (t) => {
    const library = workerLibrary(fixture(t), 'process.exit(23);');
    const result = run(script, [library, source]);
    assert.ifError(result.error);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /exit code 23/);
    assert.ok(result.stderr.includes(library), result.stderr);
  });
}

const entryPoints = [
  {
    name: 'an explicit file',
    input: 'entry.js',
    expected: 'file',
    files: { 'entry.js': 'module.exports = "file";' }
  },
  {
    name: 'an extensionless file request',
    input: 'entry',
    expected: 'file',
    files: { 'entry.js': 'module.exports = "file";' }
  },
  {
    name: 'a declared main before index',
    input: 'library',
    expected: 'main',
    files: {
      'library/package.json': JSON.stringify({ main: 'lib/entry.js' }),
      'library/lib/entry.js': 'module.exports = "main";',
      'library/index.js': 'throw Error("unexpected index fallback");'
    }
  },
  {
    name: 'a declared main directory',
    input: 'library',
    expected: 'main directory',
    files: {
      'library/package.json': JSON.stringify({ main: 'lib' }),
      'library/lib/index.js': 'module.exports = "main directory";'
    }
  },
  {
    name: 'index when main is absent',
    input: 'library',
    expected: 'index',
    files: {
      'library/package.json': JSON.stringify({ name: 'without-main' }),
      'library/index.js': 'module.exports = "index";'
    }
  },
  {
    name: 'index when the manifest is absent',
    input: 'library',
    expected: 'index',
    files: { 'library/index.js': 'module.exports = "index";' }
  }
];

for (const item of entryPoints) {
  test('shared benchmark loader honours ' + item.name, (t) => {
    const root = fixture(t);
    for (const [file, content] of Object.entries(item.files)) write(root, file, content);
    assert.equal(loadBenchmarkLibrary(path.join(root, item.input)), item.expected);
  });
}

test("shared benchmark loader retains Node's index fallback for an unresolved main", (t) => {
  const root = fixture(t);
  write(root, 'package.json', JSON.stringify({ main: 'missing.js' }));
  write(root, 'index.js', 'module.exports = "index fallback";');
  // Isolate Node's deprecation warning for this still-supported fallback.
  const result = spawnSync(
    process.execPath,
    [
      '-e',
      'process.stdout.write(JSON.stringify(require(process.argv[1])(process.argv[2])));',
      path.join(__dirname, 'load-benchmark-library.js'),
      root
    ],
    { encoding: 'utf8', timeout: 10000 }
  );
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout), 'index fallback');
});

test('shared benchmark loader preserves an unresolved main error without index', (t) => {
  const root = fixture(t);
  write(root, 'package.json', JSON.stringify({ main: 'missing-entry.js' }));
  assert.throws(
    () => loadBenchmarkLibrary(root),
    (error) => {
      assert.equal(error.code, 'MODULE_NOT_FOUND');
      assert.match(error.message, /missing-entry\.js/);
      return true;
    }
  );
});

for (const [name, code, message] of [
  ['a main runtime failure', 'throw Error("declared main failed");', /declared main failed/],
  ['a missing main dependency', 'require("./missing-dependency.js");', /missing-dependency\.js/]
]) {
  test('shared benchmark loader does not hide ' + name + ' with index fallback', (t) => {
    const root = fixture(t);
    write(root, 'package.json', JSON.stringify({ main: 'entry.js' }));
    write(root, 'entry.js', code);
    write(root, 'index.js', 'module.exports = "must not mask the main failure";');
    assert.throws(() => loadBenchmarkLibrary(root), message);
  });
}

for (const script of ['benchmark.js', 'benchmark-worker.js', 'benchmark-inspection.js']) {
  test(script + ' rejects a missing input path with its diagnostic', (t) => {
    const missing = path.join(fixture(t), 'missing-library.js');
    const result = run(script, [missing, source]);
    assert.ifError(result.error);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /MODULE_NOT_FOUND/);
    assert.ok(result.stderr.includes(missing), result.stderr);
  });
}

for (const [script, method, caseName] of [
  ['benchmark.js', 'render', 'render constant'],
  ['benchmark-inspection.js', 'getPlaceholderNames', 'names: three placeholders'],
  ['benchmark-inspection.js', 'getMissingPlaceholderNames', 'missing: 10000 repetitions']
]) {
  test(script + ' rejects different ' + method + ' output before timing either worker', (t) => {
    const root = fixture(t);
    const started = path.join(root, 'worker-started');
    const library = write(
      root,
      'different-output.js',
      [
        'const path = require("node:path");',
        'if (path.basename(process.argv[1]) === "benchmark-worker.js" || process.argv[2] === "--worker") {',
        '  require("node:fs").writeFileSync(' + JSON.stringify(started) + ', "started");',
        '  process.exit(0);',
        '}',
        'const actual = require(' + JSON.stringify(source) + ');',
        'function candidate(text, options) { return actual(text, options); }',
        'Object.assign(candidate, actual);',
        method === 'render'
          ? 'module.exports = Object.assign(function () { return function () { return "different output"; }; }, actual);'
          : 'candidate.' + method + ' = function () { return ["different output"]; }; module.exports = candidate;'
      ].join('\n')
    );
    const result = run(script, [library, source]);
    assert.ifError(result.error);
    assert.notEqual(result.status, 0, 'unequal work must not produce a successful speed comparison');
    assert.equal(fs.existsSync(started), false, 'equivalence must fail before starting measurements');
    assert.ok(result.stderr.includes(caseName), result.stderr);
  });
}
