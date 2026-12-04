'use strict';
// Separate integration probes: these run real npm in disposable, dependency-free
// fixtures. Do not add them to verify:checks, whose contract forbids inner packing.
// The audit server is local and synthetic; it is not a live dependency audit.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const zlib = require('node:zlib');
const { spawn, spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const metadata = require('../package.json');
const filename = metadata.name + '-' + metadata.version + '.tgz';
const npmCli = [
  process.env.npm_execpath,
  path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js'),
  path.resolve(path.dirname(process.execPath), '../lib/node_modules/npm/bin/npm-cli.js')
].find((file) => file && /npm-cli\.js$/.test(file) && fs.existsSync(file));
assert.ok(npmCli, 'real npm CLI required');

test('CI intake verifies the exact archive and rejects absent, bad or ambiguous checksum records', (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'template-ci-candidate-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const name = 'candidate with spaces.tgz';
  const archive = path.join(directory, name);
  const contents = 'candidate file bytes';
  fs.writeFileSync(archive, contents);
  const digest = require('node:crypto').createHash('sha256').update(contents).digest('hex');
  const run = () =>
    spawnSync(process.execPath, [path.join(root, 'scripts/check-ci-candidate.js'), directory], { encoding: 'utf8' });

  const missing = run();
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /matching candidate SHA-256 record/);

  for (const record of [digest, '0'.repeat(64) + '  ' + name + '\n', digest + '  other.tgz\n']) {
    fs.writeFileSync(archive + '.sha256', record);
    const invalid = run();

    assert.notEqual(invalid.status, 0);
    assert.match(invalid.stderr, /Malformed or mismatched candidate SHA-256 record/);
  }

  fs.writeFileSync(archive + '.sha256', digest + '  ' + name + '\n');
  const valid = run();
  assert.equal(valid.status, 0, valid.stderr);
  assert.equal(valid.stdout.trim(), archive);
  fs.writeFileSync(path.join(directory, 'second.tgz'), contents);
  const ambiguous = run();
  assert.notEqual(ambiguous.status, 0);
  assert.match(ambiguous.stderr, /exactly one release-candidate archive/);
});

function fixture(t, scripts) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'template-npm-config-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'scripts'));
  for (const file of [
    'verify-release.js',
    'verify-candidate.js',
    'release-tools.js',
    'independent-test-env.js',
    'root-package-guard.js'
  ]) {
    fs.copyFileSync(path.join(root, 'scripts', file), path.join(dir, 'scripts', file));
  }
  const pkg = { name: metadata.name, version: metadata.version, private: true, scripts };
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^npm_config_/i.test(key)));
  delete env.NODE_ENV;
  Object.assign(env, {
    npm_execpath: npmCli,
    npm_config_cache: path.join(dir, 'cache'),
    npm_config_userconfig: path.join(dir, 'user.npmrc'),
    npm_config_globalconfig: path.join(dir, 'global.npmrc'),
    npm_config_fetch_retries: '0',
    npm_config_fetch_timeout: '5000'
  });
  fs.writeFileSync(env.npm_config_userconfig, '');
  fs.writeFileSync(env.npm_config_globalconfig, '');
  return { dir, pkg, env };
}
function saveProject(project, packages = {}) {
  const { dir, pkg } = project;
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(pkg));
  fs.writeFileSync(
    path.join(dir, 'package-lock.json'),
    JSON.stringify({
      name: pkg.name,
      version: pkg.version,
      lockfileVersion: 3,
      requires: true,
      packages: { '': { name: pkg.name, version: pkg.version, devDependencies: pkg.devDependencies }, ...packages }
    })
  );
}
function execute(project, script, args = []) {
  return new Promise((resolve, reject) => {
    const executable = path.isAbsolute(script) ? script : path.join(project.dir, 'scripts', script);
    const child = spawn(process.execPath, [executable, ...args], {
      cwd: project.dir,
      env: project.env,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let stdout = '',
      stderr = '',
      timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, 20000);
    child.stdout.on('data', (data) => {
      stdout += data;
    });
    child.stderr.on('data', (data) => {
      stderr += data;
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (status, signal) => {
      clearTimeout(timer);
      if (timedOut || signal) reject(new Error('npm probe did not complete: ' + signal + '\n' + stderr));
      else resolve({ status, stdout, stderr });
    });
  });
}

function ignoreScriptsSetting(project, mode) {
  project.env.npm_config_offline = 'true';
  if (mode === 'environment') project.env.npm_config_ignore_scripts = 'true';
  if (mode === 'npmrc') fs.writeFileSync(path.join(project.dir, '.npmrc'), 'ignore-scripts=true\n');
}

for (const mode of ['normal', 'environment', 'npmrc']) {
  for (const successfulGate of [false, true]) {
    test('real npm generated-package release: ' + mode + ', checks pass=' + successfulGate, async (t) => {
      const project = fixture(t, {
        prepack: 'node scripts/root-package-guard.js',
        prepublishOnly: 'node scripts/root-package-guard.js',
        build: 'node leaf.cjs build',
        'verify:checks': 'node leaf.cjs checks',
        'verify:candidate': 'node leaf.cjs candidate'
      });
      const { dir } = project;
      ignoreScriptsSetting(project, mode);
      fs.writeFileSync(
        path.join(dir, 'leaf.cjs'),
        `
      const fs = require('node:fs');
      const step = process.argv[2];
      fs.appendFileSync('steps.txt', step + '\\n');
      if (step === 'build') {
        fs.mkdirSync('package/dist', {recursive:true});
        fs.writeFileSync('package/index.js', 'module.exports = 1;\\n');
        fs.writeFileSync('package/index.d.ts', 'declare const value: 1; export = value;\\n');
        fs.writeFileSync('package/dist/fixture.js', 'stable fixture distribution');
        fs.writeFileSync('package/package.json', JSON.stringify({name:${JSON.stringify(metadata.name)}, version:${JSON.stringify(metadata.version)}, files:['index.js','index.d.ts','dist']}));
      }
      if (step === 'checks' && ${!successfulGate}) {
        console.error('deliberate source check failure'); process.exit(17);
      }
    `
      );
      saveProject(project);
      const result = await execute(project, 'verify-release.js');
      const calls = fs.readFileSync(path.join(dir, 'steps.txt'), 'utf8').trim().split('\n');
      if (successfulGate) {
        assert.equal(result.status, 0, result.stdout + result.stderr);
        assert.deepEqual(calls, ['build', 'checks', 'build', 'candidate']);
        assert.ok(fs.existsSync(path.join(dir, 'artifacts', filename + '.sha256')));
        assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'package/package.json'))).scripts, undefined);
      } else {
        assert.equal(result.status, 17, result.stdout + result.stderr);
        assert.match(result.stderr, /deliberate source check failure/);
        assert.deepEqual(calls, ['build', 'checks']);
        assert.equal(fs.existsSync(path.join(dir, 'artifacts', filename)), false);
      }
    });
  }
}

