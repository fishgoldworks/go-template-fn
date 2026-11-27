'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const metadata = require('../package.json');
const filename = metadata.name + '-' + metadata.version + '.tgz';

// npm is a controlled boundary here. These tests verify command ownership and
// candidate integrity, not real build output, installed packages or audit results.
function fixture(t, options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'template-package-workflow-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'scripts'));
  fs.copyFileSync(path.join(root, 'package.json'), path.join(dir, 'package.json'));
  for (const script of [
    'verify.js',
    'pack-package.js',
    'verify-candidate.js',
    'test-package.js',
    'release-tools.js',
    'independent-test-env.js'
  ]) {
    fs.copyFileSync(path.join(__dirname, script), path.join(dir, 'scripts', script));
  }
  const callsFile = path.join(dir, 'calls.jsonl');
  const cli = path.join(dir, 'npm-cli.js');
  fs.writeFileSync(
    cli,
    `
        const fs = require('node:fs');
        const path = require('node:path');
        const options = ${JSON.stringify(options)};
        const args = process.argv.slice(2);
        fs.appendFileSync(${JSON.stringify(callsFile)}, JSON.stringify(args) + '\\n');
        const step = args[0] === 'run' ? args[1] : args[0];
        if (step === 'audit' && options.devAdvisory) {
            const omitted = process.env.NODE_ENV === 'production' || process.env.npm_config_omit === 'dev';
            if (!omitted || args.includes('--include=dev')) {
                console.error('synthetic high development advisory'); process.exit(17);
            }
        }
        if (step === options.failAt) {
            console.error('fixture npm ' + step + ' failed');
            process.exit(17);
        }
        if (step === 'build' || step === 'pack') {
            fs.mkdirSync('dist', {recursive:true});
            for (const name of ['go-template-fn.js', 'go-template-fn.min.js', 'go-template-fn.min.js.map']) {
                fs.writeFileSync(path.join('dist', name), 'fixture distribution');
            }
        }
        if (step === 'pack') {
            const destination = args[args.indexOf('--pack-destination') + 1];
            const filename = ${JSON.stringify(filename)};
            fs.writeFileSync(path.join(destination, filename), 'fixture candidate bytes');
            console.log(JSON.stringify([{filename}]));
        }
        if (step === options.mutateAt) fs.appendFileSync(args[args.indexOf('--tarball') + 1], 'changed');
    `
  );
  return {
    dir,
    run(script, args = []) {
      const result = spawnSync(process.execPath, [path.join(dir, 'scripts', script), ...args], {
        cwd: dir,
        encoding: 'utf8',
        timeout: 10000,
        env: { ...process.env, npm_execpath: cli, ...options.env }
      });
      assert.ifError(result.error);
      const calls = fs.existsSync(callsFile)
        ? fs.readFileSync(callsFile, 'utf8').trim().split('\n').map(JSON.parse)
        : [];
      return { result, calls };
    }
  };
}

function suppliedCandidate(dir) {
  const tarball = path.join(dir, 'supplied candidate.tgz');
  fs.writeFileSync(tarball, 'supplied fixture bytes');
  return tarball;
}
function steps(calls) {
  return calls.map((args) => (args[0] === 'run' ? args[1] : args[0]));
}

for (const [label, args, check] of [
  ['verify', [], 'test:package'],
  ['verify --all', ['--all'], 'verify:candidate']
]) {
  test(label + ' packs once and passes the retained candidate to its consumer', (t) => {
    const project = fixture(t);
    const { result, calls } = project.run('verify.js', args);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(steps(calls), ['build', 'pack', 'verify:checks', check]);
    const packed = path.join(project.dir, 'artifacts', filename);
    assert.deepEqual(calls[3], ['run', check, '--', '--tarball', packed]);
    assert.ok(calls[1].includes('--ignore-scripts'), 'the explicit build must not recurse through prepack');
    assert.equal(calls[1][1], path.join(project.dir, 'package'), 'pack the generated consumer, not the private root');
    const staging = calls[1][calls[1].indexOf('--pack-destination') + 1];
    assert.equal(fs.existsSync(staging), false, 'pack staging must be removed');
    assert.equal(fs.readFileSync(packed, 'utf8'), 'fixture candidate bytes');
    const digest = crypto.createHash('sha256').update('fixture candidate bytes').digest('hex');
    assert.equal(fs.readFileSync(packed + '.sha256', 'utf8'), digest + '  ' + filename + '\n');
    assert.ok(result.stdout.includes(digest));
  });

  test(label + ' uses a supplied tarball without building or packing', (t) => {
    const project = fixture(t);
    const tarball = suppliedCandidate(project.dir);
    const { result, calls } = project.run('verify.js', [...args, '--tarball', tarball]);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(calls, [
      ['run', 'verify:checks'],
      ['run', check, '--', '--tarball', tarball]
    ]);
    assert.equal(fs.readFileSync(tarball, 'utf8'), 'supplied fixture bytes');
    assert.equal(fs.existsSync(path.join(project.dir, 'artifacts')), false);
  });
}

