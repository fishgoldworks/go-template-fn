'use strict';

const assert = require('node:assert/strict');
const { describe, it } = require('node:test');
const entries = require('./helpers/entries')();

// Known occurrence lists select each default string renderer without parsing source text
// in the test oracle. Raw output is compared slot-by-slot, retaining reference identity.
const layouts = [
  ['single', ['a']],
  ['repeated', ['a', 'a', 'a']],
  ['double', ['a', 'b']],
  ['triple', ['a', 'b', 'c']],
  ['general distinct', ['a', 'b', 'c', 'd']],
  ['general repeated', ['a', 'b', 'a', 'c']]
];
function text(names) {
  return '<' + names.map((name) => '${' + name + '}').join('/') + '>';
}
function slots(names, values) {
  const result = ['<'];
  names.forEach((name, index) => {
    if (index) result.push('/');
    result.push(values[name]);
  });
  result.push('>');
  return result;
}
function output(actual, expected, fragments, message) {
  if (fragments) {
    assert.ok(Array.isArray(actual), message);
    assert.equal(actual.length, expected.length, message);
    expected.forEach((value, index) => assert.ok(Object.is(actual[index], value), message + ': slot ' + index));
  } else {
    assert.equal(actual, expected.join(''), message);
  }
}
function throwsSame(action, expected, message) {
  let didThrow = false;
  let actual;
  try {
    action();
  } catch (error) {
    didThrow = true;
    actual = error;
  }
  assert.equal(didThrow, true, message + ': must throw');
  assert.ok(Object.is(actual, expected), message + ': thrown value identity');
}
function values(prefix) {
  return { a: prefix + 'A', b: prefix + 'B', c: prefix + 'C', d: prefix + 'D' };
}

