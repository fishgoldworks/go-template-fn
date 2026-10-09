'use strict';

const assert = require('node:assert/strict');
const { describe, it } = require('node:test');
const vm = require('node:vm');

function own(name, value) {
  return Object.defineProperty({}, name, { value, enumerable: true, configurable: true });
}
function typeError(action) {
  // Browser-global artifacts execute in a different realm.
  assert.throws(action, (error) => error && error.name === 'TypeError');
}
function array(value) {
  assert.ok(Array.isArray(value), 'fragment mode must return an array');
  return Array.from(value);
}

module.exports = function contract(label, template) {
  describe(label, function () {
    require('./optimization-contract')(template);
    require('./api-contract')(template);
    describe('compilation inputs and options', function () {
      for (const input of [undefined, null, '']) {
        it('accepts empty input ' + String(input), function () {
          const render = template(input);
          assert.equal(typeof render, 'function');
          assert.equal(render(), '');
          const fragments = template(input, { returnAsFragments: true })();
          assert.deepEqual(array(fragments), input === '' ? [''] : []);
        });
      }
      for (const [name, value] of [
        ['number', 1],
        ['zero', 0],
        ['boolean', false],
        ['bigint', 1n],
        ['symbol', Symbol('s')],
        ['object', {}],
        ['array', []],
        ['function', function () {}],
        ['boxed string', new String('text')],
        ['date', new Date(0)],
        ['regexp', /text/]
      ]) {
        it('rejects ' + name + ' as template text', function () {
          typeError(() => template(value));
        });
        if (!['object', 'date', 'regexp', 'boxed string'].includes(name)) {
          it('rejects ' + name + ' as options', function () {
            typeError(() => template('x', value));
          });
        }
      }
      for (const options of [
        undefined,
        null,
        {},
        { startTag: undefined, endTag: undefined, returnAsFragments: undefined }
      ]) {
        it('uses defaults for ' + JSON.stringify(options), function () {
          assert.equal(template('${a}', options)({ a: 'A' }), 'A');
        });
      }
      for (const tag of ['startTag', 'endTag']) {
        for (const [name, value] of [
          ['empty', ''],
          ['null', null],
          ['number', 1],
          ['boolean', false],
          ['array', []],
          ['object', {}],
          ['boxed string', new String('!')],
          ['symbol', Symbol('!')],
          ['bigint', 1n],
          ['function', function () {}]
        ]) {
          it('rejects ' + tag + ' ' + name, function () {
            typeError(() => template('plain', { [tag]: value }));
          });
        }
      }
      for (const [name, value] of [
        ['null', null],
        ['number', 1],
        ['false string', 'false'],
        ['empty string', ''],
        ['array', []],
        ['object', {}],
        ['boxed boolean', new Boolean(true)],
        ['symbol', Symbol()],
        ['bigint', 1n]
      ]) {
        it('rejects non-boolean fragment flag: ' + name, function () {
          typeError(() => template('plain', { returnAsFragments: value }));
        });
      }
      it('validates options even for null input', function () {
        typeError(() => template(null, { startTag: '' }));
      });
      it('accepts null-prototype options', function () {
        const options = Object.assign(Object.create(null), { startTag: '[', endTag: ']' });
        assert.equal(template('[x]', options)({ x: 'X' }), 'X');
      });
      it('accepts inherited option values', function () {
        assert.equal(template('[x]', Object.create({ startTag: '[', endTag: ']' }))({ x: 'X' }), 'X');
      });
      it('ignores unknown options and shadowed methods', function () {
        const options = { hasOwnProperty: null, propertyIsEnumerable: null };
        Object.defineProperty(options, 'unused', {
          get() {
            throw new Error('unused');
          }
        });
        assert.equal(template('${x}', options)({ x: 'X' }), 'X');
      });
      it('reads each option getter once', function () {
        const calls = [];
        const options = Object.defineProperties(
          {},
          {
            startTag: {
              get() {
                calls.push('start');
                return '[';
              }
            },
            endTag: {
              get() {
                calls.push('end');
                return ']';
              }
            },
            returnAsFragments: {
              get() {
                calls.push('fragments');
                return true;
              }
            }
          }
        );
        assert.deepEqual(array(template('[x]', options)({ x: 'X' })), ['X']);
        assert.deepEqual(calls, ['start', 'end', 'fragments']);
      });
      for (const field of ['startTag', 'endTag', 'returnAsFragments']) {
        it('propagates errors from ' + field + ' getter', function () {
          const error = new Error(field);
          assert.throws(
            () =>
              template(
                'x',
                Object.defineProperty({}, field, {
                  get() {
                    throw error;
                  }
                })
              ),
            (e) => e === error
          );
        });
      }
      it('does not read options again during rendering', function () {
        const options = { startTag: '[', endTag: ']', returnAsFragments: false };
        const render = template('[x]', options);
        options.startTag = '!';
        options.endTag = '!';
        options.returnAsFragments = true;
        assert.equal(render({ x: 'X' }), 'X');
      });
      it('accepts cross-realm options', function () {
        const options = vm.runInNewContext('({startTag:"[",endTag:"]"})');
        assert.equal(template('[x]', options)({ x: 'X' }), 'X');
      });
    });

    describe('literal parsing and delimiters', function () {
      const cases = [
        ['plain', 'hello', {}, 'hello', ['hello']],
        ['leading', '${a} world', { a: 'A' }, 'A world', ['A', ' world']],
        ['trailing', 'hello ${a}', { a: 'A' }, 'hello A', ['hello ', 'A']],
        ['single', '${a}', { a: 'A' }, 'A', ['A']],
        ['adjacent', '${a}${b}', { a: 'A', b: 'B' }, 'AB', ['A', 'B']],
        ['repeated', '${a}/${a}/${b}/${a}', { a: 'A', b: 'B' }, 'A/A/B/A', ['A', '/', 'A', '/', 'B', '/', 'A']],
        ['trimmed repetition', '${ a }${a}${\ta\n}', { a: 'A' }, 'AAA', ['A', 'A', 'A']],
        ['empty placeholder', '${}', { '': 'bad' }, '', []],
        ['whitespace placeholder', '${ \t\r\n}', {}, '', []],
        ['empty between literals', 'a${}b', {}, 'ab', ['a', 'b']],
        ['empty before unfinished', '${}${', {}, '${', ['${']],
        ['unfinished alone', '${a', { a: 'A' }, '${a', ['${a']],
        [
          'unfinished after substitution',
          'Hi ${a}! ${unfinished',
          { a: 'A' },
          'Hi A! ${unfinished',
          ['Hi ', 'A', '! ${unfinished']
        ],
        ['unfinished immediately after substitution', '${a}${', { a: 'A' }, 'A${', ['A', '${']],
        ['closing tag alone', '}', {}, '}', ['}']],
        ['extra closing tag', '${a}}', { a: 'A' }, 'A}', ['A', '}']],
        ['dollar prefix', '$${a}', { a: 12 }, '$12', ['$', 12]],
        ['case sensitivity', '${a}${A}', { a: 'a', A: 'A' }, 'aA', ['a', 'A']],
        ['flat nested syntax', '${a${b}}', { 'a${b': 'X', b: 'bad' }, 'X}', ['X', '}']],
        ['literal dotted key', '${user.name}', { 'user.name': 'X', user: { name: 'bad' } }, 'X', ['X']],
        ['no recursive interpolation', '${a}', { a: '${b}', b: 'bad' }, '${b}', ['${b}']],
        ['no escape syntax', '\\${a}', { a: 'A' }, '\\A', ['\\', 'A']],
        ['unicode', '안녕 ${ 이름 } 🌏', { 이름: '마이클' }, '안녕 마이클 🌏', ['안녕 ', '마이클', ' 🌏']],
        ['unicode whitespace', '${\u00a0\ufeffa\u2003}', { a: 'A' }, 'A', ['A']],
        ['zero width is not whitespace', '${\u200ba}', { '\u200ba': 'A' }, 'A', ['A']],
        ['embedded control characters', 'a\0${x}\r\nb', { x: '\u2028' }, 'a\0\u2028\r\nb', ['a\0', '\u2028', '\r\nb']]
      ];
      for (const [name, text, values, expected, fragments] of cases) {
        it(name + ' in string mode', function () {
          assert.equal(template(text)(values), expected);
        });
        it(name + ' in fragment mode', function () {
          assert.deepEqual(array(template(text, { returnAsFragments: true })(values)), fragments);
        });
      }
      for (const [startTag, endTag] of [
        ['<%=', '%>'],
        ['[', ']'],
        ['{{', '}}'],
        ['|', '|'],
        ['.*+?([', ']^$'],
        ['🟢', '🔴'],
        ['\0', '\n'],
        ['aa', 'a'],
        ['a', 'aa'],
        [' ', ' ']
      ]) {
        it('literal custom delimiter pair ' + JSON.stringify([startTag, endTag]), function () {
          const text = '_' + startTag + 'x' + endTag + startTag + 'x' + endTag + '_';
          assert.equal(template(text, { startTag, endTag })({ x: 'X' }), '_XX_');
          assert.deepEqual(array(template(text, { startTag, endTag, returnAsFragments: true })({ x: 7 })), [
            '_',
            7,
            7,
            '_'
          ]);
        });
      }
      it('allows only the opening delimiter to change', function () {
        assert.equal(template('[x}', { startTag: '[' })({ x: 'X' }), 'X');
      });
      it('allows only the closing delimiter to change', function () {
        assert.equal(template('${x]', { endTag: ']' })({ x: 'X' }), 'X');
      });
      it('preserves incomplete multi-character closing delimiters', function () {
        assert.equal(template('<%a%>! <%b%', { startTag: '<%', endTag: '%>' })({ a: 'A' }), 'A! <%b%');
      });
      it('does not evaluate JavaScript expressions', function () {
        assert.equal(template('${1+1}|${process.exit()}')(), '|');
      });
    });

    describe('value visibility and special keys', function () {
      for (const name of [
        '__proto__',
        'constructor',
        'prototype',
        'toString',
        'valueOf',
        'hasOwnProperty',
        'propertyIsEnumerable',
        '__defineGetter__',
        '__lookupGetter__',
        '0',
        '01',
        '-1',
        '4294967295',
        'a b',
        'a.b',
        '😀'
      ]) {
        it('interpolates own enumerable key ' + name, function () {
          assert.equal(template('${' + name + '}/${' + name + '}')(own(name, 'X')), 'X/X');
        });
        it('does not interpolate inherited key ' + name, function () {
          assert.equal(template('${' + name + '}')(Object.create(own(name, 'bad'))), '');
        });
      }
      it('supports null-prototype values', function () {
        assert.equal(template('${x}')(Object.assign(Object.create(null), { x: 'X' })), 'X');
      });
      it('supports cross-realm values', function () {
        assert.equal(template('${x}')(vm.runInNewContext('({x:"X"})')), 'X');
      });
      it('supports frozen values', function () {
        assert.equal(template('${x}')(Object.freeze({ x: 'X' })), 'X');
      });
      it('supports arrays and repeated numeric keys', function () {
        assert.equal(template('${0}-${1}-${0}')(['A', 'B']), 'A-B-A');
      });
      it('does not substitute array holes or non-enumerable length', function () {
        // eslint-disable-next-line no-sparse-arrays -- Exercise a sparse input, not an explicit undefined element.
        assert.deepEqual(array(template('${0}${1}${length}', { returnAsFragments: true })([, 'B'])), [null, 'B', null]);
      });
      it('supports typed arrays', function () {
        assert.equal(template('${0}/${1}')(new Uint8Array([7, 8])), '7/8');
      });
      it('supports boxed string values as a collection', function () {
        assert.equal(template('${0}${1}')(new String('AB')), 'AB');
      });
      it('supports enumerable instance fields', function () {
        class Values {
          constructor() {
            this.x = 'X';
          }
          get y() {
            throw new Error('prototype getter');
          }
        }
        assert.equal(template('${x}${y}')(new Values()), 'X');
      });
      it('ignores non-enumerable own properties', function () {
        assert.equal(template('${x}')(Object.defineProperty({}, 'x', { value: 'bad' })), '');
      });
      it('ignores symbol properties', function () {
        assert.equal(template('${Symbol(x)}')({ [Symbol('x')]: 'bad' }), '');
      });
      for (const [name, values] of [
        ['undefined', undefined],
        ['null', null],
        ['string', 'x'],
        ['number', 1],
        ['boolean', true],
        ['bigint', 1n],
        ['symbol', Symbol('x')],
        ['function', Object.assign(function () {}, { x: 'bad' })]
      ]) {
        it('treats ' + name + ' values as absent', function () {
          assert.equal(template('a${x}b')(values), 'ab');
          assert.deepEqual(array(template('a${x}b', { returnAsFragments: true })(values)), ['a', null, 'b']);
        });
      }
      it('does not enumerate unrelated supplied keys', function () {
        const values = new Proxy(
          { x: 'X' },
          {
            ownKeys() {
              throw new Error('must not enumerate');
            }
          }
        );
        assert.equal(template('${x}')(values), 'X');
      });
      it('constant renderers do not inspect the values object', function () {
        const values = new Proxy(
          {},
          {
            ownKeys() {
              throw new Error('ownKeys');
            },
            get() {
              throw new Error('get');
            },
            getOwnPropertyDescriptor() {
              throw new Error('descriptor');
            }
          }
        );
        assert.equal(template('plain')(values), 'plain');
        assert.deepEqual(array(template('a${}b', { returnAsFragments: true })(values)), ['a', 'b']);
      });
      it('preserves an object-valued __proto__ as data', function () {
        const value = { marker: 1 };
        const result = template('${__proto__}', { returnAsFragments: true })(own('__proto__', value));
        assert.equal(array(result)[0], value);
        assert.equal(Object.getPrototypeOf(value), Object.prototype);
      });
    });

    describe('conversion and raw fragments', function () {
      for (const [name, value, expected] of [
        ['empty string', '', ''],
        ['zero', 0, '0'],
        ['negative zero', -0, '0'],
        ['false', false, 'false'],
        ['true', true, 'true'],
        ['null', null, ''],
        ['undefined', undefined, ''],
        ['NaN', NaN, 'NaN'],
        ['infinity', Infinity, 'Infinity'],
        ['negative infinity', -Infinity, '-Infinity'],
        ['bigint', 12n, '12'],
        ['array', [1, null, 3], '1,,3'],
        ['object', {}, '[object Object]'],
        ['regexp', /a/g, '/a/g']
      ]) {
        it('stringifies ' + name, function () {
          assert.equal(template('[${x}]')({ x: value }), '[' + expected + ']');
        });
        it('preserves raw ' + name, function () {
          assert.ok(Object.is(array(template('${x}', { returnAsFragments: true })({ x: value }))[0], value));
        });
      }
      it('distinguishes missing/null/undefined fragments', function () {
        assert.deepEqual(
          array(template('${missing}${nil}${undef}', { returnAsFragments: true })({ nil: null, undef: undefined })),
          [null, null, undefined]
        );
      });
      it('preserves raw symbols but rejects string coercion', function () {
        const value = Symbol('x');
        assert.equal(array(template('${x}', { returnAsFragments: true })({ x: value }))[0], value);
        typeError(() => template('${x}')({ x: value }));
      });
      it('preserves raw functions without invoking them', function () {
        const fn = function () {
          throw new Error('must not invoke');
        };
        assert.equal(array(template('${x}', { returnAsFragments: true })({ x: fn }))[0], fn);
        assert.equal(template('${x}')({ x: fn }), String(fn));
      });
      it('does not coerce fragment objects', function () {
        const value = {
          toString() {
            throw new Error('must not coerce');
          }
        };
        assert.equal(array(template('${x}', { returnAsFragments: true })({ x: value }))[0], value);
      });
      it('uses string-hint conversion and propagates coercion errors', function () {
        const calls = [];
        const value = {
          [Symbol.toPrimitive](hint) {
            calls.push(hint);
            return 'X';
          }
        };
        assert.equal(template('${x}/${x}')({ x: value }), 'X/X');
        assert.deepEqual(calls, ['string', 'string']);
        const error = new Error('conversion');
        assert.throws(
          () =>
            template('${x}')({
              x: {
                toString() {
                  throw error;
                }
              }
            }),
          (e) => e === error
        );
      });
      it('rejects non-primitive conversion results', function () {
        typeError(() =>
          template('${x}')({
            x: {
              toString() {
                return {};
              },
              valueOf() {
                return {};
              }
            }
          })
        );
      });
      it('preserves cyclic object references in fragment mode', function () {
        const value = {};
        value.self = value;
        assert.equal(array(template('${x}${x}', { returnAsFragments: true })({ x: value }))[1], value);
      });
      it('does not HTML-escape or execute values', function () {
        const html = '<img src=x onerror="example()">';
        assert.equal(template('${x}')({ x: html }), html);
      });
    });

    describe('accessors, proxies and render isolation', function () {
      it('reads each distinct getter once per render, in template order', function () {
        const calls = [];
        let sequence = 0;
        const values = {
          get b() {
            calls.push('b');
            return ++sequence;
          },
          get a() {
            calls.push('a');
            return ++sequence;
          }
        };
        const render = template('${a}/${b}/${a}');
        assert.equal(render(values), '1/2/1');
        assert.deepEqual(calls, ['a', 'b']);
        assert.equal(render(values), '3/4/3');
      });
      it('does not read unused or inherited getters', function () {
        const values = Object.create({
          get inherited() {
            throw new Error('inherited');
          }
        });
        Object.defineProperties(values, {
          x: { value: 'X', enumerable: true },
          unused: {
            enumerable: true,
            get() {
              throw new Error('unused');
            }
          },
          hidden: {
            get() {
              throw new Error('hidden');
            }
          }
        });
        assert.equal(template('${x}${inherited}${hidden}')(values), 'X');
      });
      it('propagates referenced getter errors without poisoning subsequent renders', function () {
        const error = new Error('getter');
        const render = template('${x}/${x}');
        assert.throws(
          () =>
            render({
              get x() {
                throw error;
              }
            }),
          (e) => e === error
        );
        assert.equal(render({ x: 'X' }), 'X/X');
      });
      it('checks enumerability before each first lookup', function () {
        const values = {
          get a() {
            delete this.b;
            this.c = 'C';
            return 'A';
          },
          b: 'B'
        };
        assert.equal(template('${a}${b}${c}')(values), 'AC');
      });
      it('does not reread repeated names after another getter mutates them', function () {
        const values = {
          a: 'A',
          get b() {
            this.a = 'changed';
            return 'B';
          }
        };
        assert.equal(template('${a}${b}${a}')(values), 'ABA');
      });
      it('propagates descriptor and get proxy trap failures', function () {
        const error = new Error('proxy');
        assert.throws(
          () =>
            template('${x}')(
              new Proxy(
                {},
                {
                  getOwnPropertyDescriptor() {
                    throw error;
                  }
                }
              )
            ),
          (e) => e === error
        );
        assert.throws(
          () =>
            template('${x}')(
              new Proxy(
                { x: 1 },
                {
                  get() {
                    throw error;
                  }
                }
              )
            ),
          (e) => e === error
        );
      });
      it('does not touch a revoked proxy for constant output', function () {
        const { proxy, revoke } = Proxy.revocable({}, {});
        revoke();
        assert.equal(template('plain')(proxy), 'plain');
        typeError(() => template('${x}')(proxy));
      });
      it('supports reentrant rendering from a getter', function () {
        const render = template('${x}/${x}');
        let inner;
        const result = render({
          get x() {
            inner = render({ x: 'inner' });
            return 'outer';
          }
        });
        assert.equal(result, 'outer/outer');
        assert.equal(inner, 'inner/inner');
      });
      it('starts each render with fresh missing slots', function () {
        const render = template('${a}/${b}', { returnAsFragments: true });
        const first = render({ a: 'A', b: 'B' });
        first[0] = 'changed';
        first.push('tail');
        assert.deepEqual(array(render({ b: 'C' })), [null, '/', 'C']);
        assert.deepEqual(array(render()), [null, '/', null]);
      });
      for (const text of [undefined, '', 'plain', '${}', 'a${}b']) {
        it('returns fresh constant fragments for ' + JSON.stringify(text), function () {
          const render = template(text, { returnAsFragments: true });
          const original = array(render());
          const first = render();
          first.push('bad');
          assert.notEqual(first, render());
          assert.deepEqual(array(render()), original);
        });
      }
      it('does not mutate frozen options or input values', function () {
        const options = Object.freeze({ returnAsFragments: true });
        const values = Object.freeze({ x: 'X' });
        assert.deepEqual(array(template('${x}${x}', options)(values)), ['X', 'X']);
        assert.deepEqual(values, { x: 'X' });
      });
      it('handles many repeated occurrences without recursion', function () {
        const text = '${x}'.repeat(10000);
        assert.equal(template(text)({ x: 'X' }), 'X'.repeat(10000));
      });
      it('handles large literal text and a large unused values object', function () {
        const values = { x: 'X' };
        for (let i = 0; i < 10000; i++) values['unused' + i] = i;
        const literal = 'literal'.repeat(10000);
        assert.equal(template(literal + '${x}')(values), literal + 'X');
      });
    });
  });
};
