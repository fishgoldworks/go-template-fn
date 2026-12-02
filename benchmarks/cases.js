'use strict';

// Values are allocated outside the timed loops. Several shapes cycle on every call.
const values = [
  { a: 'Michael', b: 42, c: true },
  { a: 'Ko', b: 17, c: false },
  { a: '🌏', b: 0, c: '' },
  { a: 'longer replacement value', b: -1, c: null }
];
const many = Array.from({ length: 4 }, (_, n) => {
  const value = {};
  for (let i = 0; i < 100; i++) value['k' + i] = 'v' + n + '-' + i;
  return value;
});
const large = values.map((value) => {
  const result = Object.assign({}, value);
  for (let i = 0; i < 10000; i++) result['unused' + i] = i;
  return result;
});
const unique = (count) => Array.from({ length: count }, (_, i) => 'p${k' + i + '}').join('|');
const repeated = (count) => Array(count).fill('${a}').join('/');
const fragments = { outputMode: 'fragments' };
const cases = [
  { name: 'render constant', text: 'plain constant text', values },
  { name: 'render single only', text: '${a}', values },
  { name: 'render greeting', text: 'Hello ${a}!', values },
  { name: 'render three values', text: '${a} is ${b}: ${c}', values },
  { name: 'render 10 unique', text: unique(10), values: many },
  { name: 'render 100 unique', text: unique(100), values: many },
  { name: 'render 10 repeats', text: repeated(10), values },
  { name: 'render 1000 repeats', text: repeated(1000), values },
  { name: 'render missing all', text: unique(10), values: [{}, {}, {}, {}] },
  { name: 'render missing some', text: '${a} is ${b}: ${c}', values: [{ a: 'A' }, { b: 2 }, { c: false }, {}] },
  { name: 'render absent input', text: unique(10), values: [undefined, null, 5, false] },
  { name: 'render 10000 unused keys', text: 'Hello ${a}!', values: large },
  {
    name: 'render getter',
    text: '${a}/${a}',
    values: values.map((x) => ({
      get a() {
        return x.a;
      }
    }))
  },
  { name: 'render proxy', text: 'Hello ${a}!', values: values.map((x) => new Proxy(x, {})) },
  {
    name: 'render 10 repeated objects',
    text: repeated(10),
    values: values.map((x) => ({
      a: {
        toString() {
          return x.a;
        }
      }
    }))
  },
  {
    name: 'render 1000 repeated objects',
    text: repeated(1000),
    values: values.map((x) => ({
      a: {
        toString() {
          return x.a;
        }
      }
    }))
  },
  {
    name: 'render object conversion',
    text: '${a} is ${b}: ${a}',
    values: values.map((x) => ({
      a: {
        toString() {
          return x.a;
        }
      },
      b: x.b
    }))
  },
  { name: 'fragments greeting', text: 'Hello ${a}!', values, options: fragments },
  { name: 'fragments 10 unique', text: unique(10), values: many, options: fragments },
  { name: 'fragments 10 repeats', text: repeated(10), values, options: fragments },
  { name: 'fragments 1000 repeats', text: repeated(1000), values, options: fragments },
  { name: 'fragments constant', text: 'plain constant text', values, options: fragments },
  { name: 'compile plain', text: 'plain constant text', values, mode: 'compile' },
  { name: 'compile greeting', text: 'Hello ${a}!', values, mode: 'compile' },
  { name: 'compile 10 unique', text: unique(10), values: many, mode: 'compile' },
  { name: 'compile 3 unique', text: '${a} is ${b}: ${c}', values, mode: 'compile' },
  { name: 'compile 100 repeats', text: repeated(100), values, mode: 'compile' },
  {
    name: 'compile custom delimiters',
    text: 'Hello <% a %> / <% b %>',
    options: { startTag: '<%', endTag: '%>' },
    values,
    mode: 'compile'
  },
  { name: 'compile and render repeated', text: repeated(100), values, mode: 'both' },
  { name: 'compile and render greeting', text: 'Hello ${a}!', values, mode: 'both' }
];
module.exports = function benchmarkCases(template) {
  // Historical comparison fixtures select fragments with the 1.1.0 option.
  const fragmentOptions = Array.isArray(template('probe', fragments)()) ? fragments : { returnAsFragments: true };
  return cases.map((item) => (item.options === fragments ? { ...item, options: fragmentOptions } : item));
};
