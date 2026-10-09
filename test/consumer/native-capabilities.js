// Executed in a fresh Node process, using the actual CommonJS loader.
'use strict';
var path = require('path');
var capabilities = require('../helpers/native-capabilities');
var root = path.resolve(process.argv[2]);
var scenario = process.argv[3];
var fixture = capabilities.prepare(global, scenario);
try {
  var template = require(root);
  if (template !== require(path.join(root, 'src/template.js'))) throw Error('Root/source identity changed');
  capabilities.verify(template, fixture);
  ['go-template-fn.js', 'go-template-fn.min.js'].forEach(function (file) {
    capabilities.verify(require(path.join(root, 'dist', file)), fixture);
  });
} finally {
  fixture.restore();
}
console.log('CAPABILITIES_OK ' + scenario + ' ' + process.version);
