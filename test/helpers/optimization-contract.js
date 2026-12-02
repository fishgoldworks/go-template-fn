'use strict';
const assert = require('node:assert/strict');
const { describe, it } = require('node:test');

module.exports = function optimizationContract(template) {
  describe('optimization semantic guards', function () {
    const reference = require('./reference');
    const layouts = [
      'L${a}R',
      'L${a}/${a}R',
      'L${a}/${b}R',
      'L${a}/${b}/${c}R',
      'L${a}/${b}/${c}/${d}R',
      'L${a}/${b}/${a}/${c}R'
    ];
    for (const text of layouts) {
      for (const [label, values] of [
        ['nullish', undefined],
        ['null', null],
        ['number', 7],
        ['function collection', Object.assign(function () {}, { a: 'ignored' })],
        ['all missing', {}],
        ['first only', { a: 'A' }],
        ['second only', { b: 'B' }],
        ['third only', { c: 'C' }],
        ['null and undefined', { a: null, b: undefined, c: null }],
        ['all set', { a: 'A', b: 'B', c: 'C', d: 'D' }],
        ['inherited', Object.create({ a: 'bad', b: 'bad', c: 'bad', d: 'bad' })],
        ['hidden', Object.defineProperties({}, { a: { value: 'bad' }, b: { value: 'bad' }, c: { value: 'bad' } })]
      ]) {
        it(label + ' stays equivalent on ' + text, function () {
          const expected = reference(text, values, '${', '}');
          const render = template(text);
          assert.equal(render(values), expected.join(''));
          assert.equal(render(values), expected.join(''));
          assert.deepEqual(Array.from(template(text, { outputMode: 'fragments' })(values)), expected);
        });
      }
      it('does not enumerate the input on ' + text, function () {
        const values = new Proxy(
          { a: 'A', b: 'B', c: 'C', d: 'D' },
          {
            ownKeys() {
              throw new Error('must not enumerate');
            }
          }
        );
        assert.equal(template(text)(values), reference(text, values, '${', '}').join(''));
      });
      it('propagates descriptor errors on ' + text, function () {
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
          () => template(text)(values),
          (e) => e === error
        );
      });
    }
    for (const [label, value] of [
      ['empty', ''],
      ['number', 4],
      ['zero', 0],
      ['negative zero', -0],
      ['NaN', NaN],
      ['infinity', Infinity],
      ['boolean', false],
      ['true', true],
      ['bigint', 120n],
      ['null', null],
      ['undefined', undefined],
      ['function', function value() {}],
      ['boxed string', new String('boxed')],
      ['boxed number', new Number(3)],
      ['date', new Date(0)]
    ]) {
      it('repeated ' + label + ' uses the same conversion as fragment joining', function () {
        const text = 'a${}b${x}c${ }d${x}${x}e${}';
        const expected = reference(text, { x: value }, '${', '}');
        assert.equal(template(text)({ x: value }), expected.join(''));
      });
    }
    for (const [name, text, expected] of [
      ['single', '${a}', 'A'],
      ['prefix', 'left ${a}', 'left A'],
      ['suffix', '${a} right', 'A right'],
      ['both', 'left ${a} right', 'left A right'],
      ['empty markers', 'x${}y${a}z${ }w', 'xyAzw'],
      ['repeat', '${a}|${a}', 'A|A'],
      ['two', '${a}|${b}', 'A|B'],
      ['three', '${a}|${b}|${c}', 'A|B|C'],
      ['multi-repeat', '${a}|${b}|${a}|${c}|${a}', 'A|B|A|C|A']
    ]) {
      it(name + ' resolves all getters before any string conversion', function () {
        const events = [];
        const values = {};
        for (const key of ['a', 'b', 'c']) {
          Object.defineProperty(values, key, {
            enumerable: true,
            get() {
              events.push('get ' + key);
              return {
                [Symbol.toPrimitive](hint) {
                  events.push('convert ' + key + ' ' + hint);
                  return key.toUpperCase();
                }
              };
            }
          });
        }
        assert.equal(template(text)(values), expected);
        const getEvents = events.filter((x) => x.startsWith('get '));
        assert.deepEqual(events.slice(0, getEvents.length), getEvents);
        assert.ok(events.filter((x) => x.startsWith('convert ')).every((x) => x.endsWith(' string')));
      });
      it(name + ' keeps state isolated after a conversion throws', function () {
        const render = template(text);
        const error = new Error('conversion failure');
        assert.throws(
          () =>
            render({
              a: {
                toString() {
                  throw error;
                }
              },
              b: 'B',
              c: 'C'
            }),
          (e) => e === error
        );
        assert.equal(render({ a: 'A', b: 'B', c: 'C' }), expected);
      });
      it(name + ' supports reentrant string conversion', function () {
        const render = template(text);
        let inner;
        const actual = render({
          a: {
            toString() {
              inner = render({ a: 'A', b: 'B', c: 'C' });
              return 'A';
            }
          },
          b: 'B',
          c: 'C'
        });
        assert.equal(actual, expected);
        assert.equal(inner, expected);
      });
      it(name + ' never coerces raw fragments', function () {
        const bad = {
          [Symbol.toPrimitive]() {
            throw new Error('do not coerce');
          }
        };
        const output = template(text, { outputMode: 'fragments' })({ a: bad, b: bad, c: bad });
        assert.ok(Array.isArray(output));
        assert.ok(Array.from(output).includes(bad));
      });
      it(name + ' does not reuse fragment arrays or prior values', function () {
        const render = template(text, { outputMode: 'fragments' });
        const absent = Array.from(render());
        const first = render({ a: 'A', b: 'B', c: 'C' });
        first.fill('corrupted');
        first.push('extra');
        assert.deepEqual(Array.from(render()), absent);
        assert.equal(Array.from(render({ a: 'A', b: 'B', c: 'C' })).join(''), expected);
      });
    }
    for (const text of ['${a}${b}', '${a}${b}${a}', '${a}${b}${c}', '${a}${b}${c}${d}']) {
      it('lookup errors precede earlier conversion errors: ' + text, function () {
        const error = new Error('later getter');
        assert.throws(
          () =>
            template(text)({
              a: Symbol('conversion would throw'),
              get b() {
                throw error;
              }
            }),
          (e) => e === error
        );
      });
      it('later getters can change previously resolved object conversion: ' + text, function () {
        const object = {
          text: 'old',
          toString() {
            return this.text;
          }
        };
        const values = {
          a: object,
          get b() {
            object.text = 'new';
            return 'B';
          },
          c: 'C',
          d: 'D'
        };
        const expected = text
          .replaceAll('${a}', 'new')
          .replaceAll('${b}', 'B')
          .replaceAll('${c}', 'C')
          .replaceAll('${d}', 'D');
        assert.equal(template(text)(values), expected);
      });
    }
    for (const [label, value] of [
      ['symbol', Symbol('s')],
      ['boxed symbol', Object(Symbol('s'))],
      [
        'object returning symbol',
        {
          [Symbol.toPrimitive]() {
            return Symbol('s');
          }
        }
      ]
    ]) {
      for (const text of ['${a}', 'left ${a} right', '${a}/${b}', '${a}/${a}', '${a}${b}${c}']) {
        it('rejects ' + label + ' in string output ' + text, function () {
          assert.throws(
            () => template(text)({ a: value, b: 'B', c: 'C' }),
            (e) => e.name === 'TypeError'
          );
        });
      }
    }
    it('performs repeated conversion in output order, not grouped by name', function () {
      const seen = [];
      const values = {
        a: {
          toString() {
            seen.push('a');
            return 'A';
          }
        },
        b: {
          toString() {
            seen.push('b');
            return 'B';
          }
        }
      };
      assert.equal(template('${a}/${b}/${a}/${b}')(values), 'A/B/A/B');
      assert.deepEqual(seen, ['a', 'b', 'a', 'b']);
    });
    it('converts a repeated object for every occurrence, not once per distinct name', function () {
      let count = 0;
      const value = {
        toString() {
          return String(++count);
        }
      };
      assert.equal(template('${a}${a}${a}${a}')({ a: value }), '1234');
    });
    it('resolves a repeated object getter once but converts its result per occurrence', function () {
      let reads = 0;
      let conversions = 0;
      const value = {
        toString() {
          conversions++;
          return 'A';
        }
      };
      const result = template('${a}/${a}/${a}')({
        get a() {
          reads++;
          return value;
        }
      });
      assert.equal(result, 'A/A/A');
      assert.equal(reads, 1);
      assert.equal(conversions, 3);
    });
    it('converts a repeated function value separately at each occurrence', function () {
      let count = 0;
      const value = function () {};
      value.toString = function () {
        return String(++count);
      };
      assert.equal(template('${a}${a}${a}')({ a: value }), '123');
    });
    it('supports cyclic array values in string output', function () {
      const value = ['A'];
      value.push(value);
      assert.equal(template('${a}/${a}')({ a: value }), 'A,/A,');
    });
    it('uses string-hint conversion fallback rather than default-hint addition', function () {
      const value = {
        toString() {
          return 'string';
        },
        valueOf() {
          return 'default';
        }
      };
      assert.equal(template('${a}/${a}')({ a: value }), 'string/string');
    });
    it('does not skip descriptors or getters when the output will be empty', function () {
      const events = [];
      const values = new Proxy(
        { a: null, b: undefined },
        {
          getOwnPropertyDescriptor(target, key) {
            events.push('own ' + key);
            return Object.getOwnPropertyDescriptor(target, key);
          },
          get(target, key) {
            events.push('get ' + key);
            return target[key];
          }
        }
      );
      assert.equal(template('${a}${b}${a}')(values), '');
      assert.deepEqual(events, ['own a', 'get a', 'own b', 'get b']);
    });
  });
};
