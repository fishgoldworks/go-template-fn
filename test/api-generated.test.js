'use strict';

const preservePlaceholder = (_name, placeholder) => placeholder;

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const entries = require('./helpers/entries')();
const { scan, expected, present } = require('./helpers/api-reference');
const values = Object.assign(Object.create(null), {
  x: 'X',
  y: 0,
  nil: null,
  undef: undefined,
  0: false,
  'user.name': 'flat',
  名字: 'N'
});
values.__proto__ = 'P';
Object.defineProperty(values, 'hidden', { value: 'H' });
function check(text, startTag, endTag) {
  const options = { startTag, endTag };
  const plan = scan(text, startTag, endTag);
  const missingNames = plan.names.filter((name) => !present(values, name));
  const results = new Map(['empty', 'preserve', 'throw'].map((policy) => [policy, expected(plan, values, policy)]));
  for (const [label, template] of entries) {
    const message = () => label + ': ' + JSON.stringify({ text, startTag, endTag });
    for (const missing of ['empty', 'preserve', 'throw']) {
      const result = results.get(missing);
      const requiredNames = missing === 'throw' ? 'all' : undefined;
      const resolveMissing = missing === 'preserve' ? preservePlaceholder : undefined;
      for (const returnAsFragments of [false, true]) {
        const render = template(text, {
          ...options,
          requiredNames,
          resolveMissing,
          outputMode: returnAsFragments ? 'fragments' : 'string'
        });
        assert.deepEqual(Array.from(render.placeholderNames), plan.names, message());
        assert.deepEqual(Array.from(render.findMissingNames(values)), missingNames, message());
        if (Object.hasOwn(result, 'error')) {
          assert.throws(
            () => render(values),
            (error) => error.code === 'ERR_TEMPLATE_MISSING_VALUE' && error.placeholderName === result.error,
            message()
          );
        } else {
          const actual = render(values);
          if (returnAsFragments) assert.deepEqual(Array.from(actual), result.fragments, message());
          else assert.equal(actual, result.fragments.join(''), message());
        }
      }
    }
    assert.equal(
      template.render(text, values, { ...options, resolveMissing: preservePlaceholder }),
      results.get('preserve').fragments.join(''),
      message()
    );
  }
}
describe('generated policy, inspection and one-shot comparisons across every entry', () => {
  it('exhausts 5,461 default-delimiter inputs up to length 6', () => {
    let count = 0;
    function visit(text, depth) {
      check(text, '${', '}');
      count++;
      if (depth === 6) return;
      for (const char of ['$', '{', '}', 'x']) visit(text + char, depth + 1);
    }
    visit('', 0);
    assert.equal(count, 5461);
  });
  let seed = 0xace23;
  const random = (n) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 0x100000000) * n);
  };
  for (const [startTag, endTag] of [
    ['${', '}'],
    ['{{', '}}'],
    ['<%=', '%>'],
    ['|', '|'],
    ['aa', 'a'],
    ['a', 'aa'],
    ['🟢', '🔴'],
    ['.*+?', '$^'],
    ['\0', '\n'],
    [' ', ' ']
  ]) {
    it('checks 200 seeded policy inputs for ' + JSON.stringify([startTag, endTag]), () => {
      const names = [
        'x',
        'x',
        'y',
        'nil',
        'undef',
        '__proto__',
        'missing',
        'hidden',
        '0',
        'user.name',
        '名字',
        '',
        '\t x \n',
        ' '
      ];
      const tokens = ['plain', ' ', '🌏', startTag, endTag, ...names.map((name) => startTag + name + endTag)];
      const testedLengths = new Set();

      for (let i = 0; i < 200; i++) {
        let text = '';
        const length = random(20);
        for (let j = 0; j < length; j++) text += tokens[random(tokens.length)];
        check(text, startTag, endTag);
        testedLengths.add(length);
      }

      assert.equal(testedLengths.size, 20, 'Every token count from 0 through 19 must reach the oracle');
    });
  }
});