test('verify:candidate consumes the exact supplied candidate and never builds or packs', (t) => {
  const project = fixture(t);
  const tarball = suppliedCandidate(project.dir);
  const { result, calls } = project.run('verify-candidate.js', ['--tarball', tarball]);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(calls, [
    ['run', 'test:package', '--', '--tarball', tarball, '--browser'],
    ['audit', '--audit-level=high', '--include=dev', '--include=optional', '--include=peer']
  ]);
  assert.equal(fs.readFileSync(tarball, 'utf8'), 'supplied fixture bytes');
});

for (const [failAt, expected] of [
  ['test:package', ['test:package']],
  ['audit', ['test:package', 'audit']]
]) {
  test('verify:candidate stops immediately when ' + failAt + ' fails', (t) => {
    const project = fixture(t, { failAt });
    const tarball = suppliedCandidate(project.dir);
    const { result, calls } = project.run('verify-candidate.js', ['--tarball', tarball]);
    assert.equal(result.status, 17, result.stderr);
    assert.deepEqual(steps(calls), expected);
    assert.equal(fs.readFileSync(tarball, 'utf8'), 'supplied fixture bytes');
  });
}

test('verify stops before consumer checks when source and tooling checks fail', (t) => {
  const project = fixture(t, { failAt: 'verify:checks' });
  const tarball = suppliedCandidate(project.dir);
  const { result, calls } = project.run('verify.js', ['--tarball', tarball]);
  assert.notEqual(result.status, 0);
  assert.deepEqual(steps(calls), ['verify:checks']);
  assert.match(result.stderr, /Command failed/);
});

const consumers = [
  { name: 'verify', script: 'verify.js', args: [] },
  { name: 'verify --all', script: 'verify.js', args: ['--all'] },
  { name: 'verify:candidate', script: 'verify-candidate.js', args: [] },
  { name: 'test:package', script: 'test-package.js', args: [] }
];
for (const consumer of consumers) {
  test(consumer.name + ' rejects a missing supplied tarball before npm', (t) => {
    const project = fixture(t);
    const missing = path.join(project.dir, 'missing.tgz');
    const { result, calls } = project.run(consumer.script, [...consumer.args, '--tarball', missing]);
    assert.notEqual(result.status, 0);
    assert.deepEqual(calls, [], 'a missing candidate must not trigger a fallback pack or install');
    assert.match(result.stderr, /Tarball does not exist/);
    assert.ok(result.stderr.includes(missing));
  });

  test(consumer.name + ' rejects a checksum mismatch before npm', (t) => {
    const project = fixture(t);
    const tarball = suppliedCandidate(project.dir);
    fs.writeFileSync(tarball + '.sha256', '0'.repeat(64) + '  ' + path.basename(tarball) + '\n');
    const { result, calls } = project.run(consumer.script, [...consumer.args, '--tarball', tarball]);
    assert.notEqual(result.status, 0);
    assert.deepEqual(calls, []);
    assert.match(result.stderr, /Tarball SHA-256 mismatch/);
  });
}

for (const [name, script, args, mutateAt, expected] of [
  ['verify', 'verify.js', [], 'test:package', ['verify:checks', 'test:package']],
  ['verify --all', 'verify.js', ['--all'], 'verify:candidate', ['verify:checks', 'verify:candidate']],
  ['verify:candidate', 'verify-candidate.js', [], 'test:package', ['test:package', 'audit']]
]) {
  test(name + ' rejects candidate mutation even without a checksum sidecar', (t) => {
    const project = fixture(t, { mutateAt });
    const tarball = suppliedCandidate(project.dir);
    const { result, calls } = project.run(script, [...args, '--tarball', tarball]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Candidate changed during/);
    assert.deepEqual(steps(calls), expected);
  });
}

test('verify:candidate refuses a missing default candidate without building or packing', (t) => {
  const project = fixture(t);
  const { result, calls } = project.run('verify-candidate.js');
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Tarball does not exist/);
  assert.deepEqual(calls, []);
});

