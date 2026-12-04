'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const entries = require('./helpers/entries')();
const reference = require('./helpers/reference');
const values = Object.assign(Object.create(null), { x: 'X', y: 0, 0: false, __proto__: 'P' });
// Object-literal __proto__ is not a data property: define it explicitly.
values.__proto__ = 'P';
values['x${y'] = 'nested';

function check(text, startTag, endTag) {
  const expected = reference(text, values, startTag, endTag);
  for (const [name, template] of entries) {
    const actual = template(text, { startTag, endTag, outputMode: 'fragments' })(values);
    assert.ok(Array.isArray(actual), name + ' did not return fragments');
    assert.deepEqual(Array.from(actual), expected, name + ': ' + JSON.stringify({ text, startTag, endTag }));
    assert.equal(template(text, { startTag, endTag })(values), expected.join(''), name + ': ' + JSON.stringify(text));
  }
}

describe('generated parser comparisons across every entry', function () {
  it('exhausts 21,845 default-delimiter inputs of length 0 through 7', function () {
    const alphabet = ['$', '{', '}', 'x'];
    let count = 0;
    function visit(text, depth) {
      check(text, '${', '}');
      count++;
      if (depth === 7) return;
      for (const character of alphabet) visit(text + character, depth + 1);
    }
    visit('', 0);
    assert.equal(count, 21845);
  });

  let seed = 0x51f15e;
  function random(size) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 0x100000000) * size);
  }
  for (const [startTag, endTag] of [
    ['${', '}'],
    ['<%=', '%>'],
    ['|', '|'],
    ['aa', 'a'],
    ['a', 'aa'],
    ['🟢', '🔴'],
    ['.*+?', '$^'],
    ['\0', '\n'],
    [' ', ' '],
    ['{{', '}}']
  ]) {
    it('checks 1,000 seeded templates with ' + JSON.stringify([startTag, endTag]), function () {
      const tokens = [
        'plain',
        ' ',
        '\r\n',
        '🌏',
        startTag,
        endTag,
        startTag + 'x' + endTag,
        startTag + 'x' + endTag,
        startTag + 'y' + endTag,
        startTag + endTag,
        startTag + '  ' + endTag,
        startTag + '__proto__' + endTag,
        startTag + '0' + endTag,
        startTag + 'missing' + endTag,
        '${x}'
      ];
      const testedLengths = new Set();

      for (let n = 0; n < 1000; n++) {
        let text = '';
        const length = random(20);
        for (let i = 0; i < length; i++) text += tokens[random(tokens.length)];
        check(text, startTag, endTag);
        testedLengths.add(length);
      }

      assert.equal(testedLengths.size, 20, 'Every token count from 0 through 19 must reach the oracle');
    });
  }
});
