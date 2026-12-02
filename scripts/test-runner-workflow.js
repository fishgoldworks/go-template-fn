'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { run, runNpm } = require('./release-tools');
const root = path.resolve(__dirname, '..');

function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'template-runner-workflow-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  fs.mkdirSync(path.join(directory, 'scripts'));
  fs.mkdirSync(path.join(directory, 'test'));
  for (const name of ['test.js', 'independent-test-env.js', 'coverage-inventory.js']) {
    fs.copyFileSync(path.join(root, 'scripts', name), path.join(directory, 'scripts', name));
  }
  fs.writeFileSync(
    path.join(directory, 'test/check.test.js'),
    `const test = require('node:test');
const assert = require('node:assert/strict');
test('selected check', () => {
  console.log('EXECUTED_SELECTED');
  assert.notEqual(process.env.FAIL_SELECTED, 'yes', 'INTENDED_CHILD_ASSERTION');
});
test('other check', () => { console.log('EXECUTED_OTHER'); });
`
  );
  return directory;
}

function launch(directory, args, environment) {
  const result = spawnSync(process.execPath, args, {
    cwd: directory,
    encoding: 'utf8',
    timeout: 30000,
    env: environment
  });
  assert.ifError(result.error);
  assert.equal(result.signal, null, result.stderr);
  return { ...result, output: result.stdout + result.stderr };
}