function cleanupScenario(t, script, failAt) {
  const project = fixture(t, { failAt });
  const input = script === 'pack-package.js' ? path.join(project.dir, 'artifacts') : suppliedCandidate(project.dir);
  const cleanupRecord = path.join(project.dir, 'cleanup-path.txt');
  fs.writeFileSync(
    path.join(project.dir, 'scripts/cleanup-fault.js'),
    `
        const fs = require('node:fs');
        const path = require('node:path');
        const remove = fs.rmSync;
        fs.rmSync = function(directory, options) {
            const resolved = path.resolve(directory);
            if (/^(?:\\.pack-|template-consumer-)/.test(path.basename(resolved))) {
                fs.writeFileSync(${JSON.stringify(cleanupRecord)}, resolved);
                throw Object.assign(new Error('cleanup EPERM fixture fault'), {code:'EPERM'});
            }
            return remove(directory, options);
        };
        function describe(error) {
            return {
                message:error.message, status:error.status, code:error.code,
                errors:error.errors && Array.from(error.errors, describe),
                cause:error.cause && describe(error.cause)
            };
        }
        try { require('./${script}')(${JSON.stringify(input)}); }
        catch (error) {
            console.error(JSON.stringify(describe(error)));
            process.exitCode = error.status || 1;
        }
    `
  );
  const { result, calls } = project.run('cleanup-fault.js');
  const directory = fs.readFileSync(cleanupRecord, 'utf8');
  assert.ok(path.isAbsolute(directory));
  assert.ok(directory.startsWith(os.tmpdir() + path.sep), 'fault injection only retains a temporary fixture');
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const diagnostic = JSON.parse(
    result.stderr
      .trim()
      .split(/\r?\n/)
      .findLast((line) => line.startsWith('{'))
  );
  function messages(error) {
    return [error.message, ...(error.errors || []).flatMap(messages), ...(error.cause ? messages(error.cause) : [])];
  }
  return { result, calls, diagnostic, directory, messages: messages(diagnostic).join('\n') };
}

for (const [script, step] of [
  ['pack-package.js', 'pack'],
  ['test-package.js', 'install']
]) {
  test(script + ' preserves its primary failure when temporary cleanup also fails', (t) => {
    const { result, diagnostic, directory, messages } = cleanupScenario(t, script, step);
    assert.equal(result.status, 17, messages);
    assert.equal(diagnostic.status, 17);
    assert.match(messages, /Command failed/);
    assert.ok(messages.includes(step), messages);
    assert.match(messages, /cleanup EPERM fixture fault/);
    assert.ok(messages.includes(directory), 'the retained temporary path must be reported: ' + messages);
  });
}

test('successful packing still fails when temporary cleanup fails', (t) => {
  const { result, calls, directory, messages } = cleanupScenario(t, 'pack-package.js');
  assert.notEqual(result.status, 0);
  assert.deepEqual(steps(calls), ['build', 'pack']);
  assert.doesNotMatch(messages, /Command failed/);
  assert.match(messages, /cleanup EPERM fixture fault/);
  assert.ok(messages.includes(directory), 'the retained temporary path must be reported: ' + messages);
});

for (const env of [
  { NODE_ENV: 'development', npm_config_omit: '' },
  { NODE_ENV: 'production' },
  { npm_config_omit: 'dev' }
]) {
  test('candidate audit cannot omit development dependencies under ' + JSON.stringify(env), (t) => {
    const project = fixture(t, { env, devAdvisory: true });
    const tarball = suppliedCandidate(project.dir);
    const { result, calls } = project.run('verify-candidate.js', ['--tarball', tarball]);
    assert.equal(result.status, 17, result.stdout + result.stderr);
    assert.match(result.stderr, /synthetic high development advisory/);
    assert.deepEqual(steps(calls), ['test:package', 'audit']);
    assert.equal(fs.readFileSync(tarball, 'utf8'), 'supplied fixture bytes');
  });
}

