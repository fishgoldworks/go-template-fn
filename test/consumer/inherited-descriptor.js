'use strict';
// Fresh CommonJS process for each inherited descriptor field. Keep Node 8 syntax.
var assert = require('assert');
var path = require('path');
var root = process.argv[2];
var field = process.argv[3];
var files = ['src/template.js', 'dist/go-template-fn.js', 'dist/go-template-fn.min.js'];

Object.defineProperty(Object.prototype, field, {
  configurable: true,
  value: field === 'get' ? function inheritedGetter() {} : true
});
var entries;
try {
  entries = files.map(function (file) {
    return require(path.join(root, file));
  });
} finally {
  delete Object.prototype[field];
}

entries.forEach(function (template) {
  assert.deepStrictEqual(Object.keys(template), ['render', 'template']);
  assert.strictEqual(template.template, template);
  assert.strictEqual(template.render.render, template.render);
  var renderer = template('${test}');
  assert.deepStrictEqual(Object.keys(renderer), []);
  assert.deepStrictEqual(renderer.placeholderNames, ['test']);
  assert.deepStrictEqual(renderer.findMissingNames({}), ['test']);
  assert.strictEqual(template.render('Hello ${name}', { name: 'Ada' }), 'Hello Ada');
});
console.log('Installed source and bundles tolerate inherited descriptor field: ' + field);
