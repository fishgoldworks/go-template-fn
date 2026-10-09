'use strict';
const { it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const metadata = require('../package.json');
const filename = metadata.name + '-' + metadata.version + '.tgz';

// Controlled npm boundaries exercise orchestration, failure propagation and
// cleanup. They do not prove that real builds, installation or audits succeed.
function scenario(t, options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'template-release-order-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'scripts'));
  fs.mkdirSync(path.join(dir, 'dist'));
  fs.mkdirSync(path.join(dir, 'artifacts'));
  fs.writeFileSync(path.join(dir, 'dist/stale.txt'), 'previous distribution');
  const retained = path.join(dir, 'artifacts', filename);
  fs.writeFileSync(retained, 'previous checked package');
  fs.writeFileSync(retained + '.sha256', 'previous checksum');
  fs.copyFileSync(path.join(root, 'package.json'), path.join(dir, 'package.json'));
  for (const script of ['verify-release.js', 'pack-package.js', 'release-tools.js', 'independent-test-env.js']) {
    fs.copyFileSync(path.join(root, 'scripts', script), path.join(dir, 'scripts', script));
  }
  const cli = path.join(dir, 'npm-cli.js');
  fs.writeFileSync(
    cli,
    `
        const fs = require('node:fs');
        const path = require('node:path');
        const options = ${JSON.stringify(options)};
        const args = process.argv.slice(2);
        fs.appendFileSync('calls.jsonl', JSON.stringify(args) + '\\n');
        const step = args[0] === 'run' ? args[1] : args[0];
        if (step === options.failAt) process.exit(17);
        if (step === 'pack' && options.prepackFails) {
            const ignored = args.includes('--ignore-scripts=false') ? false : process.env.npm_config_ignore_scripts === 'true';
            if (!ignored) { console.error('prepack gate fixture failure'); process.exit(17); }
        }
        if (step === 'pack' || step === 'build') {
            fs.rmSync('dist', {recursive:true, force:true});
            fs.mkdirSync('dist', {recursive:true});
            const content = step === 'build' && options.differentBuild ? 'different build' : 'packed build';
            for (const name of ['go-template-fn.js', 'go-template-fn.min.js', 'go-template-fn.min.js.map']) {
                fs.writeFileSync(path.join('dist', name), content);
            }
        }
        if (step === 'pack') {
            if (!options.packOnly) console.log('prepack lifecycle output is not JSON');
            const destination = args[args.indexOf('--pack-destination') + 1];
            fs.writeFileSync(path.join(destination, ${JSON.stringify(filename)}), 'candidate fixture bytes');
            if (options.packOnly) console.log(JSON.stringify([{filename:${JSON.stringify(filename)}}]));
        }
        if (step === 'verify:candidate' && options.mutateCandidate) {
            fs.appendFileSync(args[args.indexOf('--tarball') + 1], 'changed');
        }
    `
  );
  const faults = path.join(dir, 'retention-faults.cjs');
  fs.writeFileSync(
    faults,
    `
      const fs = require('node:fs');
      const path = require('node:path');
      const fault = ${JSON.stringify(options.retentionFault)};
      const target = ${JSON.stringify(retained)};
      const artifacts = path.dirname(target) + path.sep;
      let primaryFailed = false;
      function fail(label) { throw Object.assign(new Error(label + ' EIO fixture'), {code:'EIO'}); }
      const copy = fs.copyFileSync, write = fs.writeFileSync, rename = fs.renameSync;
      fs.copyFileSync = function(from, to, ...args) {
        if (fault === 'tarball-install' && to === target) {
          write(to, 'partial copy'); fail('tarball-install');
        }
        return copy(from, to, ...args);
      };
      fs.writeFileSync = function(to, ...args) {
        if (fault === 'digest-write' && typeof to === 'string' && to.startsWith(artifacts) && to.endsWith('.sha256')) {
          write(to, 'partial digest'); fail('digest-write');
        }
        if ((fault === 'digest-install' || fault === 'rollback') && to === target + '.sha256') {
          fail('digest-install');
        }
        return write(to, ...args);
      };
      fs.renameSync = function(from, to, ...args) {
        if (!primaryFailed && fault === 'tarball-install' && to === target) {
          primaryFailed = true; fail('tarball-install');
        }
        if (!primaryFailed && (fault === 'digest-install' || fault === 'rollback') && to === target + '.sha256') {
          primaryFailed = true; fail('digest-install');
        }
        if (primaryFailed && fault === 'rollback' && to === target) fail('rollback');
        return rename(from, to, ...args);
      };
    `
  );
  const script = options.packOnly ? 'pack-package.js' : 'verify-release.js';
  const result = spawnSync(process.execPath, ['--require', faults, path.join(dir, 'scripts', script)], {
    cwd: dir,
    encoding: 'utf8',
    timeout: 10000,
    env: { ...process.env, npm_execpath: cli, npm_config_ignore_scripts: String(options.ignoreScripts || false) }
  });
  assert.ifError(result.error);
  const calls = fs.readFileSync(path.join(dir, 'calls.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  const pack = calls.find((args) => args[0] === 'pack');
  const destination = pack && pack[pack.indexOf('--pack-destination') + 1];
  if (destination) {
    assert.equal(fs.existsSync(destination), false, 'release checks must clean their temporary tarballs');
    if (!options.packOnly)
      assert.ok(!destination.startsWith(dir + path.sep), 'temporary tarballs belong outside the source checkout');
    if (!options.packOnly) assert.ok(!pack.includes('--ignore-scripts'), 'normal prepack lifecycle is required');
  }
  return { dir, retained, result, calls, destination };
}

function steps(calls) {
  return calls.map((args) => (args[0] === 'run' ? args[1] : args[0]));
}
function previousCandidate(retained) {
  assert.equal(fs.readFileSync(retained, 'utf8'), 'previous checked package');
  assert.equal(fs.readFileSync(retained + '.sha256', 'utf8'), 'previous checksum');
}

for (const [failAt, expected] of [
  ['ci', ['ci']],
  ['pack', ['ci', 'pack']],
  ['build', ['ci', 'pack', 'build']],
  ['verify:candidate', ['ci', 'pack', 'build', 'verify:candidate']]
]) {
  it('release verification stops immediately when ' + failAt + ' fails', (t) => {
    const { dir, retained, result, calls } = scenario(t, { failAt });
    assert.equal(result.status, 17, result.stderr);
    assert.deepEqual(steps(calls), expected);
    previousCandidate(retained);
    if (failAt === 'ci' || failAt === 'pack') {
      assert.equal(fs.readFileSync(path.join(dir, 'dist/stale.txt'), 'utf8'), 'previous distribution');
    } else {
      assert.equal(
        fs.readFileSync(path.join(dir, 'dist/go-template-fn.js'), 'utf8'),
        'packed build',
        'a later failure must leave the last successful distribution in place'
      );
    }
  });
}

it('release verification packs once and retains the exact checked candidate after success', (t) => {
  const { retained, result, calls, destination } = scenario(t);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(steps(calls), ['ci', 'pack', 'build', 'verify:candidate']);
  assert.deepEqual(calls[3], ['run', 'verify:candidate', '--', '--tarball', path.join(destination, filename)]);
  assert.equal(fs.readFileSync(retained, 'utf8'), 'candidate fixture bytes');
  const digest = crypto.createHash('sha256').update('candidate fixture bytes').digest('hex');
  assert.equal(fs.readFileSync(retained + '.sha256', 'utf8'), digest + '  ' + filename + '\n');
  assert.ok(result.stdout.includes(digest));
});

it('release verification rejects a changed reproducibility build before release checks', (t) => {
  const { retained, result, calls } = scenario(t, { differentBuild: true });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Consecutive builds generated different distribution artifacts/);
  assert.deepEqual(steps(calls), ['ci', 'pack', 'build']);
  previousCandidate(retained);
});

it('release verification rejects candidate mutation without replacing the retained artefact', (t) => {
  const { retained, result, calls } = scenario(t, { mutateCandidate: true });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Tarball SHA-256 mismatch/);
  assert.deepEqual(steps(calls), ['ci', 'pack', 'build', 'verify:candidate']);
  previousCandidate(retained);
});

for (const packOnly of [false, true]) {
  for (const retentionFault of ['tarball-install', 'digest-write', 'digest-install']) {
    it(
      (packOnly ? 'packing' : 'release verification') +
        ' preserves the previous pair on ' +
        retentionFault +
        ' failure',
      (t) => {
        const { dir, retained, result } = scenario(t, { packOnly, retentionFault });
        assert.notEqual(result.status, 0, result.stdout + result.stderr);
        assert.match(result.stderr, new RegExp(retentionFault + ' EIO fixture'));
        previousCandidate(retained);
        assert.deepEqual(fs.readdirSync(path.join(dir, 'artifacts')).sort(), [filename, filename + '.sha256']);
      }
    );
  }
  it(
    (packOnly ? 'packing' : 'release verification') + ' keeps recovery files and both errors when rollback fails',
    (t) => {
      const { dir, retained, result } = scenario(t, { packOnly, retentionFault: 'rollback' });
      assert.notEqual(result.status, 0, result.stdout + result.stderr);
      assert.match(result.stderr, /digest-install EIO fixture/);
      assert.match(result.stderr, /rollback EIO fixture/);
      const artifacts = path.join(dir, 'artifacts');
      const recoveryNames = fs.readdirSync(artifacts).filter((name) => name.startsWith('.retain-'));
      assert.equal(recoveryNames.length, 1, 'failed rollback must retain recoverable previous bytes');
      const recovery = path.join(artifacts, recoveryNames[0]);
      assert.ok(result.stderr.includes(recovery), 'the recovery directory must be reported');
      assert.equal(fs.readFileSync(path.join(recovery, 'previous', filename), 'utf8'), 'previous checked package');
      assert.equal(fs.readFileSync(retained + '.sha256', 'utf8'), 'previous checksum');
    }
  );
}

for (const ignoreScripts of [false, true]) {
  it('release verification enforces prepack when ignore-scripts=' + ignoreScripts, (t) => {
    const { retained, result, calls } = scenario(t, { ignoreScripts, prepackFails: true });
    assert.equal(result.status, 17, result.stdout + result.stderr);
    assert.match(result.stderr, /prepack gate fixture failure/);
    assert.deepEqual(steps(calls), ['ci', 'pack']);
    previousCandidate(retained);
  });
}
