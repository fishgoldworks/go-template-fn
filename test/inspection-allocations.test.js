'use strict';
const { it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../src/template.js'), 'utf8');

function inFreshRealm(code) {
  const context = vm.createContext({ module: { exports: {} } });
  vm.runInContext(source, context);
  return vm.runInContext(code, context, { timeout: 10000 });
}

it('inspection reuses compiled names without scanning text or constructing a rendering plan', () => {
  const actual = inFreshRealm(`
    var renderer = module.exports('long literal \${x}'.repeat(10000) + ' / \${y}');
    String.prototype.indexOf = function () { throw Error('Inspection scanned the template'); };
    String.prototype.substring = function () { throw Error('Inspection built a rendering plan'); };
    JSON.stringify([renderer.placeholderNames, renderer.findMissingNames({ x: undefined }), renderer.findMissingNames({ y: 1 })]);
  `);

  assert.deepEqual(JSON.parse(actual), [['x', 'y'], ['y'], ['x']]);
});

it('one-shot rendering does not attach inspection metadata', () => {
  const actual = inFreshRealm(`
    var defineProperty = Object.defineProperty;
    Object.defineProperty = function (target, key, descriptor) {
      if (key === 'placeholderNames' || key === 'findMissingNames') throw Error('One-shot rendering attached metadata');
      return defineProperty(target, key, descriptor);
    };
    module.exports.render('Hi \${name}', { name: 'Ari' });
  `);

  assert.equal(actual, 'Hi Ari');
});
