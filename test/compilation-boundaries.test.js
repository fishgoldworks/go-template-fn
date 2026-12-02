'use strict';

const preservePlaceholder = (_name, placeholder) => placeholder;

const assert = require('node:assert/strict');
const { describe, it } = require('node:test');
const entries = require('./helpers/entries')();

// Expectations are explicit public outputs, not a second copy of the scanner.
function grammar(template, text, options, names, values, fragments, preserved) {
  const discovered = template(text, options).placeholderNames;
  assert.ok(Array.isArray(discovered));
  assert.deepEqual(Array.from(discovered), names);
  for (const policy of [{}, { resolveMissing: preservePlaceholder }, { requiredNames: 'all' }]) {
    assert.deepEqual(Array.from(template(text, { ...options, ...policy, outputMode: 'fragments' })(values)), fragments);
    assert.equal(template(text, { ...options, ...policy })(values), fragments.join(''));
  }
  assert.deepEqual(
    Array.from(template(text, { ...options, resolveMissing: preservePlaceholder, outputMode: 'fragments' })()),
    preserved
  );
}

for (const [label, template] of entries) {
  describe(label + ' compilation boundary contracts', () => {
    const calls = [
      ['compiler', (text, options) => template(text, options)({ x: 'X' }), 'X'],
      ['one-shot', (text, options) => template.render(text, { x: 'X' }, options), 'X'],
      ['names', (text, options) => template(text, options).placeholderNames, ['x']],
      ['missing names', (text, options) => template(text, options).findMissingNames({}), ['x']]
    ];

    for (const [name, call, expected] of calls) {
      it(name + ' rejects invalid inputs before coercion or option access', () => {
        const reads = [];
        const invalidText = new Proxy(
          {},
          {
            get(_, key) {
              reads.push(key);
              throw new Error('text access');
            }
          }
        );
        const options = new Proxy(
          {},
          {
            get(_, key) {
              reads.push(key);
              throw new Error('option access');
            }
          }
        );
        assert.throws(
          () => call(invalidText, options),
          (error) => error.name === 'TypeError'
        );
        assert.deepEqual(reads, []);
        const invalidOptions = Object.defineProperty([], 'startTag', {
          get() {
            reads.push('array option');
            throw new Error('invalid array was read');
          }
        });
        assert.throws(
          () => call('plain', invalidOptions),
          (error) => error.name === 'TypeError'
        );
        assert.deepEqual(reads, []);
        const actual = call('[x]', { startTag: '[', endTag: ']' });
        assert.deepEqual(Array.isArray(actual) ? Array.from(actual) : actual, expected);
      });
    }

    it('reentrant option getters do not mix nested and outer compilation settings', () => {
      const calls = [];
      const options = {
        get startTag() {
          calls.push('start');
          assert.equal(template('${x}')({ x: 'inner' }), 'inner');
          assert.deepEqual(Array.from(template('| y |', { startTag: '|', endTag: '|' }).placeholderNames), ['y']);
          return '[[';
        },
        get endTag() {
          calls.push('end');
          assert.equal(template('<x>', { startTag: '<', endTag: '>' })({ x: 'nested' }), 'nested');
          return ']]';
        },
        get outputMode() {
          calls.push('fragments');
          return 'fragments';
        },
        get requiredNames() {
          calls.push('requiredNames');
          return ['x'];
        },
        get resolveMissing() {
          calls.push('resolveMissing');
          return preservePlaceholder;
        }
      };
      const render = template('[[ x ]]/[[y]]', options);
      assert.deepEqual(Array.from(render({ x: 'X' })), ['X', '/', '[[y]]']);
      assert.deepEqual(calls, ['start', 'end', 'fragments', 'requiredNames', 'resolveMissing']);
      assert.equal(template('${x}')({ x: 'default after nested calls' }), 'default after nested calls');
    });

    it('reentrant name discovery does not share result arrays or delimiter state', () => {
      let nested;
      const options = {
        get startTag() {
          nested = template('${inner}/${inner}').placeholderNames;
          return '[';
        },
        endTag: ']'
      };
      const outer = template('[outer]/[outer]', options).placeholderNames;
      nested.push('changed');
      assert.deepEqual(Array.from(outer), ['outer']);
      outer.length = 0;
      assert.deepEqual(Array.from(template('[outer]', options).placeholderNames), ['outer']);
      assert.deepEqual(Array.from(nested), ['inner']);
    });

    it('a compiled renderer no longer touches a revoked options proxy', () => {
      const reads = [];
      const options = Proxy.revocable(
        { startTag: '[', endTag: ']', resolveMissing: preservePlaceholder, outputMode: 'fragments' },
        {
          get(target, key, receiver) {
            reads.push(key);
            return Reflect.get(target, key, receiver);
          }
        }
      );
      const render = template('[x]/[y]', options.proxy);
      options.revoke();
      assert.deepEqual(Array.from(render({ x: 0 })), [0, '/', '[y]']);
      assert.deepEqual(Array.from(render({ x: false })), [false, '/', '[y]']);
      assert.deepEqual(reads, ['startTag', 'endTag', 'outputMode', 'requiredNames', 'resolveMissing']);
    });

    it('inherited option getters receive the original options object', () => {
      const receivers = [];
      const prototype = {
        get startTag() {
          receivers.push(this);
          return this.open;
        },
        get endTag() {
          receivers.push(this);
          return this.close;
        }
      };
      const options = Object.assign(Object.create(prototype), { open: '[', close: ']' });
      assert.equal(template('[x]', options)({ x: 'X' }), 'X');
      assert.deepEqual(Array.from(template('[x]', options).placeholderNames), ['x']);
      assert.equal(receivers.length, 4);
      assert.ok(receivers.every((receiver) => receiver === options));
    });

    it('option reads preserve non-Error throws and stop at the throwing getter', () => {
      const fields = ['startTag', 'endTag', 'outputMode', 'requiredNames', 'resolveMissing'];
      const defaults = { startTag: '${', endTag: '}', outputMode: 'string' };
      for (const sentinel of [undefined, null, false, 0, '', Symbol('option failure')]) {
        for (let i = 0; i < fields.length; i++) {
          const reads = [];
          const options = new Proxy(defaults, {
            get(target, key) {
              reads.push(key);
              if (key === fields[i]) throw sentinel;
              return target[key];
            }
          });
          assert.throws(
            () => template('plain', options),
            (error) => error === sentinel
          );
          assert.deepEqual(reads, fields.slice(0, i + 1));
        }
      }
    });

    it('trims ECMAScript whitespace at name boundaries without stripping it inside a name', () => {
      // Fixed whitespace/line-terminator set; expectations deliberately do not call trim().
      const whitespace =
        '\u0009\u000a\u000b\u000c\u000d\u0020\u00a0\u1680' +
        '\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a' +
        '\u2028\u2029\u202f\u205f\u3000\ufeff';
      for (const space of whitespace) {
        const raw = '${' + space + 'x' + space + '}';
        const internal = 'a' + space + 'b';
        grammar(
          template,
          raw + '${' + space + '}${' + internal + '}',
          {},
          ['x', internal],
          { x: 'X', [internal]: 'I' },
          ['X', 'I'],
          [raw, '${' + internal + '}']
        );
      }
    });

    it('retains non-trimming control and format characters in literal names', () => {
      for (const character of ['\u0000', '\u0085', '\u180e', '\u200b', '\u200c', '\u2060']) {
        const name = character + 'x' + character;
        const marker = '${' + name + '}';
        grammar(template, marker, {}, [name], { [name]: 'exact', x: 'wrong' }, ['exact'], [marker]);
      }
    });

    const cases = [
      {
        name: 'does not reuse a consumed closing delimiter as part of the next opening delimiter',
        text: 'abxbabyba',
        options: { startTag: 'ab', endTag: 'ba' },
        names: ['x'],
        values: { x: 'X', y: 'wrong' },
        fragments: ['X', 'byba'],
        preserved: ['abxba', 'byba']
      },
      {
        name: 'searches for a closing delimiter only after the complete opening delimiter',
        text: 'abxb',
        options: { startTag: 'ab', endTag: 'b' },
        names: ['x'],
        values: { x: 'X' },
        fragments: ['X'],
        preserved: ['abxb']
      },
      {
        name: 'keeps whitespace inside delimiter strings and preserves exact original markers',
        text: '[  x  ]/[x]/[  x  ]',
        options: { startTag: '[ ', endTag: ' ]' },
        names: ['x'],
        values: { x: 'X' },
        fragments: ['X', '/[x]/', 'X'],
        preserved: ['[  x  ]', '/[x]/', '[  x  ]']
      },
      {
        name: 'does not normalise canonically equivalent Unicode property names',
        text: '${\u00e9}/${e\u0301}/${\u00e9}',
        options: {},
        names: ['\u00e9', 'e\u0301'],
        values: { '\u00e9': 'composed', 'e\u0301': 'decomposed' },
        fragments: ['composed', '/', 'decomposed', '/', 'composed'],
        preserved: ['${\u00e9}', '/', '${e\u0301}', '/', '${\u00e9}']
      },
      {
        name: 'accepts literal UTF-16 code units as delimiters without repairing them',
        text: '\ud800x\udc00/\ud800y\udc00',
        options: { startTag: '\ud800', endTag: '\udc00' },
        names: ['x', 'y'],
        values: { x: 'X', y: 'Y' },
        fragments: ['X', '/', 'Y'],
        preserved: ['\ud800x\udc00', '/', '\ud800y\udc00']
      }
    ];
    for (const { name, text, options, names, values, fragments, preserved } of cases) {
      it(name, () => grammar(template, text, options, names, values, fragments, preserved));
    }
  });
}
