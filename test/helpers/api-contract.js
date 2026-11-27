'use strict';
const assert = require('node:assert/strict');
const { describe, it } = require('node:test');
const vm = require('node:vm');
const own = (key, value) => Object.defineProperty({}, key, { value, enumerable: true });
const arr = (value) => {
  assert.ok(Array.isArray(value));
  return Array.from(value);
};
const typeError = (fn) => assert.throws(fn, (e) => e && e.name === 'TypeError');
function missing(fn, key) {
  assert.throws(fn, (e) => {
    assert.equal(e.name, 'MissingValueError');
    assert.equal(e.code, 'ERR_TEMPLATE_MISSING_VALUE');
    assert.equal(e.placeholderName, key);
    assert.equal(typeof e.message, 'string');
    assert.ok(e.message.includes(JSON.stringify(key)));
    return true;
  });
}
module.exports = function apiContract(template) {
  describe('API additions', function () {
    it('exports the one-shot renderer', () => assert.deepEqual(Object.keys(template), ['render']));

    describe('placeholder inspection', function () {
      it('reuses the compiled names with each input and protects the template from edits to snapshots', () => {
        const options = { startTag: '[', endTag: ']', missing: 'throw' };
        const renderer = template('Hi [ name ], order [id] for [name]', options);
        options.startTag = '<';

        assert.deepEqual(arr(renderer.placeholderNames), ['name', 'id']);
        assert.deepEqual(arr(renderer.missingNames({ name: undefined })), ['id']);
        const sample = Object.defineProperty({ id: 42 }, 'name', {
          enumerable: true,
          get() {
            throw Error('Inspection read an ordinary getter');
          }
        });
        assert.deepEqual(arr(renderer.missingNames(sample)), []);
        renderer.placeholderNames.push('other');
        assert.deepEqual(arr(renderer.placeholderNames), ['name', 'id']);
        assert.equal(renderer({ name: 'Ari', id: 42 }), 'Hi Ari, order 42 for Ari');
      });

      const examples = [
        [undefined, []],
        [null, []],
        ['', []],
        ['plain', []],
        ['${ a } / ${a} / ${b}', ['a', 'b']],
        ['${2}${1}${2}${0}', ['2', '1', '0']],
        ['${}${   }${unfinished', []],
        ['Hi ${x}! ${unfinished', ['x']],
        ['${__proto__}${constructor}${hasOwnProperty}', ['__proto__', 'constructor', 'hasOwnProperty']],
        ['${a${b}}', ['a${b']],
        ['${user.name}', ['user.name']],
        ['${ 名字 } ${💡} ${\uFEFFtrim\u00a0}', ['名字', '💡', 'trim']],
        ['${A}/${a}', ['A', 'a']],
        ['${name with spaces}', ['name with spaces']]
      ];
      for (const [text, names] of examples) {
        it('names from ' + JSON.stringify(text), () => assert.deepEqual(arr(template(text).placeholderNames), names));
        it('all absent from ' + JSON.stringify(text), () =>
          assert.deepEqual(arr(template(text).missingNames()), names)
        );
      }
      for (const [startTag, endTag, text, names] of [
        ['{{', '}}', '{{ x }} / {{x}} / {{ y }}', ['x', 'y']],
        ['|', '|', '|x||y|', ['x', 'y']],
        ['aa', 'a', 'aaxa', ['x']],
        ['😀', '🛑', '😀 x 🛑 / 😀y🛑', ['x', 'y']],
        ['[.*', '+]', '[.*x+]', ['x']]
      ]) {
        it('supports literal delimiters ' + startTag + ' ' + endTag, () => {
          assert.deepEqual(arr(template(text, { startTag, endTag }).placeholderNames), names);
          assert.deepEqual(
            arr(template(text, { startTag, endTag }).missingNames(own(names[0], undefined))),
            names.slice(1)
          );
        });
      }
      it('returns a read-only property with independent name snapshots', () => {
        const renderer = template('${x}${y}');
        const a = renderer.placeholderNames;
        typeError(() => {
          renderer.placeholderNames = [];
        });
        a[0] = 'changed';
        a.push('z');
        assert.deepEqual(arr(renderer.placeholderNames), ['x', 'y']);
        const constant = template('plain');
        assert.notEqual(constant.placeholderNames, constant.placeholderNames);
      });
      it('returns fresh mutable missing arrays', () => {
        const renderer = template('${x}${y}');
        const values = { x: 1 };
        const a = renderer.missingNames(values);
        a[0] = 'changed';
        assert.deepEqual(arr(renderer.missingNames(values)), ['y']);
        assert.notEqual(a, renderer.missingNames(values));
        assert.notEqual(renderer.missingNames(), renderer.missingNames());
      });
      it('missing inspection never invokes ordinary getters or coercion', () => {
        const values = {
          get x() {
            throw new Error('getter');
          },
          y: {
            toString() {
              throw new Error('coerce');
            }
          }
        };
        assert.deepEqual(arr(template('${x}/${y}/${x}/${z}').missingNames(values)), ['z']);
      });
      it('checks descriptors once per distinct name, in template order, without enumeration or get', () => {
        const calls = [];
        const values = new Proxy(
          { x: 1 },
          {
            getOwnPropertyDescriptor(target, key) {
              calls.push(key);
              return Reflect.getOwnPropertyDescriptor(target, key);
            },
            get() {
              throw new Error('get');
            },
            ownKeys() {
              throw new Error('ownKeys');
            }
          }
        );
        assert.deepEqual(arr(template('${x}${y}${x}').missingNames(values)), ['y']);
        assert.deepEqual(calls, ['x', 'y']);
      });
      it('propagates descriptor errors unchanged', () => {
        const error = new Error('descriptor');
        const values = new Proxy(
          {},
          {
            getOwnPropertyDescriptor() {
              throw error;
            }
          }
        );
        assert.throws(
          () => template('${x}').missingNames(values),
          (e) => e === error
        );
      });
      it('does not touch a revoked values proxy for a constant', () => {
        const p = Proxy.revocable({}, {});
        p.revoke();
        assert.deepEqual(arr(template('constant').missingNames(p.proxy)), []);
      });
      it('uses own enumerable properties, including shadowed methods', () => {
        const values = Object.create({ inherited: 1 });
        Object.defineProperty(values, 'hidden', { value: 1 });
        values.present = undefined;
        values.hasOwnProperty = null;
        values.propertyIsEnumerable = null;
        assert.deepEqual(
          arr(template('${inherited}${hidden}${present}${hasOwnProperty}${propertyIsEnumerable}').missingNames(values)),
          ['inherited', 'hidden']
        );
      });
      it('accepts arrays, holes and null-prototype dictionaries', () => {
        // eslint-disable-next-line no-sparse-arrays -- Exercise a sparse input, not an explicit undefined element.
        assert.deepEqual(arr(template('${0}${1}${2}${length}').missingNames([0, , undefined])), ['1', 'length']);
        assert.deepEqual(
          arr(
            template('${__proto__}').missingNames(Object.assign(Object.create(null), JSON.parse('{"__proto__":null}')))
          ),
          []
        );
      });
      it('does not confuse supplied empty/falsy values with absent names', () => {
        assert.deepEqual(
          arr(
            template('${a}${b}${c}${d}${e}').missingNames({
              a: null,
              b: undefined,
              c: '',
              d: 0,
              e: false
            })
          ),
          []
        );
      });
      for (const values of [undefined, null, 0, false, 'text', Symbol('x'), 1n, () => {}]) {
        it('treats non-object inspection input as absent ' + typeof values, () => {
          assert.deepEqual(arr(template('${b}${a}${b}').missingNames(values)), ['b', 'a']);
        });
      }
    });

    describe('missing policies', function () {
      for (const bad of [
        '',
        'strict',
        'EMPTY',
        false,
        true,
        null,
        1,
        {},
        [],
        Symbol('x'),
        new String('throw'),
        () => {}
      ]) {
        it('rejects invalid missing policy ' + typeof bad + ':' + String(bad), () => {
          typeError(() => template('plain', { missing: bad }));
          typeError(() => template(null, { missing: bad }));
        });
      }
      it('snapshots missing option once in documented option order', () => {
        const calls = [];
        const options = {
          get startTag() {
            calls.push('start');
            return '[';
          },
          get endTag() {
            calls.push('end');
            return ']';
          },
          get returnAsFragments() {
            calls.push('fragments');
            return false;
          },
          get missing() {
            calls.push('missing');
            return 'preserve';
          }
        };
        const render = template('[x]', options);
        assert.deepEqual(calls, ['start', 'end', 'fragments', 'missing']);
        assert.equal(render({}), '[x]');
        assert.equal(calls.length, 4);
      });
      it('propagates missing option getter error', () => {
        const e = new Error('option');
        assert.throws(
          () =>
            template('plain', {
              get missing() {
                throw e;
              }
            }),
          (x) => x === e
        );
      });
      it('accepts inherited policy and snapshots mutation', () => {
        const options = Object.create({ missing: 'preserve' });
        const render = template('${x}', options);
        options.missing = 'throw';
        assert.equal(render({}), '${x}');
      });
      for (const policy of [undefined, 'empty', 'preserve', 'throw']) {
        for (const fragments of [false, true]) {
          const label = policy + ' fragments=' + fragments;
          it(label + ' treats supplied undefined/null as present', () => {
            const r = template('${a}|${b}|${c}|${d}|${e}', { missing: policy, returnAsFragments: fragments });
            const out = r({ a: undefined, b: null, c: '', d: 0, e: false });
            if (fragments) assert.deepEqual(arr(out), [undefined, '|', null, '|', '', '|', 0, '|', false]);
            else assert.equal(out, '|||0|false');
          });
          for (const text of [null, undefined, '', 'plain', 'a${}b', '${unfinished']) {
            it(label + ' constant or malformed ' + JSON.stringify(text), () => {
              const e = new Error('unused');
              const values = new Proxy(
                {},
                {
                  getOwnPropertyDescriptor() {
                    throw e;
                  },
                  get() {
                    throw e;
                  }
                }
              );
              const out = template(text, { missing: policy, returnAsFragments: fragments })(values);
              const expected = template(text, { returnAsFragments: fragments })();
              if (fragments) assert.deepEqual(arr(out), arr(expected));
              else assert.equal(out, expected);
            });
          }
          it(label + ' resolves before conversion and only once per name', () => {
            const calls = [];
            const x = {
              toString() {
                calls.push('coerce');
                return 'X';
              }
            };
            const values = {
              get a() {
                calls.push('a');
                return x;
              },
              get b() {
                calls.push('b');
                return 2;
              }
            };
            const out = template('${a}${b}${a}', { missing: policy, returnAsFragments: fragments })(values);
            assert.deepEqual(calls, fragments ? ['a', 'b'] : ['a', 'b', 'coerce', 'coerce']);
            if (fragments) {
              assert.equal(out[0], x);
              assert.equal(out[2], x);
            } else assert.equal(out, 'X2X');
          });
          it(label + ' retains literal special keys', () => {
            const r = template('${__proto__}${constructor}${user.name}', {
              missing: policy,
              returnAsFragments: fragments
            });
            const out = r(JSON.parse('{"__proto__":"P","constructor":"C","user.name":"N"}'));
            if (fragments) assert.deepEqual(arr(out), ['P', 'C', 'N']);
            else assert.equal(out, 'PCN');
          });
        }
      }
      for (const fragments of [false, true]) {
        for (const values of [
          undefined,
          null,
          0,
          false,
          'x',
          () => {},
          {},
          Object.create({ x: 1 }),
          Object.defineProperty({}, 'x', { value: 1 })
        ]) {
          it('preserves absent exact markers fragments=' + fragments + ' input=' + typeof values, () => {
            const out = template('A${ x }B${x}C${}${unfinished', { missing: 'preserve', returnAsFragments: fragments })(
              values
            );
            if (fragments) assert.deepEqual(arr(out), ['A', '${ x }', 'B', '${x}', 'C', '${unfinished']);
            else assert.equal(out, 'A${ x }B${x}C${unfinished');
          });
          it('throws for absent own enumerable x fragments=' + fragments + ' input=' + typeof values, () => {
            missing(() => template('${x}', { missing: 'throw', returnAsFragments: fragments })(values), 'x');
          });
        }
        it('preserves custom whitespace markers fragments=' + fragments, () => {
          const out = template('<% x %>|<%x%>|<%y%>', {
            startTag: '<%',
            endTag: '%>',
            missing: 'preserve',
            returnAsFragments: fragments
          })({ y: 0 });
          if (fragments) assert.deepEqual(arr(out), ['<% x %>', '|', '<%x%>', '|', 0]);
          else assert.equal(out, '<% x %>|<%x%>|0');
        });
        it('empty policy retains null missing slots fragments=' + fragments, () => {
          const out = template('${x}', { missing: 'empty', returnAsFragments: fragments })({});
          if (fragments) assert.deepEqual(arr(out), [null]);
          else assert.equal(out, '');
        });
        for (const policy of ['preserve', 'throw']) {
          it(policy + ' propagates getter and descriptor errors fragments=' + fragments, () => {
            const e = new Error('user');
            const r = template('${a}${b}', { missing: policy, returnAsFragments: fragments });
            assert.throws(
              () =>
                r({
                  get a() {
                    throw e;
                  }
                }),
              (x) => x === e
            );
            assert.throws(
              () =>
                r(
                  new Proxy(
                    {},
                    {
                      getOwnPropertyDescriptor() {
                        throw e;
                      }
                    }
                  )
                ),
              (x) => x === e
            );
          });
          it(policy + ' supports nested rendering without shared state fragments=' + fragments, () => {
            const r = template('${a}/${b}/${a}', { missing: policy, returnAsFragments: fragments });
            let inner;
            const out = r({
              get a() {
                inner = r({ a: 'inner', b: 1 });
                return 'outer';
              },
              b: 2
            });
            if (fragments) {
              assert.deepEqual(arr(out), ['outer', '/', 2, '/', 'outer']);
              assert.deepEqual(arr(inner), ['inner', '/', 1, '/', 'inner']);
            } else {
              assert.equal(out, 'outer/2/outer');
              assert.equal(inner, 'inner/1/inner');
            }
          });
        }
      }
      it('strict stops at first missing name without later getters or conversion', () => {
        const calls = [];
        const r = template('${a}/${b}/${a}/${c}', { missing: 'throw' });
        missing(
          () =>
            r({
              get a() {
                calls.push('a');
                return {
                  toString() {
                    calls.push('coerce');
                    return 'A';
                  }
                };
              },
              get c() {
                calls.push('c');
                throw new Error('late');
              }
            }),
          'b'
        );
        assert.deepEqual(calls, ['a']);
      });
      it('strict error fields are fresh and stable', () => {
        const r = template('${a"\nb}', { missing: 'throw' });
        let first, second;
        try {
          r({});
        } catch (e) {
          first = e;
        }
        try {
          r({});
        } catch (e) {
          second = e;
        }
        assert.notEqual(first, second);
        missing(() => {
          throw first;
        }, 'a"\nb');
      });
      it('strict repeats do not recheck descriptors or reread getters', () => {
        const calls = [];
        const values = new Proxy(
          { x: 'X' },
          {
            getOwnPropertyDescriptor(t, k) {
              calls.push('has:' + k);
              return Reflect.getOwnPropertyDescriptor(t, k);
            },
            get(t, k) {
              calls.push('get:' + k);
              return t[k];
            }
          }
        );
        assert.equal(template('${x}${x}', { missing: 'throw' })(values), 'XX');
        assert.deepEqual(calls, ['has:x', 'get:x']);
      });
      it('strict recovers after a missing render and accepts dynamic property additions', () => {
        const r = template('${a}${b}', { missing: 'throw' });
        missing(() => r({ a: 1 }), 'b');
        const values = {
          get a() {
            values.b = 'B';
            return 'A';
          }
        };
        assert.equal(r(values), 'AB');
        assert.equal(r({ a: 'C', b: 'D' }), 'CD');
      });
      it('strict detects property deleted by an earlier getter', () => {
        const values = {
          get a() {
            delete values.b;
            return 'A';
          },
          b: 'B'
        };
        missing(() => template('${a}${b}', { missing: 'throw' })(values), 'b');
      });
      for (const policy of ['preserve', 'throw']) {
        it(policy + ' returns fresh fragment arrays without leaking prior values', () => {
          const r = template('${x}/${y}', { missing: policy, returnAsFragments: true });
          const a = r({ x: 1, y: 2 });
          a[0] = 99;
          a.push('extra');
          assert.deepEqual(arr(r({ x: 3, y: 4 })), [3, '/', 4]);
          if (policy === 'preserve') assert.deepEqual(arr(r({})), ['${x}', '/', '${y}']);
        });
        it(policy + ' preserves raw symbols but throws converting symbols', () => {
          const symbol = Symbol('s');
          const values = { x: symbol };
          assert.equal(template('${x}', { missing: policy, returnAsFragments: true })(values)[0], symbol);
          typeError(() => template('${x}', { missing: policy })(values));
        });
        it(policy + ' propagates conversion exceptions by identity', () => {
          const e = new Error('coerce');
          const values = {
            x: {
              toString() {
                throw e;
              }
            }
          };
          assert.throws(
            () => template('${x}', { missing: policy })(values),
            (x) => x === e
          );
        });
      }
    });
    describe('one-shot render', () => {
      for (const fragments of [false, true])
        for (const policy of [undefined, 'empty', 'preserve', 'throw']) {
          it('matches compile-render fragments=' + fragments + ' policy=' + policy, () => {
            const values = { x: 'Michael', y: 42 };
            const options = { missing: policy, returnAsFragments: fragments };
            const a = template.render('Hi ${x}: ${y}/${x}', values, options);
            const b = template('Hi ${x}: ${y}/${x}', options)(values);
            if (fragments) assert.deepEqual(arr(a), arr(b));
            else assert.equal(a, b);
          });
        }
      it('supports omitted arguments, custom delimiters and missing inspection', () => {
        assert.equal(template.render(), '');
        assert.equal(template.render(null, null, null), '');
        assert.equal(template.render('[x]', { x: 1 }, { startTag: '[', endTag: ']' }), '1');
        missing(() => template.render('${x}', {}, { missing: 'throw' }), 'x');
      });
      it('snapshots options per call and does not cache values', () => {
        let calls = 0;
        const options = {
          get startTag() {
            calls++;
            return '[';
          },
          endTag: ']'
        };
        assert.equal(template.render('[x]', { x: 1 }, options), '1');
        assert.equal(template.render('[x]', { x: 2 }, options), '2');
        assert.equal(calls, 2);
      });
      it('does not require method this binding', () => {
        const { render } = template;
        assert.equal(render('${x}', { x: 'X' }), 'X');
      });
      it('propagates compile and user errors', () => {
        typeError(() => template.render(1, {}));
        typeError(() => template.render('x', {}, { missing: 'bad' }));
        const e = new Error('value');
        assert.throws(
          () =>
            template.render('${x}', {
              get x() {
                throw e;
              }
            }),
          (x) => x === e
        );
      });
      it('accepts cross-realm option and value objects', () => {
        const values = vm.runInNewContext('({x:"X"})');
        const options = vm.runInNewContext('({missing:"throw"})');
        assert.equal(template.render('${x}', values, options), 'X');
      });
    });
  });
};
