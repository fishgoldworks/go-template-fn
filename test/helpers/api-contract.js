'use strict';

const preservePlaceholder = (_name, placeholder) => placeholder;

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
  const missingOptions = {
    preserve: { resolveMissing: preservePlaceholder },
    throw: { requiredNames: 'all' }
  };
  describe('API additions', function () {
    it('exports read-only compiler and one-shot render helpers', () => {
      const render = template.render;
      assert.deepEqual(Object.keys(template), ['render', 'template']);
      assert.equal(template.template, template);
      for (const [name, helper] of [
        ['render', render],
        ['template', template]
      ]) {
        for (const owner of [template, helper]) {
          assert.deepEqual(Object.getOwnPropertyDescriptor(owner, name), {
            value: helper,
            writable: false,
            configurable: false,
            enumerable: true
          });
          typeError(() => {
            owner[name] = () => 'replacement';
          });
          assert.equal(owner[name], helper);
        }
      }
      assert.equal(Object.prototype.hasOwnProperty.call(template, '_helpers'), false);
      assert.equal(Object.prototype.hasOwnProperty.call(template, 'throwMissing'), false);
    });

    describe('placeholder inspection', function () {
      it('reuses the compiled names with each input and protects the template from edits to snapshots', () => {
        const options = { startTag: '[', endTag: ']', requiredNames: 'all' };
        const renderer = template('Hi [ name ], order [id] for [name]', options);
        options.startTag = '<';

        assert.deepEqual(arr(renderer.placeholderNames), ['name', 'id']);
        assert.deepEqual(arr(renderer.findMissingNames({ name: undefined })), ['id']);
        const sample = Object.defineProperty({ id: 42 }, 'name', {
          enumerable: true,
          get() {
            throw Error('Inspection read an ordinary getter');
          }
        });
        assert.deepEqual(arr(renderer.findMissingNames(sample)), []);
        renderer.placeholderNames.push('other');
        assert.deepEqual(arr(renderer.placeholderNames), ['name', 'id']);
        assert.equal(renderer({ name: 'Guest', id: 42 }), 'Hi Guest, order 42 for Guest');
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
          assert.deepEqual(arr(template(text).findMissingNames({})), names)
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
            arr(template(text, { startTag, endTag }).findMissingNames(own(names[0], undefined))),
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
      it('exposes findMissingNames as the sole read-only missing-name query', () => {
        for (const renderer of [template('${x}'), template('plain')]) {
          assert.deepEqual(Object.getOwnPropertyDescriptor(renderer, 'findMissingNames'), {
            value: renderer.findMissingNames,
            writable: false,
            configurable: false,
            enumerable: false
          });
          assert.equal(renderer.missingNames, undefined);
        }
      });
      it('returns fresh mutable missing arrays', () => {
        const renderer = template('${x}${y}');
        const values = { x: 1 };
        const a = renderer.findMissingNames(values);
        a[0] = 'changed';
        assert.deepEqual(arr(renderer.findMissingNames(values)), ['y']);
        assert.notEqual(a, renderer.findMissingNames(values));
        const complete = { x: 1, y: 2 };
        assert.notEqual(renderer.findMissingNames(complete), renderer.findMissingNames(complete));
        const constant = template('plain');
        assert.notEqual(constant.findMissingNames({}), constant.findMissingNames({}));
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
        assert.deepEqual(arr(template('${x}/${y}/${x}/${z}').findMissingNames(values)), ['z']);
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
        assert.deepEqual(arr(template('${x}${y}${x}').findMissingNames(values)), ['y']);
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
          () => template('${x}').findMissingNames(values),
          (e) => e === error
        );
      });
      it('does not touch a revoked values proxy for a constant', () => {
        const p = Proxy.revocable({}, {});
        p.revoke();
        assert.deepEqual(arr(template('constant').findMissingNames(p.proxy)), []);
      });
      it('uses own enumerable properties, including shadowed methods', () => {
        const values = Object.create({ inherited: 1 });
        Object.defineProperty(values, 'hidden', { value: 1 });
        values.present = undefined;
        values.hasOwnProperty = null;
        values.propertyIsEnumerable = null;
        assert.deepEqual(
          arr(
            template('${inherited}${hidden}${present}${hasOwnProperty}${propertyIsEnumerable}').findMissingNames(values)
          ),
          ['inherited', 'hidden']
        );
      });
      it('accepts arrays, holes and null-prototype dictionaries', () => {
        // eslint-disable-next-line no-sparse-arrays -- Exercise a sparse input, not an explicit undefined element.
        assert.deepEqual(arr(template('${0}${1}${2}${length}').findMissingNames([0, , undefined])), ['1', 'length']);
        assert.deepEqual(
          arr(
            template('${__proto__}').findMissingNames(
              Object.assign(Object.create(null), JSON.parse('{"__proto__":null}'))
            )
          ),
          []
        );
      });
      it('does not confuse supplied empty/falsy values with absent names', () => {
        assert.deepEqual(
          arr(
            template('${a}${b}${c}${d}${e}').findMissingNames({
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
      it('requires a non-null object to inspect both named and constant templates', () => {
        for (const renderer of [template('${b}${a}${b}'), template('constant')]) {
          typeError(() => renderer.findMissingNames());
          for (const values of [undefined, null, 0, false, 'text', Symbol('x'), 1n, () => {}]) {
            typeError(() => renderer.findMissingNames(values));
          }
        }
      });
    });

    describe('missing value resolution', function () {
      it('uses literal replacement strings including empty and policy-like strings', () => {
        for (const replacement of ['throw', 'preserve', '', '[MISSING]']) {
          const options = { outputMode: 'fragments', resolveMissing: replacement };
          assert.deepEqual(arr(template('${a}/${b}/${a}', options)({ b: undefined })), [
            replacement,
            '/',
            undefined,
            '/',
            replacement
          ]);
          assert.equal(template('${x}/${x}', { resolveMissing: replacement })(), replacement + '/' + replacement);
        }
      });
      it('checks the presence of a retired output flag and reports its replacement', () => {
        for (const options of [{ returnAsFragments: true }, Object.create({ returnAsFragments: false })]) {
          assert.throws(
            () => template('${x}', options),
            (error) => error.name === 'TypeError' && /returnAsFragments.*outputMode/.test(error.message)
          );
        }
      });
      it('passes raw markers to a resolver in occurrence order and keeps its raw returns', () => {
        const seen = [];
        const raw = {};
        const render = template('${ x }/${y}/${x}', {
          outputMode: 'fragments',
          resolveMissing(name, placeholder) {
            seen.push([name, placeholder]);
            return name === 'x' ? raw : undefined;
          }
        });
        const result = render({});
        assert.deepEqual(seen, [
          ['x', '${ x }'],
          ['y', '${y}'],
          ['x', '${x}']
        ]);
        assert.equal(result[0], raw);
        assert.equal(result[2], undefined);
        assert.equal(result[4], raw);
      });
      for (const bad of [false, true, null, 1, {}, [], Symbol('x'), new String('throw')]) {
        it('rejects invalid missing resolver ' + typeof bad + ':' + String(bad), () => {
          typeError(() => template('plain', { resolveMissing: bad }));
          typeError(() => template(null, { resolveMissing: bad }));
        });
      }
      it('snapshots missing options once in documented option order', () => {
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
          get outputMode() {
            calls.push('fragments');
            return 'string';
          },
          get requiredNames() {
            calls.push('requiredNames');
            return [];
          },
          get resolveMissing() {
            calls.push('resolveMissing');
            return preservePlaceholder;
          }
        };
        const render = template('[x]', options);
        assert.deepEqual(calls, ['start', 'end', 'fragments', 'requiredNames', 'resolveMissing']);
        assert.equal(render({}), '[x]');
        assert.equal(calls.length, 5);
      });
      it('propagates missing option getter error', () => {
        const e = new Error('option');
        assert.throws(
          () =>
            template('plain', {
              get resolveMissing() {
                throw e;
              }
            }),
          (x) => x === e
        );
      });
      it('accepts inherited missing policies and snapshots mutation', () => {
        const options = Object.create({ requiredNames: ['y'], resolveMissing: preservePlaceholder });
        const render = template('${x}/${y}', options);
        options.requiredNames = 'all';
        options.resolveMissing = 'changed';
        assert.equal(render({ y: 'Y' }), '${x}/Y');
        missing(() => render({}), 'y');
      });
      for (const policy of [undefined, 'empty', 'preserve', 'throw']) {
        for (const fragments of [false, true]) {
          const label = policy + ' fragments=' + fragments;
          it(label + ' treats supplied undefined/null as present', () => {
            const r = template('${a}|${b}|${c}|${d}|${e}', {
              ...missingOptions[policy],
              outputMode: fragments ? 'fragments' : 'string'
            });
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
              const out = template(text, {
                ...missingOptions[policy],
                outputMode: fragments ? 'fragments' : 'string'
              })(values);
              const expected = template(text, { outputMode: fragments ? 'fragments' : 'string' })();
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
            const out = template('${a}${b}${a}', {
              ...missingOptions[policy],
              outputMode: fragments ? 'fragments' : 'string'
            })(values);
            assert.deepEqual(calls, fragments ? ['a', 'b'] : ['a', 'b', 'coerce', 'coerce']);
            if (fragments) {
              assert.equal(out[0], x);
              assert.equal(out[2], x);
            } else assert.equal(out, 'X2X');
          });
          it(label + ' retains literal special keys', () => {
            const r = template('${__proto__}${constructor}${user.name}', {
              ...missingOptions[policy],
              outputMode: fragments ? 'fragments' : 'string'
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
            const out = template('A${ x }B${x}C${}${unfinished', {
              resolveMissing: preservePlaceholder,
              outputMode: fragments ? 'fragments' : 'string'
            })(values);
            if (fragments) assert.deepEqual(arr(out), ['A', '${ x }', 'B', '${x}', 'C', '${unfinished']);
            else assert.equal(out, 'A${ x }B${x}C${unfinished');
          });
          it('throws for absent own enumerable x fragments=' + fragments + ' input=' + typeof values, () => {
            missing(
              () =>
                template('${x}', {
                  requiredNames: 'all',
                  outputMode: fragments ? 'fragments' : 'string'
                })(values),
              'x'
            );
          });
        }
        it('preserves custom whitespace markers fragments=' + fragments, () => {
          const out = template('<% x %>|<%x%>|<%y%>', {
            startTag: '<%',
            endTag: '%>',
            resolveMissing: preservePlaceholder,
            outputMode: fragments ? 'fragments' : 'string'
          })({ y: 0 });
          if (fragments) assert.deepEqual(arr(out), ['<% x %>', '|', '<%x%>', '|', 0]);
          else assert.equal(out, '<% x %>|<%x%>|0');
        });
        it('empty policy retains null missing slots fragments=' + fragments, () => {
          const out = template('${x}', { resolveMissing: undefined, outputMode: fragments ? 'fragments' : 'string' })(
            {}
          );
          if (fragments) assert.deepEqual(arr(out), [null]);
          else assert.equal(out, '');
        });
        for (const policy of ['preserve', 'throw']) {
          it(policy + ' propagates getter and descriptor errors fragments=' + fragments, () => {
            const e = new Error('user');
            const r = template('${a}${b}', {
              ...missingOptions[policy],
              outputMode: fragments ? 'fragments' : 'string'
            });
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
            const r = template('${a}/${b}/${a}', {
              ...missingOptions[policy],
              outputMode: fragments ? 'fragments' : 'string'
            });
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
        const r = template('${a}/${b}/${a}/${c}', { requiredNames: 'all' });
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
        const r = template('${a"\nb}', { requiredNames: 'all' });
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
        assert.equal(template('${x}${x}', { requiredNames: 'all' })(values), 'XX');
        assert.deepEqual(calls, ['has:x', 'get:x']);
      });
      it('strict recovers after a missing render and accepts dynamic property additions', () => {
        const r = template('${a}${b}', { requiredNames: 'all' });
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
        missing(() => template('${a}${b}', { requiredNames: 'all' })(values), 'b');
      });
      for (const policy of ['preserve', 'throw']) {
        it(policy + ' returns fresh fragment arrays without leaking prior values', () => {
          const r = template('${x}/${y}', { ...missingOptions[policy], outputMode: 'fragments' });
          const a = r({ x: 1, y: 2 });
          a[0] = 99;
          a.push('extra');
          assert.deepEqual(arr(r({ x: 3, y: 4 })), [3, '/', 4]);
          if (policy === 'preserve') assert.deepEqual(arr(r({})), ['${x}', '/', '${y}']);
        });
        it(policy + ' preserves raw symbols but throws converting symbols', () => {
          const symbol = Symbol('s');
          const values = { x: symbol };
          assert.equal(template('${x}', { ...missingOptions[policy], outputMode: 'fragments' })(values)[0], symbol);
          typeError(() => template('${x}', { ...missingOptions[policy] })(values));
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
            () => template('${x}', { ...missingOptions[policy] })(values),
            (x) => x === e
          );
        });
      }
    });
    describe('one-shot render', () => {
      for (const fragments of [false, true])
        for (const policy of [undefined, 'empty', 'preserve', 'throw']) {
          it('matches compile-render fragments=' + fragments + ' policy=' + policy, () => {
            const values = { x: 'Box', y: 42 };
            const options = { ...missingOptions[policy], outputMode: fragments ? 'fragments' : 'string' };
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
        missing(() => template.render('${x}', {}, { requiredNames: 'all' }), 'x');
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
        typeError(() => template.render('x', {}, { resolveMissing: 1 }));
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
        const options = vm.runInNewContext('({resolveMissing: function (name, placeholder) { return placeholder; }})');
        assert.equal(template.render('${x}', values, options), 'X');
      });
    });
  });
};
