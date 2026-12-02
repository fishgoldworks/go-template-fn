'use strict';

const preservePlaceholder = (_name, placeholder) => placeholder;

const assert = require('node:assert/strict');
const { describe, it } = require('node:test');
const { types } = require('node:util');
const entries = require('./helpers/entries')();

function output(actual, expected, fragments) {
  if (fragments) {
    assert.ok(Array.isArray(actual));
    assert.deepEqual(Array.from(actual), expected);
  } else {
    assert.equal(actual, expected);
  }
}

function missingError(call, name) {
  let caught;
  assert.throws(call, (error) => {
    // Native errors can originate in a different realm for the browser-global entries.
    assert.ok(types.isNativeError(error));
    assert.equal(error.name, 'MissingValueError');
    assert.equal(error.code, 'ERR_TEMPLATE_MISSING_VALUE');
    assert.equal(error.placeholderName, name);
    caught = error;
    return true;
  });
  return caught;
}

for (const [entry, template] of entries) {
  describe(entry + ' policy interactions', () => {
    it('preserves the first absence until the next render even when a later getter supplies that name', () => {
      for (const fragments of [false, true]) {
        for (const initial of ['absent', 'inherited', 'non-enumerable']) {
          const values = Object.create(initial === 'inherited' ? { x: 'inherited' } : null);
          if (initial === 'non-enumerable') {
            Object.defineProperty(values, 'x', { value: 'hidden', configurable: true });
          }
          let reads = 0;
          Object.defineProperty(values, 'y', {
            enumerable: true,
            get() {
              reads++;
              Object.defineProperty(values, 'x', { value: 'new', enumerable: true, configurable: true });
              return 'Y';
            }
          });
          const render = template('${ x }/${y}/${x}', {
            resolveMissing: preservePlaceholder,
            outputMode: fragments ? 'fragments' : 'string'
          });
          // Warm the absent-input result, then exercise a usable collection with side effects.
          output(render(), fragments ? ['${ x }', '/', '${y}', '/', '${x}'] : '${ x }/${y}/${x}', fragments);
          output(render(values), fragments ? ['${ x }', '/', 'Y', '/', '${x}'] : '${ x }/Y/${x}', fragments);
          output(render(values), fragments ? ['new', '/', 'Y', '/', 'new'] : 'new/Y/new', fragments);
          assert.equal(reads, 2);
        }
      }
    });

    it('strict mode preserves earlier user failures rather than preflighting later missing names', () => {
      const spoof = Object.freeze({ code: 'ERR_TEMPLATE_MISSING_VALUE', placeholderName: 'user-owned' });
      for (const fragments of [false, true]) {
        const render = template('${a}/${b}/${c}', {
          requiredNames: 'all',
          outputMode: fragments ? 'fragments' : 'string'
        });
        for (const sentinel of [undefined, null, false, 0, '', Symbol('failure'), spoof]) {
          for (const stage of ['descriptor', 'get']) {
            const calls = [];
            const values = new Proxy(
              { a: 'A' },
              {
                getOwnPropertyDescriptor(target, key) {
                  calls.push('descriptor:' + key);
                  if (stage === 'descriptor') throw sentinel;
                  return Reflect.getOwnPropertyDescriptor(target, key);
                },
                get(target, key) {
                  calls.push('get:' + key);
                  throw sentinel;
                }
              }
            );
            assert.throws(
              () => render(values),
              (error) => error === sentinel
            );
            assert.deepEqual(calls, stage === 'descriptor' ? ['descriptor:a'] : ['descriptor:a', 'get:a']);
          }
        }
        output(render({ a: 'A', b: 'B', c: 'C' }), fragments ? ['A', '/', 'B', '/', 'C'] : 'A/B/C', fragments);
      }
    });

    it('strict missing errors precede conversion errors without inspecting later descriptors', () => {
      for (const fragments of [false, true]) {
        const calls = [];
        const symbol = Symbol('conversion fails only after complete resolution');
        const target = { a: symbol, c: 'C' };
        const values = new Proxy(target, {
          getOwnPropertyDescriptor(object, key) {
            calls.push('descriptor:' + key);
            return Reflect.getOwnPropertyDescriptor(object, key);
          },
          get(object, key) {
            calls.push('get:' + key);
            return object[key];
          }
        });
        const render = template('${a}/${b}/${c}/${a}', {
          requiredNames: 'all',
          outputMode: fragments ? 'fragments' : 'string'
        });
        const first = missingError(() => render(values), 'b');
        assert.deepEqual(calls, ['descriptor:a', 'get:a', 'descriptor:b']);
        // User edits to a caught error must not change a later failure's structured fields.
        first.placeholderName = 'edited';
        Object.freeze(first);
        const second = missingError(() => render({}), 'a');
        assert.notEqual(first, second);
        target.b = undefined; // Supplied undefined is present, not an absent-property error.
        calls.length = 0;
        if (fragments) {
          const result = render(values);
          output(result, [symbol, '/', undefined, '/', 'C', '/', symbol], true);
          assert.equal(result[0], symbol);
          assert.equal(result[6], symbol);
        } else {
          assert.throws(
            () => render(values),
            (error) => error.name === 'TypeError'
          );
        }
        assert.deepEqual(calls, ['descriptor:a', 'get:a', 'descriptor:b', 'get:b', 'descriptor:c', 'get:c']);
      }
    });

    it('caught nested missing errors cannot corrupt a strict outer render or its later calls', () => {
      for (const fragments of [false, true]) {
        const render = template('${x}/${y}/${x}', {
          requiredNames: 'all',
          outputMode: fragments ? 'fragments' : 'string'
        });
        const errors = [];
        const inner = [];
        const converted = {
          toString() {
            errors.push(missingError(() => render({ y: 'nested' }), 'x'));
            inner.push(render({ x: 'inner', y: 'conversion' }));
            return 'outer';
          }
        };
        const outer = render({
          get x() {
            errors.push(missingError(() => render({ x: 'nested' }), 'y'));
            const result = render({ x: 'inner', y: 'getter' });
            if (fragments) Object.freeze(result);
            inner.push(result);
            return converted;
          },
          y: 'Y'
        });
        output(outer, fragments ? [converted, '/', 'Y', '/', converted] : 'outer/Y/outer', fragments);
        assert.equal(errors.length, fragments ? 1 : 3);
        assert.equal(new Set(errors).size, errors.length);
        output(inner[0], fragments ? ['inner', '/', 'getter', '/', 'inner'] : 'inner/getter/inner', fragments);
        if (fragments) {
          assert.equal(outer[0], converted);
          assert.equal(outer[4], converted);
          assert.notEqual(outer, inner[0]);
        } else {
          assert.deepEqual(inner.slice(1), ['inner/conversion/inner', 'inner/conversion/inner']);
        }
        output(
          render({ x: 'after', y: 'ok' }),
          fragments ? ['after', '/', 'ok', '/', 'after'] : 'after/ok/after',
          fragments
        );
      }
    });

    it('presence inspection follows live descriptor changes without reading values or sharing nested results', () => {
      const calls = [];
      let edited = false;
      let nested;
      const target = { a: 'A', b: 'B', c: 'C' };
      const values = new Proxy(target, {
        getOwnPropertyDescriptor(object, key) {
          calls.push(key);
          const descriptor = Reflect.getOwnPropertyDescriptor(object, key);
          if (key === 'a' && !edited) {
            edited = true;
            // All target properties are configurable. The returned descriptor is a valid
            // observation, not a promise that the property remains on the target later.
            delete object.a;
            Object.defineProperty(object, 'b', { enumerable: false });
            delete object.c;
            object.d = undefined;
            nested = template('${inner}/${gap}').findMissingNames({
              get inner() {
                return assert.fail('ordinary getter was invoked');
              }
            });
          }
          return descriptor;
        },
        get() {
          assert.fail('inspection read a value');
        },
        ownKeys() {
          assert.fail('inspection enumerated values');
        }
      });
      const text = '${a}/${b}/${a}/${c}/${d}';
      const result = template(text).findMissingNames(values);
      output(result, ['b', 'c'], true);
      assert.deepEqual(calls, ['a', 'b', 'c', 'd']);
      output(nested, ['gap'], true);
      nested.push('changed');
      Object.freeze(result);
      calls.length = 0;
      const next = template(text).findMissingNames(values);
      output(next, ['a', 'b', 'c'], true);
      assert.notEqual(next, result);
      assert.deepEqual(calls, ['a', 'b', 'c', 'd']);
    });

    it('presence inspection propagates falsy descriptor failures and does not guarantee a later strict render', () => {
      for (const sentinel of [undefined, null, false, 0, '', Symbol('descriptor failure')]) {
        const calls = [];
        const values = new Proxy(
          {},
          {
            getOwnPropertyDescriptor(object, key) {
              calls.push(key);
              if (key === 'b') throw sentinel;
            }
          }
        );
        assert.throws(
          () => template('${a}/${b}/${c}').findMissingNames(values),
          (error) => error === sentinel
        );
        assert.deepEqual(calls, ['a', 'b']);
        output(template('${a}/${b}/${c}').findMissingNames({ a: null, b: undefined, c: false }), [], true);
      }
      let reads = 0;
      const values = {
        get a() {
          reads++;
          delete this.b;
          return 'A';
        },
        b: 'B'
      };
      output(template('${a}/${b}').findMissingNames(values), [], true);
      assert.equal(reads, 0);
      missingError(() => template.render('${a}/${b}', values, { requiredNames: 'all' }), 'b');
      assert.equal(reads, 1);
    });

    it('one-shot rendering resnapshots changed policies and output modes before each values lookup', () => {
      const text = '${x}/${y}';
      const calls = [];
      const settings = { resolveMissing: preservePlaceholder, outputMode: 'string' };
      const options = new Proxy(settings, {
        get(object, key) {
          calls.push('option:' + key);
          return object[key];
        }
      });
      const data = { x: 'X' };
      const values = new Proxy(data, {
        getOwnPropertyDescriptor(object, key) {
          calls.push('descriptor:' + key);
          return Reflect.getOwnPropertyDescriptor(object, key);
        },
        get(object, key) {
          calls.push('get:' + key);
          return object[key];
        }
      });
      const optionReads = [
        'option:startTag',
        'option:endTag',
        'option:outputMode',
        'option:requiredNames',
        'option:resolveMissing'
      ];
      const incompleteReads = ['descriptor:x', 'get:x', 'descriptor:y'];
      assert.equal(template.render(text, values, options), 'X/${y}');
      assert.deepEqual(calls, [...optionReads, ...incompleteReads]);
      settings.requiredNames = 'all';
      settings.outputMode = 'fragments';
      calls.length = 0;
      missingError(() => template.render(text, values, options), 'y');
      assert.deepEqual(calls, [...optionReads, ...incompleteReads]);
      data.y = false;
      calls.length = 0;
      output(template.render(text, values, options), ['X', '/', false], true);
      assert.deepEqual(calls, [...optionReads, ...incompleteReads, 'get:y']);
      delete data.y;
      settings.requiredNames = undefined;
      settings.resolveMissing = undefined;
      settings.outputMode = 'string';
      calls.length = 0;
      assert.equal(template.render(text, values, options), 'X/');
      assert.deepEqual(calls, [...optionReads, ...incompleteReads]);
    });
  });
}
