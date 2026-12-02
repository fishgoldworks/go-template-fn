'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const project = path.resolve(__dirname, '..');

// These tests exercise real build orchestration and filesystem cleanup, not
// Webpack/Terser output. Real compilation remains in test-build.js.
function loadBuild(createCompiler) {
  const filename = path.join(__dirname, 'build.js');
  const actualRequire = createRequire(filename);
  const webpack = Object.assign(createCompiler, { BannerPlugin: class {} });
  const sandbox = {
    module: { exports: {} },
    __dirname,
    process,
    console,
    AggregateError,
    require(name) {
      if (name === 'webpack') return webpack;
      if (name === 'terser') {
        return {
          minify_sync() {
            assert.fail('Lifecycle failure must stop before minification');
          }
        };
      }
      return actualRequire(name);
    }
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename, timeout: 5000 });
  return sandbox.module.exports.build;
}
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'template-build-lifecycle-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const filename of ['package.json', 'LICENSE.md']) {
    fs.copyFileSync(path.join(project, filename), path.join(root, filename));
  }
  fs.mkdirSync(path.join(root, 'package'));
  fs.writeFileSync(path.join(root, 'package/previous.txt'), 'previous valid release');
  return root;
}
function unchanged(root) {
  assert.deepEqual(fs.readdirSync(path.join(root, 'package')), ['previous.txt']);
  assert.equal(fs.readFileSync(path.join(root, 'package/previous.txt'), 'utf8'), 'previous valid release');
  assert.deepEqual(
    fs.readdirSync(root).filter((filename) => filename.startsWith('.build-')),
    []
  );
}

for (const closeFails of [false, true]) {
  test('asynchronous compiler failure preserves its identity; close fails: ' + closeFails, async (t) => {
    const root = fixture(t);
    const runError = new Error('compiler run failed');
    const closeError = new Error('compiler close failed');
    let closed = 0;
    const build = loadBuild(() => ({
      run(done) {
        setImmediate(() => done(runError));
      },
      close(done) {
        closed++;
        setImmediate(() => done(closeFails ? closeError : undefined));
      }
    }));
    await assert.rejects(build({ root }), (error) => {
      if (!closeFails) return error === runError;
      assert.ok(error instanceof AggregateError);
      assert.deepEqual(Array.from(error.errors), [runError, closeError]);
      return true;
    });
    assert.equal(closed, 1);
    unchanged(root);
  });
}

test('reported compilation errors close the compiler and preserve the previous package', async (t) => {
  const root = fixture(t);
  let closed = 0;
  const build = loadBuild(() => ({
    run(done) {
      setImmediate(() => done(null, { hasErrors: () => true, toString: () => 'entry compilation failed' }));
    },
    close(done) {
      closed++;
      setImmediate(done);
    }
  }));
  await assert.rejects(build({ root }), /entry compilation failed/);
  assert.equal(closed, 1);
  unchanged(root);
});

test('asynchronous close failure stops a successful compilation before minification', async (t) => {
  const root = fixture(t);
  const closeError = new Error('compiler flush failed');
  let closed = 0;
  const build = loadBuild(() => ({
    run(done) {
      setImmediate(() => done(null, { hasErrors: () => false }));
    },
    close(done) {
      closed++;
      setImmediate(() => done(closeError));
    }
  }));
  await assert.rejects(build({ root }), (error) => error === closeError);
  assert.equal(closed, 1);
  unchanged(root);
});

test('synchronous null close failure is not mistaken for success', async (t) => {
  const root = fixture(t);
  const build = loadBuild(() => ({
    run(done) {
      setImmediate(() => done(null, { hasErrors: () => false }));
    },
    close() {
      throw null;
    }
  }));
  await assert.rejects(build({ root }), (error) => error === null);
  unchanged(root);
});

test('minification waits for the asynchronous compiler close callback', { timeout: 5000 }, async (t) => {
  const root = fixture(t);
  const stopAfterClose = new Error('test stops at the minifier boundary');
  const closeStarted = Promise.withResolvers();
  let finishClose;
  let minified = false;
  const build = loadBuild((config) => ({
    run(done) {
      // A stand-in compiler product for reaching the minifier boundary only.
      const bundle = path.join(config.output.path, config.output.filename);
      fs.writeFileSync(bundle, 'test-only output');
      fs.writeFileSync(bundle + '.map', '{}');
      setImmediate(() => done(null, { hasErrors: () => false }));
    },
    close(done) {
      finishClose = done;
      closeStarted.resolve();
    }
  }));
  const outcome = assert.rejects(
    build({
      root,
      minify() {
        minified = true;
        throw stopAfterClose;
      }
    }),
    (error) => error === stopAfterClose
  );
  await closeStarted.promise;
  try {
    // Give build continuations a turn while close is still explicitly blocked.
    // This detects a missing await without relying on a timing threshold.
    await new Promise(setImmediate);
    assert.equal(minified, false, 'minification must not race compiler cleanup');
    assert.equal(fs.readFileSync(path.join(root, 'package/previous.txt'), 'utf8'), 'previous valid release');
  } finally {
    finishClose();
    await outcome;
  }
  assert.equal(minified, true, 'successful close must allow the next build stage');
  unchanged(root);
});

test('compiler construction failure removes staging without touching the previous package', async (t) => {
  const root = fixture(t);
  const failure = new Error('compiler construction failed');
  const build = loadBuild(() => {
    throw failure;
  });
  await assert.rejects(build({ root }), (error) => error === failure);
  unchanged(root);
});

test('output-directory failure removes staging before compiler construction', async (t) => {
  const root = fixture(t);
  const failure = new Error('output directory denied');
  let constructed = false;
  const build = loadBuild(() => {
    constructed = true;
    assert.fail('compiler must not run without a staging output directory');
  });
  await assert.rejects(
    build({
      root,
      fs: {
        ...fs,
        mkdirSync() {
          throw failure;
        }
      }
    }),
    (error) => error === failure
  );
  assert.equal(constructed, false);
  unchanged(root);
});
