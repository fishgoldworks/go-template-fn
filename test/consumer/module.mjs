import assert from 'assert';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
async function main() {
  const template = require('go-template-fn');
  const render = template.render;
  // Load the other entry points after attempting to replace the CommonJS binding.
  assert.throws(() => {
    template.render = () => 'replacement';
  }, TypeError);
  assert.throws(() => {
    render.render = () => 'replacement';
  }, TypeError);
  assert.throws(() => Object.defineProperty(template, 'render', { value: null }), TypeError);
  assert.strictEqual(require('go-template-fn/render'), render);
  const focused = await import('go-template-fn/render');
  assert.strictEqual(focused.default, render);
  assert.strictEqual(focused.render, render);
  const root = await import('go-template-fn');
  assert.strictEqual(root.default, template);
  assert.strictEqual(root.template, template);
  const focusedCompiler = await import('go-template-fn/template');
  assert.strictEqual(focusedCompiler.default, template);
  assert.strictEqual(focusedCompiler.template, template);
  assert.strictEqual(root.render, render);
  assert.strictEqual(Object.prototype.hasOwnProperty.call(root, 'throwMissing'), false);
  assert.strictEqual(root.default.render, render);
  for (const entry of ['go-template-fn/index.js', 'go-template-fn/src/template.js']) {
    const module = await import(entry);
    assert.strictEqual(module.template, template, entry + ' native compiler identity');
    assert.strictEqual(module.render, render, entry + ' native render identity');
    assert.strictEqual(Object.prototype.hasOwnProperty.call(module, 'throwMissing'), false);
  }
  // Node 8 needs the physical file, but modern resolvers only expose the extensionless entry.
  for (const name of ['template', 'render', 'throwMissing']) {
    assert.throws(() => require('go-template-fn/' + name + '.js'), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' });
    await assert.rejects(import('go-template-fn/' + name + '.js'), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' });
  }
  for (const name of ['throwMissing', 'getPlaceholderNames', 'getMissingPlaceholderNames']) {
    assert.strictEqual(template[name], undefined);
    assert.throws(() => require('go-template-fn/' + name), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' });
    await assert.rejects(import('go-template-fn/' + name), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' });
  }
  for (const entry of [
    'go-template-fn',
    'go-template-fn/src/template.js',
    'go-template-fn/dist/go-template-fn.js',
    'go-template-fn/dist/go-template-fn.min.js'
  ]) {
    const api = require(entry);
    const esm = await import(entry);
    assert.strictEqual(esm.default, api);
    assert.strictEqual(api.render('${x}/${x}', { x: 'X' }), 'X/X');
    assert.deepStrictEqual(api('${x}/${y}/${x}').placeholderNames, ['x', 'y']);
    assert.deepStrictEqual(api('${x}/${y}').findMissingNames({ x: null }), ['y']);
    assert.strictEqual(api.render('${ x }', {}, { resolveMissing: (_name, placeholder) => placeholder }), '${ x }');
    assert.throws(
      () => api.render('${x}', {}, { requiredNames: 'all' }),
      (e) => e.code === 'ERR_TEMPLATE_MISSING_VALUE' && e.placeholderName === 'x'
    );
    assert.deepStrictEqual(api.render('${x}', { x: 7 }, { outputMode: 'fragments' }), [7]);
  }
  console.log('Installed default/named ESM imports passed on ' + process.version);
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
