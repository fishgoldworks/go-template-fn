import assert from 'assert';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
async function main() {
  const template = require('go-template-fn');
  const helpers = [['render', template.render]];
  // Exercise a cached CommonJS entry and entries first loaded after reassignment.
  assert.strictEqual(require('go-template-fn/render'), template.render);
  const replacement = () => 'replacement';
  try {
    for (const [name] of helpers) template[name] = replacement;
    for (const [name, helper] of helpers) {
      const entry = 'go-template-fn/' + name;
      const esm = await import(entry);
      assert.strictEqual(require(entry), helper, entry + ' CommonJS identity');
      assert.strictEqual(esm.default, helper, entry + ' ESM default identity');
      assert.strictEqual(esm[name], helper, entry + ' ESM named identity');
    }
    const root = await import('go-template-fn');
    assert.strictEqual(root.default, template);
    for (const [name, helper] of helpers) {
      assert.strictEqual(root[name], helper, name + ' root ESM identity');
      assert.strictEqual(root.default[name], replacement, name + ' writable attached property');
    }
  } finally {
    for (const [name, helper] of helpers) template[name] = helper;
  }
  // Node 8 needs the physical file, but modern resolvers only expose the extensionless entry.
  assert.throws(() => require('go-template-fn/render.js'), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' });
  await assert.rejects(import('go-template-fn/render.js'), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' });
  for (const name of ['getPlaceholderNames', 'getMissingPlaceholderNames']) {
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
    assert.deepStrictEqual(api('${x}/${y}').missingNames({ x: null }), ['y']);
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