for (const hook of ['prepack', 'prepublishOnly']) {
  for (const mode of ['normal', 'environment', 'npmrc']) {
    test('real npm rejects the private root through ' + hook + ': ' + mode, async (t) => {
      assert.equal(metadata.private, true);
      assert.equal(metadata.scripts[hook], 'node scripts/root-package-guard.js');
      const project = fixture(t, { [hook]: metadata.scripts[hook] });
      ignoreScriptsSetting(project, mode);
      saveProject(project);
      const args =
        hook === 'prepack'
          ? ['pack', '--ignore-scripts=false', '--pack-destination', project.dir]
          : ['run', 'prepublishOnly'];
      const result = await execute(project, npmCli, args);
      assert.notEqual(result.status, 0, result.stdout + result.stderr);
      assert.match(result.stderr, /private development root cannot be packed or published/);
      assert.equal(
        fs.readdirSync(project.dir).some((name) => name.endsWith('.tgz')),
        false
      );
    });
  }
}

for (const mode of ['normal', 'production', 'omit-dev', 'npmrc', 'clean']) {
  test('real npm audit includes development dependencies: ' + mode, async (t) => {
    const project = fixture(t, { 'test:package': 'node consumer.cjs' });
    const { dir, env, pkg } = project;
    pkg.devDependencies = { 'a06b-fixture-risk': '1.0.0' };
    saveProject(project, {
      'node_modules/a06b-fixture-risk': { version: '1.0.0', dev: true, resolved: 'https://example.invalid/fixture.tgz' }
    });
    fs.writeFileSync(path.join(dir, 'consumer.cjs'), "console.log('controlled consumer check');\n");
    const candidate = path.join(dir, 'candidate.tgz');
    fs.writeFileSync(candidate, 'unchanged candidate fixture');
    if (mode === 'production') env.NODE_ENV = 'production';
    if (mode === 'omit-dev' || mode === 'clean') env.npm_config_omit = 'dev';
    if (mode === 'npmrc') fs.writeFileSync(path.join(dir, '.npmrc'), 'omit=dev\n');
    const requests = [];
    const server = http.createServer(async (request, response) => {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const raw = Buffer.concat(chunks);
      const body = (request.headers['content-encoding'] === 'gzip' ? zlib.gunzipSync(raw) : raw).toString();
      requests.push({ url: request.url, body });
      response.setHeader('content-type', 'application/json');
      if (request.url === '/-/npm/v1/security/advisories/bulk') {
        response.end(
          JSON.stringify(
            mode === 'clean'
              ? {}
              : {
                  'a06b-fixture-risk': [
                    {
                      id: 987654,
                      url: 'https://example.invalid/a06b-fixture',
                      title: 'Synthetic local audit fixture',
                      severity: 'high',
                      vulnerable_versions: '<2.0.0',
                      cwe: [],
                      cvss: { score: 7.5, vectorString: null }
                    }
                  ]
                }
          )
        );
      } else if (request.url === '/a06b-fixture-risk') {
        response.end(
          JSON.stringify({
            name: 'a06b-fixture-risk',
            'dist-tags': { latest: '2.0.0' },
            versions: {
              '1.0.0': { name: 'a06b-fixture-risk', version: '1.0.0' },
              '2.0.0': { name: 'a06b-fixture-risk', version: '2.0.0' }
            }
          })
        );
      } else {
        response.statusCode = 404;
        response.end('{}');
      }
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    env.npm_config_registry = 'http://127.0.0.1:' + server.address().port;
    let result;
    try {
      result = await execute(project, 'verify-candidate.js', ['--tarball', candidate]);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
    assert.equal(result.status, mode === 'clean' ? 0 : 1, result.stdout + result.stderr);
    const bulk = requests.find((request) => request.url === '/-/npm/v1/security/advisories/bulk');
    assert.ok(bulk, 'the real audit must not exclude the only development dependency');
    assert.deepEqual(JSON.parse(bulk.body), { 'a06b-fixture-risk': ['1.0.0'] });
    if (mode !== 'clean') assert.match(result.stdout, /Synthetic local audit fixture/);
    assert.equal(fs.readFileSync(candidate, 'utf8'), 'unchanged candidate fixture');
  });
}
