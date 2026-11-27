'use strict';
// Copied into the clean consumer to exercise package-name resolution on Node 8+.
var assert = require('assert');
var template = require('go-template-fn');
Object.keys(template).forEach(function (name) {
  var helper = require('go-template-fn/' + name);
  assert.strictEqual(helper, template[name]);
  assert.strictEqual(helper[name], helper);
});
assert.strictEqual(require('go-template-fn/render')('${x}', { x: 'value' }), 'value');
assert.strictEqual(require('go-template-fn/index'), template);
assert.strictEqual(require('go-template-fn/index.js'), template);
assert.strictEqual(require('go-template-fn/src/template'), template);
assert.strictEqual(require('go-template-fn/src/template.js'), template);
assert.strictEqual(require('go-template-fn/dist/go-template-fn'), require('go-template-fn/dist/go-template-fn.js'));
assert.strictEqual(
  require('go-template-fn/dist/go-template-fn.min'),
  require('go-template-fn/dist/go-template-fn.min.js')
);
console.log('Installed CommonJS package-name subpaths passed on ' + process.version);
