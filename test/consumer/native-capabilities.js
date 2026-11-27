// Executed in a fresh Node process, using the actual CommonJS loader.
'use strict';
var path = require('path');
var capabilities = require('../helpers/native-capabilities');
var root = path.resolve(process.argv[2]);
var scenario = process.argv[3];
var fixture = capabilities.prepare(global, scenario);
try {
  // Load a focused entry before the root, after the capability removals.
  var focused = require(path.join(root, 'render'));
  var template = require(path.join(root, 'index.js'));
  if (focused !== template.render) throw Error('Focused-first import changed identity');
  if (template !== require(path.join(root, 'src/template.js'))) throw Error('Root/source identity changed');
  capabilities.verify(template, fixture);
  Object.keys(template).forEach(function (name) {
    var helper = require(path.join(root, name));
    if (helper !== template[name] || helper[name] !== helper) throw Error('Function subpath identity changed: ' + name);
  });
  ['go-template-fn.js', 'go-template-fn.min.js'].forEach(function (file) {
    capabilities.verify(require(path.join(root, 'dist', file)), fixture);
  });
} finally {
  fixture.restore();
}
console.log('CAPABILITIES_OK ' + scenario + ' ' + process.version);
