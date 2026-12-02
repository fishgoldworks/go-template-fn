'use strict';
// Copied into the clean consumer to exercise package-name resolution on Node 8+.
var assert = require('assert');
var template = require('go-template-fn');
var render = template.render;
assert.strictEqual(require('go-template-fn/template'), template);
assert.strictEqual(template.template, template);
assert.strictEqual(Object.prototype.hasOwnProperty.call(template, 'throwMissing'), false);
assert.throws(function () {
  template.render = function () {};
}, TypeError);
assert.throws(function () {
  render.render = function () {};
}, TypeError);
['go-template-fn/throwMissing', 'go-template-fn/throwMissing.js'].forEach(function (entry) {
  assert.throws(
    function () {
      require(entry);
    },
    function (error) {
      return error.code === 'MODULE_NOT_FOUND' || error.code === 'ERR_PACKAGE_PATH_NOT_EXPORTED';
    }
  );
});
Object.keys(template).forEach(function (name) {
  var helper = require('go-template-fn/' + name);
  assert.strictEqual(helper, template[name]);
  assert.strictEqual(helper[name], helper);
});
assert.strictEqual(require('go-template-fn/render')('${x}', { x: 'value' }), 'value');
assert.throws(
  function () {
    render('${unit}', {}, { requiredNames: 'all' });
  },
  function (error) {
    return error.code === 'ERR_TEMPLATE_MISSING_VALUE' && error.placeholderName === 'unit';
  }
);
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
