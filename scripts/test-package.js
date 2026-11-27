'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { root, metadata, run, runNpm, describeTarball, cleanupTemporary } = require('./release-tools');

function verifyPackage(tarball, { browser = false } = {}) {
  // A supplied/default candidate must exist before any npm process is started.
  const candidate = describeTarball(tarball);
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'template-consumer-'));
  let failure;
  try {
    fs.writeFileSync(
      path.join(temporary, 'package.json'),
      JSON.stringify({ name: 'template-consumer', version: '0.0.0', private: true })
    );
    runNpm(['install', '--offline', '--ignore-scripts', '--omit=dev', '--no-audit', '--no-fund', candidate.tarball], {
      cwd: temporary,
      stdio: 'inherit'
    });
    const installed = path.join(temporary, 'node_modules', metadata.name);
    const pkg = JSON.parse(fs.readFileSync(path.join(installed, 'package.json'), 'utf8'));
    require('./package-contract')(installed, root);
    require('./lib/check-library-readme.cjs').checkPackage(installed);
    require('./artifact-contract')(installed);
    require('./documentation-contract')(
      fs.readFileSync(path.join(installed, 'README.md'), 'utf8'),
      fs.readFileSync(path.join(installed, 'docs/API.md'), 'utf8'),
      installed
    );
    run(process.execPath, ['--test', path.join(root, 'test/readme-examples.test.js')], {
      cwd: root,
      stdio: 'inherit',
      timeout: 60000,
      env: { ...process.env, TEMPLATE_DOCS_ROOT: installed }
    });
    const runtime = process.env.TEMPLATE_RUNTIME_NODE || process.execPath;
    const esmRuntime = process.env.TEMPLATE_ESM_NODE || process.execPath;
    run(runtime, [path.join(root, 'test/consumer/commonjs.js'), installed], {
      cwd: temporary,
      stdio: 'inherit',
      timeout: 60000
    });
    for (const field of ['get', 'enumerable']) {
      run(runtime, [path.join(root, 'test/consumer/inherited-descriptor.js'), installed, field], {
        cwd: temporary,
        stdio: 'inherit',
        timeout: 30000
      });
    }
    fs.copyFileSync(path.join(root, 'test/consumer/subpaths.js'), path.join(temporary, 'subpaths.js'));
    run(runtime, [path.join(temporary, 'subpaths.js')], { cwd: temporary, stdio: 'inherit', timeout: 30000 });
    fs.copyFileSync(path.join(root, 'test/consumer/module.mjs'), path.join(temporary, 'consumer.mjs'));
    run(esmRuntime, [path.join(temporary, 'consumer.mjs')], { cwd: temporary, stdio: 'inherit', timeout: 30000 });
    run(process.execPath, [path.join(root, 'scripts/test-types.js'), '--package', installed], {
      cwd: root,
      stdio: 'inherit',
      timeout: 120000
    });
    // Compile against installed declarations, then execute the emitted imports.
    for (const [input, output, options, executable] of [
      [
        'test/consumer/commonjs.ts',
        'commonjs.js',
        { target: 'ES2017', module: 'CommonJS', moduleResolution: 'Node', esModuleInterop: true },
        runtime
      ],
      [
        'test/types/named-imports.mts',
        'named-imports.mjs',
        { target: 'ES2020', module: 'NodeNext', moduleResolution: 'NodeNext' },
        esmRuntime
      ]
    ]) {
      const filename = path.basename(input);
      fs.copyFileSync(path.join(root, input), path.join(temporary, filename));
      fs.writeFileSync(
        path.join(temporary, 'tsconfig.json'),
        JSON.stringify({
          compilerOptions: { strict: true, types: [], exactOptionalPropertyTypes: true, outDir: 'out', ...options },
          files: [filename]
        })
      );
      run(process.execPath, [require.resolve('typescript/bin/tsc'), '-p', path.join(temporary, 'tsconfig.json')], {
        cwd: temporary,
        stdio: 'inherit',
        timeout: 60000
      });
      run(executable, [path.join(temporary, 'out', output)], { cwd: temporary, stdio: 'inherit', timeout: 30000 });
    }
    run(process.execPath, ['--test', path.join(root, 'test/optional-capabilities.test.js')], {
      cwd: root,
      stdio: 'inherit',
      timeout: 60000,
      env: { ...process.env, TEMPLATE_CAPABILITIES_ROOT: installed }
    });
    const capabilityConsumer = path.join(temporary, 'native-capabilities.mjs');
    fs.copyFileSync(path.join(root, 'test/consumer/native-capabilities.mjs'), capabilityConsumer);
    fs.writeFileSync(
      path.join(temporary, 'native-capabilities-setup.cjs'),
      'require(' + JSON.stringify(path.join(root, 'test/consumer/native-capabilities-preload.js')) + ');\n'
    );
    for (const scenario of require('../test/helpers/native-capabilities').scenarios) {
      const output = run(esmRuntime, [capabilityConsumer], {
        cwd: temporary,
        timeout: 10000,
        env: { ...process.env, TEMPLATE_CAPABILITY_SCENARIO: scenario.name, TEMPLATE_CAPABILITIES_ROOT: installed }
      });
      assert.ok(output.includes('CAPABILITIES_OK ' + scenario.name), 'ESM capability consumer did not execute');
    }
    console.log(
      'Installed ESM capability scenarios passed (' +
        require('../test/helpers/native-capabilities').scenarios.length +
        ')'
    );
    if (browser)
      run(process.env.PYTHON || 'python', [path.join(root, 'scripts/test-browser.py')], {
        cwd: root,
        stdio: 'inherit',
        timeout: 180000,
        env: { ...process.env, TEMPLATE_PACKAGE_ROOT: installed, TEMPLATE_NODE: process.execPath }
      });
    assert.equal(describeTarball(candidate.tarball).sha256, candidate.sha256, 'Tarball changed during consumer checks');
    console.log('Verified installed ' + pkg.name + '@' + pkg.version + '\nSHA-256: ' + candidate.sha256);
    return candidate;
  } catch (error) {
    failure = error;
    throw error;
  } finally {
    cleanupTemporary(temporary, failure);
  }
}
module.exports = verifyPackage;
if (require.main === module) {
  const { values } = parseArgs({ options: { tarball: { type: 'string' }, browser: { type: 'boolean' } } });
  try {
    verifyPackage(values.tarball, { browser: values.browser });
  } catch (error) {
    console.error(error);
    process.exitCode = error.status || 1;
  }
}