for (const nested of [false, true]) {
  for (const fail of [false, true]) {
    test('runtime runner executes ' + (fail ? 'failing' : 'passing') + ' tests; nested=' + nested, (t) => {
      const directory = fixture(t);
      const env = { ...process.env, FAIL_SELECTED: fail ? 'yes' : 'no' };
      if (nested) env.NODE_TEST_CONTEXT = 'child-v8';
      else delete env.NODE_TEST_CONTEXT;
      const result = launch(directory, ['scripts/test.js', '--test-reporter=tap'], env);
      assert.match(result.output, /EXECUTED_SELECTED/);
      assert.match(result.output, /EXECUTED_OTHER/);
      assert.match(result.output, /^# tests 2$/m);
      assert.doesNotMatch(result.output, /skipping running files/);
      assert.equal(result.status, fail ? 1 : 0, result.output);
      if (fail) assert.match(result.output, /INTENDED_CHILD_ASSERTION/);
    });
  }
}

test('runtime runner forwards selection flags before discovered files', (t) => {
  const directory = fixture(t);
  const result = launch(directory, ['scripts/test.js', '--test-reporter=tap', '--test-name-pattern=^other check$'], {
    ...process.env,
    NODE_TEST_CONTEXT: 'child-v8',
    FAIL_SELECTED: 'yes'
  });
  assert.equal(result.status, 0, result.output);
  assert.match(result.output, /EXECUTED_OTHER/);
  assert.doesNotMatch(result.output, /EXECUTED_SELECTED/);
});

for (const custom of [false, true]) {
  test(
    'shared command boundary executes nested tests with ' + (custom ? 'explicit' : 'inherited') + ' environment',
    (t) => {
      const directory = fixture(t);
      const env = Object.freeze({ ...process.env, NODE_TEST_CONTEXT: '', KEEP_SETTING: 'preserved' });
      const options = { cwd: directory, timeout: 30000, ...(custom ? { env } : {}) };
      const parentContext = process.env.NODE_TEST_CONTEXT;
      const output = run(process.execPath, ['--test', '--test-reporter=tap', 'test/check.test.js'], options);
      assert.match(output, /EXECUTED_SELECTED/);
      assert.match(output, /^# tests 2$/m);
      assert.doesNotMatch(output, /skipping running files/);
      assert.equal(env.NODE_TEST_CONTEXT, '');
      assert.equal(process.env.NODE_TEST_CONTEXT, parentContext, 'must not mutate the parent test environment');
      if (custom) {
        assert.equal(
          run(process.execPath, ['-e', 'process.stdout.write(process.env.KEEP_SETTING)'], options),
          'preserved'
        );
      }
    }
  );
}

test('shared command boundary propagates a nested assertion failure', (t) => {
  const directory = fixture(t);
  assert.throws(
    () =>
      run(process.execPath, ['--test', '--test-reporter=tap', 'test/check.test.js'], {
        cwd: directory,
        timeout: 30000,
        env: { ...process.env, FAIL_SELECTED: 'yes' }
      }),
    (error) => error.status === 1 && /INTENDED_CHILD_ASSERTION/.test(error.message)
  );
});

test('npm-launched test command executes its tests instead of inheriting the parent runner context', (t) => {
  const directory = fixture(t);
  fs.writeFileSync(
    path.join(directory, 'package.json'),
    JSON.stringify({
      private: true,
      scripts: { check: 'node --test --test-reporter=tap test/check.test.js' }
    })
  );
  const output = runNpm(['run', 'check'], { cwd: directory, timeout: 30000 });
  assert.match(output, /EXECUTED_SELECTED/);
  assert.match(output, /^# tests 2$/m);
  assert.doesNotMatch(output, /skipping running files/);
});

test('artifact command cannot approve a failing nested consumer test', (t) => {
  const directory = fixture(t);
  for (const name of [
    'index.js',
    'package.json',
    'LICENSE.md',
    'scripts/test-artifacts.js',
    'scripts/release-tools.js',
    'scripts/artifact-contract.js'
  ]) {
    fs.copyFileSync(path.join(root, name), path.join(directory, name));
  }
  fs.cpSync(path.join(root, 'src'), path.join(directory, 'src'), { recursive: true });
  fs.cpSync(path.join(root, 'package/dist'), path.join(directory, 'package/dist'), { recursive: true });
  fs.writeFileSync(
    path.join(directory, 'test/distribution.test.js'),
    "require('node:test')('artifact consumer', () => { throw new Error('INTENDED_ARTIFACT_ASSERTION'); });\n"
  );
  fs.writeFileSync(
    path.join(directory, 'test/interop.test.js'),
    "require('node:test')('interop control', () => { console.log('EXECUTED_INTEROP'); });\n"
  );
  const result = launch(directory, ['scripts/test-artifacts.js'], { ...process.env, NODE_TEST_CONTEXT: 'child-v8' });
  assert.equal(result.status, 1, result.output);
  assert.match(result.output, /INTENDED_ARTIFACT_ASSERTION/);
  assert.match(result.output, /EXECUTED_INTEROP/);
});

test('quality workflow fixtures run directly without npm injecting its CLI path', () => {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  delete env.npm_execpath;
  const result = launch(root, ['--test', '--test-reporter=tap', 'scripts/test-quality-workflow.js'], env);
  assert.equal(result.status, 0, result.output);
  assert.match(result.output, /^# tests 3$/m);
  assert.match(result.output, /^# pass 3$/m);
});

for (const threshold of [0, 100]) {
  test('runtime runner preserves branch coverage threshold ' + threshold, (t) => {
    const directory = fixture(t);
    fs.mkdirSync(path.join(directory, 'src'));
    fs.writeFileSync(
      path.join(directory, 'src/value.js'),
      'exports.value = function(flag) { if (flag) { return 1; } else { return 2; } };\n'
    );
    fs.writeFileSync(
      path.join(directory, 'test/check.test.js'),
      "require('node:test')('covered path', () => { require('node:assert/strict').equal(require('../src/value').value(true), 1); });\n"
    );
    const result = launch(
      directory,
      [
        'scripts/test.js',
        '--test-reporter=tap',
        '--experimental-test-coverage',
        '--test-coverage-include=src/**/*.js',
        '--test-coverage-branches=' + threshold
      ],
      { ...process.env, NODE_TEST_CONTEXT: 'child-v8' }
    );
    assert.match(result.output, /^# tests 1$/m);
    assert.match(result.output, /value\.js/);
    assert.equal(result.status, threshold === 0 ? 0 : 1, result.output);
    assert.doesNotMatch(result.output, /skipping running files/);
  });
}

function contextEnvironment(marker, extras = {}) {
  const env = { ...process.env, ...extras };
  for (const name of Object.keys(env)) {
    if (name.toUpperCase() === 'NODE_TEST_CONTEXT') delete env[name];
  }
  env[marker] = 'child-v8';
  return env;
}

for (const uncovered of [
  undefined,
  'index.js',
  'src/unloaded.js',
  'src/nested/value.js',
  'src/unloaded.cjs',
  'src/unloaded.mjs'
]) {
  test('coverage inventories unloaded source modules; uncovered=' + uncovered, (t) => {
    const directory = fixture(t);
    fs.mkdirSync(path.join(directory, 'src'));
    fs.writeFileSync(path.join(directory, 'src/value.js'), 'module.exports = 42;\n');
    if (uncovered) {
      const file = path.join(directory, uncovered);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, 'module.exports = 99;\n');
    }
    fs.writeFileSync(
      path.join(directory, 'test/check.test.js'),
      "require('node:test')('loaded module control', () => require('node:assert/strict').equal(require('../src/value'), 42));\n"
    );
    const scripts = require('../package.json').scripts;
    fs.writeFileSync(
      path.join(directory, 'package.json'),
      JSON.stringify({ scripts: { test: scripts.test, coverage: scripts.coverage } })
    );

    let status = 0;
    let output;
    try {
      output = runNpm(['run', 'coverage'], { cwd: directory, timeout: 30000 });
    } catch (error) {
      if (!Number.isInteger(error.status)) throw error;
      status = error.status;
      output = error.message;
    }

    assert.match(output, /value\.js/);
    assert.equal(status, uncovered ? 1 : 0, output);
    if (uncovered) assert.ok(output.includes('Missing source coverage entry: ' + uncovered), output);
  });
}

for (const extension of ['cjs', 'mjs']) {
  test('coverage includes loaded .' + extension + ' source modules', (t) => {
    const directory = fixture(t);
    fs.mkdirSync(path.join(directory, 'src'));
    fs.writeFileSync(
      path.join(directory, 'src/value.' + extension),
      extension === 'mjs' ? 'export default 42;\n' : 'module.exports = 42;\n'
    );
    fs.writeFileSync(
      path.join(directory, 'test/check.test.js'),
      "require('node:test')('loaded module control', async () => require('node:assert/strict').equal((await import('../src/value." +
        extension +
        "')).default, 42));\n"
    );
    const scripts = require('../package.json').scripts;
    fs.writeFileSync(
      path.join(directory, 'package.json'),
      JSON.stringify({ scripts: { test: scripts.test, coverage: scripts.coverage } })
    );

    const output = runNpm(['run', 'coverage'], { cwd: directory, timeout: 30000 });

    assert.ok(output.includes('value.' + extension), output);
  });
}

for (const complete of [false, true]) {
  test(
    'coverage checks source beneath a .tmp ancestor and excludes only local experiments; complete=' + complete,
    (t) => {
      const parent = fixture(t);
      const directory = path.join(parent, '.tmp', 'checkout');
      fs.mkdirSync(directory, { recursive: true });
      for (const folder of ['scripts', 'test'])
        fs.cpSync(path.join(parent, folder), path.join(directory, folder), { recursive: true });
      for (const folder of ['src/temp', 'src/nested/.tmp']) {
        fs.mkdirSync(path.join(directory, folder), { recursive: true });
        fs.writeFileSync(
          path.join(directory, folder, 'experiment.js'),
          'exports.unused = function () { return 3; };\n'
        );
      }
      fs.writeFileSync(
        path.join(directory, 'src/value.js'),
        'exports.value = function (flag) { if (flag) { return 1; } else { return 2; } };\n'
      );
      fs.writeFileSync(
        path.join(directory, 'test/check.test.js'),
        "require('node:test')('source coverage', () => { const value = require('../src/value').value; value(true); " +
          (complete ? 'value(false);' : '') +
          " require('../src/temp/experiment'); require('../src/nested/.tmp/experiment'); });\n"
      );
      const scripts = require('../package.json').scripts;
      fs.writeFileSync(
        path.join(directory, 'package.json'),
        JSON.stringify({ scripts: { test: scripts.test, coverage: scripts.coverage } })
      );
      let status = 0;
      let output;
      try {
        output = runNpm(['run', 'coverage'], { cwd: directory, timeout: 30000 });
      } catch (error) {
        if (!Number.isInteger(error.status)) throw error;
        status = error.status;
        output = error.message;
      }
      assert.match(output, /value\.js/);
      assert.doesNotMatch(output, /experiment\.js/);
      assert.equal(status, complete ? 0 : 1, output);
    }
  );
}

for (const marker of ['node_test_context', 'Node_Test_Context']) {
  test('runtime runner executes a failing child with ' + marker, (t) => {
    const directory = fixture(t);
    const result = launch(
      directory,
      ['scripts/test.js', '--test-reporter=tap'],
      contextEnvironment(marker, { FAIL_SELECTED: 'yes' })
    );
    assert.match(result.output, /EXECUTED_SELECTED/);
    assert.match(result.output, /INTENDED_CHILD_ASSERTION/);
    assert.match(result.output, /^# tests 2$/m);
    assert.doesNotMatch(result.output, /skipping running files/);
    assert.equal(result.status, 1, result.output);
  });

  for (const custom of [false, true]) {
    test('shared command boundary rejects a failing child with ' + marker + '; explicit=' + custom, (t) => {
      const directory = fixture(t);
      const env = Object.freeze(contextEnvironment(marker, { FAIL_SELECTED: 'yes' }));
      const before = { ...env };
      if (custom) {
        assert.throws(
          () =>
            run(process.execPath, ['--test', '--test-reporter=tap', 'test/check.test.js'], {
              cwd: directory,
              timeout: 30000,
              env
            }),
          (error) =>
            error.status === 1 && /INTENDED_CHILD_ASSERTION/.test(error.message) && /^# tests 2$/m.test(error.message)
        );
        assert.deepEqual(env, before, 'must not mutate the supplied environment');
      } else {
        const code =
          'require(' +
          JSON.stringify(path.join(root, 'scripts/release-tools')) +
          ').run(process.execPath, ["--test", "--test-reporter=tap", "test/check.test.js"], { cwd: ' +
          JSON.stringify(directory) +
          ' });';
        const result = launch(directory, ['-e', code], env);
        assert.equal(result.status, 1, result.output);
        assert.match(result.output, /INTENDED_CHILD_ASSERTION/);
        assert.match(result.output, /^# tests 2$/m);
        assert.doesNotMatch(result.output, /skipping running files/);
      }
    });
  }

  test('mutation runner rejects a failing baseline with ' + marker, (t) => {
    const directory = fixture(t);
    fs.mkdirSync(path.join(directory, 'src'));
    fs.mkdirSync(path.join(directory, 'test/helpers'));
    fs.copyFileSync(path.join(root, 'scripts/test-mutations.js'), path.join(directory, 'scripts/test-mutations.js'));
    fs.writeFileSync(
      path.join(directory, 'scripts/mutation-target.js'),
      'module.exports = require(' + JSON.stringify(path.join(root, 'scripts/mutation-target.js')) + ');\n'
    );
    fs.copyFileSync(path.join(root, 'src/template.js'), path.join(directory, 'src/template.js'));
    fs.writeFileSync(
      path.join(directory, 'test/helpers/contract.js'),
      "module.exports = () => require('node:test')('baseline control', () => { throw Error('INTENDED_BASELINE_ASSERTION'); });\n"
    );
    const result = launch(directory, ['scripts/test-mutations.js'], contextEnvironment(marker));
    assert.equal(result.status, 1, result.output);
    assert.match(result.output, /Unmodified baseline failed:/);
    assert.match(result.output, /INTENDED_BASELINE_ASSERTION/);
    assert.doesNotMatch(result.output, /skipping running files/);
  });
}

test('shared command boundary preserves unrelated settings and platform-specific environment casing', () => {
  const env = Object.freeze({
    ...contextEnvironment('NODE_TEST_CONTEXT'),
    node_test_context: 'lowercase setting',
    Node_Test_Context: 'mixed-case setting',
    NODE_TEST_CONTEXT_EXTRA: 'unrelated setting',
    KEEP_SETTING: 'preserved'
  });
  const before = { ...env };
  const output = run(
    process.execPath,
    [
      '-e',
      `process.stdout.write(JSON.stringify({
    uppercase: process.env.NODE_TEST_CONTEXT,
    lowercase: process.env.node_test_context,
    mixedcase: process.env.Node_Test_Context,
    extra: process.env.NODE_TEST_CONTEXT_EXTRA,
    keep: process.env.KEEP_SETTING
  }))`
    ],
    { env, timeout: 30000 }
  );
  assert.deepEqual(JSON.parse(output), {
    ...(process.platform === 'win32' ? {} : { lowercase: 'lowercase setting', mixedcase: 'mixed-case setting' }),
    extra: 'unrelated setting',
    keep: 'preserved'
  });
  assert.deepEqual(env, before, 'must not mutate the supplied environment');
});
