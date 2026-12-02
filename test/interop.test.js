'use strict';
const { it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
function assertApi(template) {
  assert.equal(template.render('${x}', { x: 'X' }), 'X');
  assert.deepEqual(Array.from(template('${x}${y}${x}').placeholderNames), ['x', 'y']);
  assert.deepEqual(Array.from(template('${x}${y}').findMissingNames({ x: undefined })), ['y']);
  assert.equal(template('${ x }', { resolveMissing: (_name, placeholder) => placeholder })({}), '${ x }');
  assert.throws(
    () => template('${x}', { requiredNames: 'all' })({}),
    (e) => e.code === 'ERR_TEMPLATE_MISSING_VALUE' && e.placeholderName === 'x'
  );
}

it('supports native ESM default import of the package entry', async function () {
  const { default: template } = await import(pathToFileURL(path.join(__dirname, '../index.js')));
  assert.equal(template('${x}/${x}')({ x: 'X' }), 'X/X');
  assertApi(template);
});
for (const file of ['go-template-fn.js', 'go-template-fn.min.js']) {
  const source = fs.readFileSync(path.join(__dirname, '../package/dist', file), 'utf8');
  it(file + ' exposes goTemplateFn and preserves the page template global', function () {
    const pageTemplate = {};
    const scope = { template: pageTemplate };
    vm.runInNewContext(source, scope, { timeout: 1000 });
    assert.equal(scope.template, pageTemplate);

    const template = scope.goTemplateFn;
    const { render } = template;
    assert.equal(template.template, template);
    assert.equal(template('${x}')({ x: 'X' }), 'X');
    assert.equal(render('${x}', { x: 'X' }), 'X');
  });
  it(file + ' supports AMD', function () {
    let result;
    function define(dependencies, factory) {
      assert.deepEqual(Array.from(dependencies), []);
      result = factory();
    }
    define.amd = {};
    vm.runInNewContext(source, { define }, { timeout: 1000 });
    assert.equal(result('${x}/${x}')({ x: 'X' }), 'X/X');
    assertApi(result);
    assert.deepEqual(Array.from(result('${x}', { outputMode: 'fragments' })({ x: 7 })), [7]);
  });
  it(file + ' supports exports-only UMD hosts', function () {
    const hostTemplate = {};
    const exports = { template: hostTemplate };
    vm.runInNewContext(source, { exports }, { timeout: 1000 });
    assert.equal(exports.template, hostTemplate);
    const template = exports.goTemplateFn;
    assert.equal(template.template, template);
    assert.equal(template('${x}')({ x: 'X' }), 'X');
    assertApi(template);
  });
}

it('ignores inherited dictionary indices in an isolated realm', function () {
  const source = fs.readFileSync(path.join(__dirname, '../src/template.js'), 'utf8');
  const result = vm.runInNewContext(
    source +
      `
        Object.defineProperty(Object.prototype, "polluted", { value: 0, configurable: true });
        [module.exports("literal")({polluted:"bad"}),
         module.exports("L\u0024{polluted}R")({}),
         module.exports("L\u0024{polluted}R")({polluted:"X"})];
    `,
    { module: { exports: {} } },
    { timeout: 1000 }
  );
  assert.deepEqual(Array.from(result), ['literal', 'LR', 'LXR']);
});
