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
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const metadata = require('../package.json');
const filename = metadata.name + '-' + metadata.version + '.tgz';
const npmCli = [
  process.env.npm_execpath,
  path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js'),
  path.resolve(path.dirname(process.execPath), '../lib/node_modules/npm/bin/npm-cli.js')
].find((file) => file && /npm-cli\.js$/.test(file) && fs.existsSync(file));
assert.ok(npmCli, 'real npm CLI required');

function fixture(t, scripts) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'template-npm-config-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'scripts'));
  for (const file of ['verify-release.js', 'verify-candidate.js', 'release-tools.js', 'independent-test-env.js']) {
    fs.copyFileSync(path.join(root, 'scripts', file), path.join(dir, 'scripts', file));
  }
  const pkg = { name: metadata.name, version: metadata.version, private: true, scripts, files: ['dist'] };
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
    const child = spawn(process.execPath, [path.join(project.dir, 'scripts', script), ...args], {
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

for (const mode of ['normal', 'environment', 'npmrc', 'successful-gate']) {
  test('real npm lifecycle: ' + mode, async (t) => {
    const project = fixture(t, {
      prepack: 'node leaf.cjs prepack',
      build: 'node leaf.cjs build',
      'verify:candidate': 'node leaf.cjs candidate'
    });
    const { dir, env } = project;
    env.npm_config_offline = 'true';
    if (mode === 'environment' || mode === 'successful-gate') env.npm_config_ignore_scripts = 'true';
    if (mode === 'npmrc') fs.writeFileSync(path.join(dir, '.npmrc'), 'ignore-scripts=true\n');
    fs.mkdirSync(path.join(dir, 'dist'));
    for (const file of ['go-template-fn.js', 'go-template-fn.min.js', 'go-template-fn.min.js.map']) {
      fs.writeFileSync(path.join(dir, 'dist', file), 'stable fixture distribution');
    }
    fs.writeFileSync(
      path.join(dir, 'leaf.cjs'),
      `
      const fs = require('node:fs');
      const step = process.argv[2];
      fs.appendFileSync('steps.txt', step + '\\n');
      if (step === 'prepack' && ${mode !== 'successful-gate'}) {
        console.error('deliberate prepack gate failure'); process.exit(17);
      }
    `
    );
    saveProject(project);
    const result = await execute(project, 'verify-release.js');
    const calls = fs.readFileSync(path.join(dir, 'steps.txt'), 'utf8').trim().split('\n');
    if (mode === 'successful-gate') {
      assert.equal(result.status, 0, result.stdout + result.stderr);
      assert.deepEqual(calls, ['prepack', 'build', 'candidate']);
      assert.ok(fs.existsSync(path.join(dir, 'artifacts', filename + '.sha256')));
    } else {
      assert.equal(result.status, 17, result.stdout + result.stderr);
      assert.match(result.stderr, /deliberate prepack gate failure/);
      assert.deepEqual(calls, ['prepack']);
      assert.equal(fs.existsSync(path.join(dir, 'artifacts', filename)), false);
    }
  });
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
