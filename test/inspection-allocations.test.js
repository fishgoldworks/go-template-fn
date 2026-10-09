'use strict';
const { it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(
  process.env.TEMPLATE_INSPECTION_SOURCE || path.join(__dirname, '../src/template.js'),
  'utf8'
);

// Explicit array growth only, not an estimate of engine heap bytes. Instrument only a
// fresh VM and restore the intrinsic, including on failure. Results test scaling, not timing.
function inspect(text, missing) {
  const context = vm.createContext({ module: { exports: {} }, text, missing });
  vm.runInContext(source, context);
  return vm.runInContext(
    `
        var pushed = 0, original = Array.prototype.push;
        Array.prototype.push = function () { pushed += arguments.length; return original.apply(this, arguments); };
        var result;
        try {
            result = missing
                ? module.exports.getMissingPlaceholderNames(text, {})
                : module.exports.getPlaceholderNames(text);
        } finally { Array.prototype.push = original; }
        ({ names: result, pushed: pushed });
    `,
    context,
    { timeout: 10000 }
  );
}
for (const missing of [false, true]) {
  for (const count of [1, 100, 10000]) {
    it(
      (missing ? 'missing-name' : 'name') + ' inspection stores only distinct names for ' + count + ' repetitions',
      function () {
        const result = inspect('long literal ${ x }'.repeat(count) + ' tail ${unfinished', missing);
        assert.deepEqual(Array.from(result.names), ['x']);
        assert.ok(result.pushed <= 2, 'unnecessary rendering-plan array growth: ' + result.pushed);
      }
    );
  }
  it(
    (missing ? 'missing-name' : 'name') + ' inspection does not build fragment positions for distinct names',
    function () {
      const names = Array.from({ length: 100 }, (_, i) => 'x' + i);
      const text = names.map((name) => 'L${' + name + '}').join('') + 'R';
      const result = inspect(text, missing);
      assert.deepEqual(Array.from(result.names), names);
      assert.ok(result.pushed <= names.length * 2);
    }
  );
}