function retentionFixture(t, state = 'pair') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'template-retention-boundary-'));
  t.after(() => {
    t.mock.restoreAll();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const output = path.join(dir, 'output');
  fs.mkdirSync(output);
  const source = path.join(dir, 'source.tgz');
  const target = path.join(output, 'candidate.tgz');
  fs.writeFileSync(source, 'new verified fixture bytes');
  if (state === 'pair' || state === 'tarball') fs.writeFileSync(target, 'old candidate');
  if (state === 'pair' || state === 'sidecar') fs.writeFileSync(target + '.sha256', 'old checksum');
  return { source, target, output, retain: require('./release-tools').retainTarball };
}
for (const state of ['empty', 'tarball', 'sidecar', 'pair']) {
  test('candidate retention installs an intact pair over ' + state, (t) => {
    const { source, target, output, retain } = retentionFixture(t, state);
    const result = retain(source, target);
    const digest = crypto.createHash('sha256').update('new verified fixture bytes').digest('hex');
    assert.deepEqual(result, { tarball: target, sha256: digest });
    assert.equal(fs.readFileSync(target, 'utf8'), 'new verified fixture bytes');
    assert.equal(fs.readFileSync(target + '.sha256', 'utf8'), digest + '  candidate.tgz\n');
    assert.equal(fs.readFileSync(source, 'utf8'), 'new verified fixture bytes');
    assert.deepEqual(fs.readdirSync(output).sort(), ['candidate.tgz', 'candidate.tgz.sha256']);
  });
}

test('candidate retention rejects a non-file destination without disturbing it', (t) => {
  const { source, target, output, retain } = retentionFixture(t, 'tarball');
  fs.mkdirSync(target + '.sha256');
  fs.writeFileSync(path.join(target + '.sha256', 'keep.txt'), 'unrelated contents');
  assert.throws(() => retain(source, target), /not a regular file/);
  assert.equal(fs.readFileSync(target, 'utf8'), 'old candidate');
  assert.equal(fs.readFileSync(path.join(target + '.sha256', 'keep.txt'), 'utf8'), 'unrelated contents');
  assert.equal(fs.readdirSync(output).length, 2);
});

test('candidate retention rejects copied bytes different from the identified source', (t) => {
  const { source, target, output, retain } = retentionFixture(t);
  const copy = fs.copyFileSync;
  t.mock.method(fs, 'copyFileSync', (from, to, ...args) => {
    copy(from, to, ...args);
    fs.appendFileSync(to, 'unexpected copied bytes');
  });
  assert.throws(() => retain(source, target), /Candidate changed while preparing/);
  assert.equal(fs.readFileSync(target, 'utf8'), 'old candidate');
  assert.equal(fs.readFileSync(target + '.sha256', 'utf8'), 'old checksum');
  assert.equal(fs.readdirSync(output).length, 2);
});

test('candidate retention restores the tarball if backing up its sidecar fails', (t) => {
  const { source, target, output, retain } = retentionFixture(t);
  const rename = fs.renameSync;
  const fault = new Error('backup-sidecar fixture failure');
  t.mock.method(fs, 'renameSync', (from, to) => {
    if (from === target + '.sha256') throw fault;
    rename(from, to);
  });
  assert.throws(
    () => retain(source, target),
    (error) => error === fault
  );
  assert.equal(fs.readFileSync(target, 'utf8'), 'old candidate');
  assert.equal(fs.readFileSync(target + '.sha256', 'utf8'), 'old checksum');
  assert.equal(fs.readdirSync(output).length, 2);
});

test('candidate retention removes a partial new pair when there was no previous output', (t) => {
  const { source, target, output, retain } = retentionFixture(t, 'empty');
  const rename = fs.renameSync;
  const fault = new Error('install-sidecar fixture failure');
  t.mock.method(fs, 'renameSync', (from, to) => {
    if (to === target + '.sha256') throw fault;
    rename(from, to);
  });
  assert.throws(
    () => retain(source, target),
    (error) => error === fault
  );
  assert.deepEqual(fs.readdirSync(output), []);
  assert.equal(fs.readFileSync(source, 'utf8'), 'new verified fixture bytes');
});

test('candidate retention reports cleanup failure without invalidating the installed pair', (t) => {
  const { source, target, output, retain } = retentionFixture(t);
  const fault = new Error('retention cleanup fixture failure');
  let retainedDirectory;
  t.mock.method(fs, 'rmSync', (directory) => {
    retainedDirectory = directory;
    throw fault;
  });
  assert.throws(
    () => retain(source, target),
    (error) => error.cause === fault && error.message.includes(retainedDirectory)
  );
  assert.ok(retainedDirectory.startsWith(output + path.sep));
  assert.equal(fs.existsSync(retainedDirectory), true);
  assert.equal(fs.readFileSync(target, 'utf8'), 'new verified fixture bytes');
  assert.equal(require('./release-tools').describeTarball(target).tarball, target);
});
