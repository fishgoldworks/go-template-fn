'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const independentTestEnv = require('./independent-test-env');
const root = path.resolve(__dirname, '..');
const metadata = require('../package.json');
const defaultTarball = path.join(root, 'artifacts', metadata.name + '-' + metadata.version + '.tgz');

function run(command, args, options = {}) {
  // Repository commands start independent processes, including fresh node:test runners.
  // Keep caller overrides, but do not leak Node's private parent-runner marker.
  const env = independentTestEnv(options.env ?? process.env);
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    ...options,
    env
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const error = new Error(
      'Command failed: ' + command + ' ' + args.join(' ') + '\n' + (result.stdout || '') + (result.stderr || '')
    );
    error.status = result.status || 1;
    throw error;
  }
  return result.stdout;
}
function runNpm(args, options = {}) {
  const candidates = [
    process.env.npm_execpath,
    path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js'),
    path.resolve(path.dirname(process.execPath), '../lib/node_modules/npm/bin/npm-cli.js')
  ];
  const cli = candidates.find((file) => file && /npm-cli\.js$/.test(file) && fs.existsSync(file));
  if (!cli) throw Error('npm CLI not found. Run using npm run.');
  return run(process.execPath, [cli, ...args], options);
}
function describeTarball(file = defaultTarball) {
  const tarball = path.resolve(file);
  if (!fs.existsSync(tarball) || !fs.statSync(tarball).isFile()) throw Error('Tarball does not exist: ' + tarball);
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(tarball)).digest('hex');
  if (fs.existsSync(tarball + '.sha256')) {
    const expected = fs
      .readFileSync(tarball + '.sha256', 'utf8')
      .trim()
      .split(/\s+/)[0];
    if (expected !== sha256) throw Error('Tarball SHA-256 mismatch: ' + tarball);
  }
  return { tarball, sha256 };
}
function recordDigest(file) {
  const tarball = path.resolve(file);
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(tarball)).digest('hex');
  fs.writeFileSync(tarball + '.sha256', sha256 + '  ' + path.basename(tarball) + '\n');
  return { tarball, sha256 };
}
// Retain the candidate and its sidecar as a recoverable pair. Preparation never
// touches existing output; ordinary installation failures restore previous files.
// This is not a concurrent-writer lock or a crash-atomic two-file transaction.
function retainTarball(source, destination) {
  const candidate = describeTarball(source);
  const tarball = path.resolve(destination);
  const directory = path.dirname(tarball);
  const names = [path.basename(tarball), path.basename(tarball) + '.sha256'];
  fs.mkdirSync(directory, { recursive: true });
  const temporary = fs.mkdtempSync(path.join(directory, '.retain-'));
  const previous = path.join(temporary, 'previous');
  const backedUp = [];
  const installed = [];
  let failure;
  let keepRecovery = false;
  try {
    fs.mkdirSync(previous);
    for (const name of names) {
      const entry = fs.lstatSync(path.join(directory, name), { throwIfNoEntry: false });
      if (entry && !entry.isFile()) {
        throw Error('Candidate destination is not a regular file: ' + path.join(directory, name));
      }
    }
    const preparedFile = path.join(temporary, names[0]);
    fs.copyFileSync(candidate.tarball, preparedFile);
    const prepared = recordDigest(preparedFile);
    if (prepared.sha256 !== candidate.sha256) throw Error('Candidate changed while preparing retained output');
    for (const name of names) {
      const file = path.join(directory, name);
      if (fs.existsSync(file)) {
        fs.renameSync(file, path.join(previous, name));
        backedUp.push(name);
      }
    }
    for (const name of names) {
      fs.renameSync(path.join(temporary, name), path.join(directory, name));
      installed.push(name);
    }
    return { tarball, sha256: candidate.sha256 };
  } catch (error) {
    failure = error;
    const rollbackErrors = [];
    for (const name of installed.reverse()) {
      try {
        fs.unlinkSync(path.join(directory, name));
      } catch (rollbackError) {
        rollbackErrors.push(rollbackError);
      }
    }
    for (const name of backedUp.reverse()) {
      try {
        fs.renameSync(path.join(previous, name), path.join(directory, name));
      } catch (rollbackError) {
        rollbackErrors.push(rollbackError);
      }
    }
    if (rollbackErrors.length) {
      keepRecovery = true;
      failure = new AggregateError(
        [error, ...rollbackErrors],
        'Candidate retention failed; rollback failed; recovery files retained at ' + temporary,
        { cause: error }
      );
      failure.status = error.status || 1;
    }
    throw failure;
  } finally {
    if (!keepRecovery) cleanupTemporary(temporary, failure);
  }
}
function cleanupTemporary(directory, failure) {
  try {
    fs.rmSync(directory, { recursive: true, force: true });
  } catch (cleanupError) {
    const message = 'Temporary cleanup failed at ' + directory + ': ' + cleanupError.message;
    const error = failure
      ? new AggregateError([failure, cleanupError], failure.message + '; ' + message, { cause: failure })
      : new Error(message, { cause: cleanupError });
    error.status = (failure && failure.status) || 1;
    throw error;
  }
}
module.exports = {
  root,
  metadata,
  defaultTarball,
  run,
  runNpm,
  describeTarball,
  recordDigest,
  retainTarball,
  cleanupTemporary
};