for (const [label, template] of entries) {
  describe(label + ' renderer state contracts', () => {
    it('keeps distinct inner and outer results during reentrant conversion', () => {
      for (const [shape, names] of layouts) {
        const render = template(text(names));
        const nested = [];
        const outer = values('outer');
        let conversions = 0;
        outer.a = {
          [Symbol.toPrimitive](hint) {
            assert.equal(hint, 'string', shape);
            conversions++;
            nested.push(render(values('inner')));
            return 'outerA';
          }
        };
        output(render(outer), slots(names, values('outer')), false, shape);
        assert.equal(conversions, names.filter((name) => name === 'a').length, shape);
        assert.deepEqual(nested, Array(conversions).fill(slots(names, values('inner')).join('')), shape);
        output(render(values('next')), slots(names, values('next')), false, shape);
      }
    });

    it('a caught nested getter failure cannot poison the outer render', () => {
      for (const [shape, names] of layouts) {
        for (const fragments of [false, true]) {
          const render = template(text(names), { outputMode: fragments ? 'fragments' : 'string' });
          let reads = 0;
          const outer = values('outer');
          Object.defineProperty(outer, 'a', {
            enumerable: true,
            get() {
              reads++;
              throwsSame(
                () =>
                  render({
                    get a() {
                      throw undefined;
                    }
                  }),
                undefined,
                shape
              );
              output(render(values('inner')), slots(names, values('inner')), fragments, shape);
              return 'outerA';
            }
          });
          output(render(outer), slots(names, values('outer')), fragments, shape);
          assert.equal(reads, 1, shape);
          output(render(values('next')), slots(names, values('next')), fragments, shape);
        }
      }
    });

    it('nested raw output can be edited and frozen without corrupting the outer output', () => {
      const render = template('${a}/${b}/${a}/${c}', { outputMode: 'fragments' });
      const object = Object.freeze({ id: 'outer' });
      let inner;
      const outer = render({
        a: object,
        get b() {
          inner = render({ a: 'innerA', b: 'innerB', c: 'innerC' });
          inner.fill('changed');
          return 'outerB';
        },
        c: 'outerC'
      });
      output(outer, [object, '/', 'outerB', '/', object, '/', 'outerC'], true, 'outer');
      assert.notEqual(outer, inner);
      Object.freeze(inner);
      Object.freeze(outer);
      output(render({ a: 'nextA' }), ['nextA', '/', null, '/', 'nextA', '/', null], true, 'next');
      const secondRenderer = template('${a}/${b}/${a}/${c}', { outputMode: 'fragments' });
      output(secondRenderer(), [null, '/', null, '/', null, '/', null], true, 'separate compilation');
    });

    it('reacquires conversion methods at each repeated output position', () => {
      for (const names of [
        ['a', 'a', 'a'],
        ['a', 'b', 'a', 'a']
      ]) {
        const seen = [];
        let read = 0;
        const object = Object.defineProperty({}, Symbol.toPrimitive, {
          get() {
            const occurrence = ++read;
            seen.push('method ' + occurrence);
            return function (hint) {
              assert.equal(this, object);
              assert.equal(hint, 'string');
              seen.push('convert ' + occurrence);
              return 'A' + occurrence;
            };
          }
        });
        const actual = template(text(names))({ a: object, b: 'B' });
        assert.equal(actual, names.length === 3 ? '<A1/A2/A3>' : '<A1/B/A2/A3>');
        assert.deepEqual(seen, ['method 1', 'convert 1', 'method 2', 'convert 2', 'method 3', 'convert 3']);
      }
    });

    it('ordinary string conversion preserves receiver and fallback order', () => {
      for (const [shape, names] of layouts) {
        const seen = [];
        const object = {
          [Symbol.toPrimitive]: null,
          get toString() {
            seen.push('get toString');
            return function () {
              assert.equal(this, object, shape);
              seen.push('call toString');
              return {};
            };
          },
          get valueOf() {
            seen.push('get valueOf');
            return function () {
              assert.equal(this, object, shape);
              seen.push('call valueOf');
              return 7;
            };
          }
        };
        output(
          template(text(names))({ ...values(''), a: object }),
          slots(names, { ...values(''), a: 7 }),
          false,
          shape
        );
        const perOccurrence = ['get toString', 'call toString', 'get valueOf', 'call valueOf'];
        assert.deepEqual(
          seen,
          names.filter((name) => name === 'a').flatMap(() => perOccurrence),
          shape
        );
      }
    });

    it('nullish conversion results are text, not missing supplied values', () => {
      for (const [shape, names] of layouts) {
        for (const primitive of [undefined, null, false, 0]) {
          const object = {
            [Symbol.toPrimitive]() {
              return primitive;
            }
          };
          const render = template(text(names));
          output(
            render({ ...values(''), a: object }),
            slots(names, { ...values(''), a: String(primitive) }),
            false,
            shape
          );
          // Supplied null/undefined remain empty, unlike an object's conversion result.
          output(render({ ...values(''), a: primitive }), slots(names, { ...values(''), a: primitive }), false, shape);
        }
      }
    });

    it('conversion cannot change which already-resolved collection values are rendered', () => {
      for (const [shape, names] of layouts) {
        const events = [];
        const target = values('old');
        const object = {
          [Symbol.toPrimitive]() {
            events.push('convert a');
            Object.assign(target, values('replaced'));
            return 'oldA';
          }
        };
        target.a = object;
        const proxy = new Proxy(target, {
          getOwnPropertyDescriptor(target, name) {
            events.push('own ' + name);
            return Reflect.getOwnPropertyDescriptor(target, name);
          },
          get(target, name, receiver) {
            assert.equal(receiver, proxy, shape);
            events.push('get ' + name);
            return Reflect.get(target, name, receiver);
          },
          ownKeys() {
            throw new Error('must not enumerate');
          }
        });
        output(template(text(names))(proxy), slots(names, values('old')), false, shape);
        const distinct = [...new Set(names)];
        assert.deepEqual(
          events,
          [
            ...distinct.flatMap((name) => ['own ' + name, 'get ' + name]),
            ...names.filter((name) => name === 'a').map(() => 'convert a')
          ],
          shape
        );
      }
    });

    it('checks numeric names in template order and uses get rather than descriptor values', () => {
      const events = [];
      const target = { 0: 'zero', 1: 'one', 2: 'two' };
      const proxy = new Proxy(target, {
        getOwnPropertyDescriptor(_, name) {
          events.push('own ' + name);
          return { enumerable: true, configurable: true, value: 'descriptor-only' };
        },
        get(target, name, receiver) {
          events.push('get ' + name);
          assert.equal(receiver, proxy);
          return Reflect.get(target, name, receiver);
        },
        ownKeys() {
          throw new Error('must not enumerate');
        }
      });
      assert.equal(template('${2}/${0}/${2}/${1}')(proxy), 'two/zero/two/one');
      assert.deepEqual(events, ['own 2', 'get 2', 'own 0', 'get 0', 'own 1', 'get 1']);
    });

    it('preserves falsy thrown values and stops before later work', () => {
      const sentinels = [undefined, null, false, 0, '', Symbol('failure')];
      for (const [shape, names] of layouts) {
        const render = template(text(names));
        for (const sentinel of sentinels) {
          for (const stage of ['descriptor', 'getter', 'conversion']) {
            const events = [];
            const target = values('');
            target.a = {
              [Symbol.toPrimitive]() {
                events.push('convert a');
                throw sentinel;
              }
            };
            const input = new Proxy(target, {
              getOwnPropertyDescriptor(target, name) {
                events.push('own ' + name);
                if (stage === 'descriptor') throw sentinel;
                return Reflect.getOwnPropertyDescriptor(target, name);
              },
              get(target, name, receiver) {
                events.push('get ' + name);
                if (stage === 'getter') throw sentinel;
                return Reflect.get(target, name, receiver);
              }
            });
            throwsSame(() => render(input), sentinel, shape + ' ' + stage);
            const expected =
              stage === 'descriptor'
                ? ['own a']
                : stage === 'getter'
                  ? ['own a', 'get a']
                  : [...[...new Set(names)].flatMap((name) => ['own ' + name, 'get ' + name]), 'convert a'];
            assert.deepEqual(events, expected, shape + ' ' + stage);
            output(render(values('next')), slots(names, values('next')), false, shape);
          }
        }
      }
    });

    it('empty-output caching never suppresses subsequent descriptor checks', () => {
      for (const [shape, names] of layouts) {
        const render = template(text(names));
        output(render(), slots(names, {}), false, shape);
        output(render(null), slots(names, {}), false, shape);
        let reads = 0;
        const input = new Proxy(
          {},
          {
            getOwnPropertyDescriptor() {
              reads++;
              throw false;
            }
          }
        );
        throwsSame(() => render(input), false, shape);
        assert.equal(reads, 1, shape);
        output(render(values('next')), slots(names, values('next')), false, shape);
        output(render(), slots(names, {}), false, shape);
      }
    });

    it('raw revoked values retain identity and string failures do not poison later calls', () => {
      for (const [shape, names] of layouts) {
        for (const target of [{}, function () {}]) {
          const { proxy, revoke } = Proxy.revocable(target, {});
          revoke();
          const input = { ...values(''), a: proxy };
          const raw = template(text(names), { outputMode: 'fragments' });
          output(raw(input), slots(names, input), true, shape);
          const render = template(text(names));
          assert.throws(
            () => render(input),
            (error) => error.name === 'TypeError',
            shape
          );
          output(render(values('next')), slots(names, values('next')), false, shape);
          output(raw(input), slots(names, input), true, shape);
        }
      }
    });
  });
}
