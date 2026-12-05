'use strict';
// Real npm packing/installation through disposable fixtures with lifecycle scripts disabled.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = process.env.TEMPLATE_LIBRARY_ROOT || path.resolve(__dirname, '..');
const npm = require(path.join(root, 'test/helpers/npm'));
const { name, version } = require(path.join(root, 'package.json'));
for (const fails of [false, true]) {
  test('installed documentation is executed under parent runner context; fails=' + fails, (t) => {
    const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'template-installed-docs-'));
    t.after(() => fs.rmSync(temporary, { recursive: true, force: true }));
    const project = path.join(temporary, 'project');
    fs.mkdirSync(project);
    for (const name of [
      'package.json',
      'package-lock.json',
      'index.js',
      'index.d.ts',
      'README.md',
      'LICENSE.md',
      'CHANGELOG.md',
      'src',
      'package',
      'docs',
      'scripts',
      'test',
      'examples'
    ]) {
      fs.cpSync(path.join(root, name), path.join(project, name), { recursive: true });
    }
    // Resolve the pinned tools before any dependencies in the fixture's ancestors.
    fs.symlinkSync(path.join(root, 'node_modules'), path.join(project, 'node_modules'), 'junction');
    const metadata = JSON.parse(
      npm(
        [
          'pack',
          path.join(project, 'package'),
          '--ignore-scripts',
          '--offline',
          '--json',
          '--pack-destination',
          temporary
        ],
        project
      )
    );
    const tarball = path.join(temporary, metadata[0].filename);
    fs.appendFileSync(
      path.join(project, 'test/readme-examples.test.js'),
      '\ntest("Installed documentation control", () => { console.log("DOCUMENTATION_EXECUTED");' +
        (fails ? 'assert.fail("INTENDED_DOCUMENTATION_ASSERTION");' : '') +
        ' });\n'
    );
    // The assertions below consume TAP; do not depend on Node's default reporter.
    const verifier = path.join(project, 'scripts/test-package.js');
    fs.writeFileSync(
      verifier,
      fs.readFileSync(verifier, 'utf8').replaceAll("['--test',", "['--test', '--test-reporter=tap',")
    );
    const result = spawnSync(process.execPath, ['scripts/test-package.js', '--tarball', tarball], {
      cwd: project,
      encoding: 'utf8',
      timeout: 60000,
      maxBuffer: 8 * 1024 * 1024,
      env: { ...process.env, NODE_TEST_CONTEXT: 'child-v8', NODE_PATH: path.join(root, 'node_modules') }
    });
    assert.ifError(result.error);
    const output = result.stdout + result.stderr;
    assert.equal(result.signal, null, output);
    assert.match(output, /^# DOCUMENTATION_EXECUTED$/m);
    assert.doesNotMatch(output, /skipping running files/);
    assert.equal(result.status, fails ? 1 : 0, output);
    if (fails) {
      assert.match(output, /INTENDED_DOCUMENTATION_ASSERTION/);
      assert.match(output, /failureType: 'testCodeFailure'/);
      assert.match(output, /^# fail 1$/m);
      assert.doesNotMatch(output, /Verified installed/);
    } else {
      assert.ok(output.split(/\r?\n/).includes(`Verified installed ${name}@${version}`), output);
    }
  });
}
