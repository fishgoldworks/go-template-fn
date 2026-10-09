'use strict';
const { it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

// Deterministic implementation-level performance guards, separate from the black-box
// contract. Count explicit fragment-array copies, not wall-clock time or total allocations.
// Every prototype instrument is contained in its own VM; the host realm is untouched.
const file = process.env.TEMPLATE_ALLOCATION_SOURCE || path.join(__dirname, '../src/template.js');
const source = fs.readFileSync(file, 'utf8');
function fixture(text, options) {
  const context = vm.createContext(
    { module: { exports: {} }, text, options },
    { codeGeneration: { strings: false, wasm: false } }
  );
  vm.runInContext(source, context);
  vm.runInContext(
    `
        var render = module.exports(text, options);
        var copies = 0;
        var slice = Array.prototype.slice;
        Array.prototype.slice = function () { copies++; return slice.apply(this, arguments); };
    `,
    context
  );
  return context;
}
for (const text of ['${a}', 'Hello ${a}!', '${a}/${b}', '${a}/${b}/${c}', '${a}/${a}', '${a}'.repeat(1000)]) {
  it('does not copy fragment arrays for string fast path ' + text.slice(0, 40), function () {
    const context = fixture(text);
    vm.runInContext(
      `
            render({ a: 'A', b: 'B', c: 'C' });
            render({ a: { toString: function () { return 'A'; } }, b: 'B', c: 'C' });
            render({}); render();
        `,
      context
    );
    assert.equal(context.copies, 0);
  });
}
it('does not copy fragment arrays for absent-input general string rendering', function () {
  const context = fixture('${a}/${b}/${c}/${d}');
  vm.runInContext('render(); render(null); render(false); render();', context);
  assert.equal(context.copies, 0);
});
it('still copies raw fragments on each render', function () {
  const context = fixture('${a}/${a}', { returnAsFragments: true });
  vm.runInContext("var first = render({a:'A'}); var second = render();", context);
  assert.notEqual(context.first, context.second);
  assert.deepEqual(Array.from(context.first), ['A', '/', 'A']);
  assert.deepEqual(Array.from(context.second), [null, '/', null]);
  assert.equal(context.copies, 2);
});
