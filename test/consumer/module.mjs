import assert from 'assert';
import template, { render, getPlaceholderNames, getMissingPlaceholderNames } from 'go-template-fn';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
assert.strictEqual(template, require('go-template-fn'));
assert.strictEqual(render, template.render);
assert.strictEqual(getPlaceholderNames, template.getPlaceholderNames);
assert.strictEqual(getMissingPlaceholderNames, template.getMissingPlaceholderNames);
async function main() {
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
    assert.deepStrictEqual(api.getPlaceholderNames('${x}/${y}/${x}'), ['x', 'y']);
    assert.deepStrictEqual(api.getMissingPlaceholderNames('${x}/${y}', { x: null }), ['y']);
    assert.strictEqual(api.render('${ x }', {}, { missing: 'preserve' }), '${ x }');
    assert.throws(
      () => api.render('${x}', {}, { missing: 'throw' }),
      (e) => e.code === 'ERR_TEMPLATE_MISSING_VALUE' && e.placeholderName === 'x'
    );
    assert.deepStrictEqual(api.render('${x}', { x: 7 }, { returnAsFragments: true }), [7]);
  }
  console.log('Installed default/named ESM imports passed on ' + process.version);
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
