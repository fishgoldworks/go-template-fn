'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function browser(file) {
  // Also ensures rendering works without eval / new Function privileges.
  const context = vm.createContext({}, { codeGeneration: { strings: false, wasm: false } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../..', file), 'utf8'), context, {
    filename: file,
    timeout: 1000
  });
  return context.goTemplateFn;
}
module.exports = function entries() {
  return [
    ['source', require('../../src/template')],
    ['package entry', require('../..')],
    ['CommonJS bundle', require('../../package/dist/go-template-fn.js')],
    ['CommonJS minified bundle', require('../../package/dist/go-template-fn.min.js')],
    ['browser global', browser('package/dist/go-template-fn.js')],
    ['minified browser global', browser('package/dist/go-template-fn.min.js')]
  ];
};
