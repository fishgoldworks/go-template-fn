const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const capabilities = require('./helpers/native-capabilities');
const { spawnSync } = require('node:child_process');
const independentTestEnv = require('../scripts/independent-test-env');
const root = path.resolve(process.env.TEMPLATE_CAPABILITIES_ROOT || path.join(__dirname, '..'));
const packageRoot = process.env.TEMPLATE_CAPABILITIES_ROOT ? root : path.join(root, 'package');
const helper = fs.readFileSync(path.join(__dirname, 'helpers/native-capabilities.js'), 'utf8');

function fresh(entry, mode, scenario, transform = (code) => code) {
  const context = vm.createContext({}, { codeGeneration: { strings: false, wasm: false } });
  vm.runInContext(helper, context);
  context.scenario = scenario;
  vm.runInContext('var fixture = templateCapabilities.prepare(this, scenario);', context);
  if (mode === 'commonjs') {
    context.module = { exports: {} };
    context.exports = context.module.exports;
    const modules = {};
    context.require = (name) => {
      assert.equal(name, './src/template');
      if (!modules.source) {
        const parent = context.module;
        context.module = { exports: {} };
        vm.runInContext(transform(fs.readFileSync(path.join(root, 'src/template.js'), 'utf8')), context);
        modules.source = context.module.exports;
        context.module = parent;
      }
      return modules.source;
    };
  } else if (mode === 'worker-global') {
    context.self = context;
  } else if (mode === 'amd') {
    context.define = (deps, factory) => {
      assert.equal(deps.length, 0);
      context.result = factory();
    };
    context.define.amd = {};
  } else if (mode === 'exports-only') context.exports = {};
  vm.runInContext(
    transform(fs.readFileSync(path.join(entry.startsWith('dist/') ? packageRoot : root, entry), 'utf8')),
    context,
    {
      filename: entry,
      timeout: 1000
    }
  );
  context.result =
    mode === 'commonjs'
      ? context.module.exports
      : mode === 'exports-only'
        ? context.exports.goTemplateFn
        : mode === 'amd'
          ? context.result
          : context.goTemplateFn;
  vm.runInContext('templateCapabilities.verify(result, fixture);', context, { timeout: 1000 });
}
for (const scenario of capabilities.scenarios) {
  for (const entry of ['src/template.js', 'index.js', 'dist/go-template-fn.js', 'dist/go-template-fn.min.js']) {
    for (const mode of entry.startsWith('dist/')
      ? ['commonjs', 'global', 'worker-global', 'amd', 'exports-only']
      : ['commonjs']) {
      test(scenario.name + ': ' + entry + ' ' + mode, () => fresh(entry, mode, scenario.name));
    }
  }
}
test('absence checks reject eager and deferred optional-native dependencies', () => {
  assert.throws(
    () => fresh('src/template.js', 'commonjs', 'without-Map', (code) => 'new Map();\n' + code),
    /Map is not defined/
  );
  assert.throws(
    () =>
      fresh('src/template.js', 'commonjs', 'without-Symbol', (code) =>
        code.replace(
          'function render(strTemplate, values, options) {',
          'function render(strTemplate, values, options) { Symbol.iterator;'
        )
      ),
    /Symbol is not defined/
  );
  assert.throws(
    () =>
      fresh('src/template.js', 'commonjs', 'without-Reflect.get', (code) =>
        code.replace('function findMissingNames(values) {', 'function findMissingNames(values) { Reflect.get({}, "x");')
      ),
    /Reflect.get is not a function/
  );
});

for (const scenario of capabilities.scenarios) {
  test('actual CommonJS loader: ' + scenario.name, () => {
    const result = spawnSync(
      process.env.TEMPLATE_RUNTIME_NODE || process.execPath,
      [path.join(__dirname, 'consumer/native-capabilities.js'), packageRoot, scenario.name],
      {
        encoding: 'utf8',
        env: independentTestEnv(),
        timeout: 10000
      }
    );
    assert.equal(result.status, 0, result.stderr || result.error?.message);
    assert.ok(result.stdout.includes('CAPABILITIES_OK ' + scenario.name));
  });
}
