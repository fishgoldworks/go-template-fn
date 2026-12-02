'use strict';
// This consumer deliberately uses syntax and built-ins available in Node 8.0.0.
var assert = require('assert');
var path = require('path');
var vm = require('vm');
var fs = require('fs');
var installed = path.resolve(process.argv[2]);
var reference = require('../helpers/reference');
var entries = [require(installed), require(path.join(installed, 'src/template.js'))];
Object.keys(entries[0]).forEach(function (name) {
  var helper = require(path.join(installed, name));
  assert.strictEqual(helper, entries[0][name]);
  assert.strictEqual(helper[name], helper);
});
['go-template-fn.js', 'go-template-fn.min.js'].forEach(function (file) {
  entries.push(require(path.join(installed, 'dist', file)));
  var scope = {};
  vm.runInNewContext(fs.readFileSync(path.join(installed, 'dist', file), 'utf8'), scope);
  assert.strictEqual(Object.prototype.hasOwnProperty.call(scope, 'template'), false);
  entries.push(scope.goTemplateFn);
});
entries.forEach(function (template) {
  assert.strictEqual(template()(), '');
  assert.strictEqual(template('Hello ${name}')({ name: 'Ada' }), 'Hello Ada');
  assert.strictEqual(template.render('${x}/${x}', { x: 'X' }), 'X/X');
  assert.deepStrictEqual(Array.from(template('${x}/${y}/${x}').placeholderNames), ['x', 'y']);
  assert.deepStrictEqual(Array.from(template('${x}/${y}').findMissingNames({ x: undefined })), ['y']);
  assert.strictEqual(template('${ x }', { resolveMissing: (_name, placeholder) => placeholder })({}), '${ x }');
  assert.strictEqual(
    template.render('${ x }/${y}', { y: 0 }, { requiredNames: ['y'], resolveMissing: 'none' }),
    'none/0'
  );
  assert.throws(
    function () {
      template('${x}', { requiredNames: 'all' })({});
    },
    function (error) {
      return error.code === 'ERR_TEMPLATE_MISSING_VALUE' && error.placeholderName === 'x';
    }
  );
  assert.throws(
    function () {
      template(1);
    },
    function (error) {
      return error.name === 'TypeError';
    }
  );
  const raw = {
    toString: function () {
      return 'value';
    }
  };
  const fragments = template('${x}', { outputMode: 'fragments' });
  assert.strictEqual(fragments({ x: raw })[0], raw);
  assert.notStrictEqual(fragments({ x: raw }), fragments({ x: raw }));
  assert.strictEqual(template('${x}/${x}')({ x: raw }), 'value/value');
  let reads = 0;
  const values = {
    get x() {
      reads++;
      return 'once';
    }
  };
  assert.strictEqual(template('${x}/${x}')(values), 'once/once');
  assert.strictEqual(reads, 1);
  const dangerous = Object.create(null);
  dangerous.__proto__ = 'safe';
  dangerous.constructor = 'key';
  assert.strictEqual(template('${__proto__}/${constructor}')(dangerous), 'safe/key');
  assert.strictEqual(template('${x}')(Object.create({ x: 'inherited' })), '');
  const empty = template('literal', { outputMode: 'fragments' });
  const first = empty();
  first[0] = 'changed';
  assert.deepStrictEqual(Array.from(empty()), ['literal']);

  // An independent scanner covers malformed and overlapping literal delimiters.
  const strings = [''];
  let frontier = [''];
  for (let length = 1; length <= 5; length++) {
    const next = [];
    frontier.forEach(function (prefix) {
      ['$', '{', '}', 'x'].forEach(function (char) {
        next.push(prefix + char);
      });
    });
    Array.prototype.push.apply(strings, next);
    frontier = next;
  }
  [
    ['${', '}'],
    ['{', '}'],
    ['x', 'x'],
    ['{{', '}']
  ].forEach(function (tags) {
    strings.forEach(function (text) {
      const expected = reference(text, { x: 7 }, tags[0], tags[1]);
      assert.deepStrictEqual(
        Array.from(template(text, { startTag: tags[0], endTag: tags[1], outputMode: 'fragments' })({ x: 7 })),
        expected
      );
      assert.strictEqual(template(text, { startTag: tags[0], endTag: tags[1] })({ x: 7 }), expected.join(''));
    });
  });
});
console.log(
  'Installed CommonJS/source/UMD contracts passed on ' + process.version + ' (' + entries.length + ' entries)'
);
