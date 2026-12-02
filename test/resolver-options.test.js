'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const template = require('../src/template');

test('outputMode chooses fragments and snapshots the resolver with the other compilation options', () => {
  const options = {
    startTag: '[[',
    endTag: ']]',
    outputMode: 'fragments',
    resolveMissing: 'throw'
  };
  const renderer = template('Count: [[count]] ([[unit]])', options);
  options.outputMode = 'string';
  options.resolveMissing = 'changed';
  const first = renderer({ count: 0 });
  assert.deepEqual(first, ['Count: ', 0, ' (', 'throw', ')']);
  assert.notEqual(renderer({ count: 0 }), first);
  assert.equal(template.render('Count: [[count]] ([[unit]])', { count: 0 }, options), 'Count: 0 (changed)');
});

test('a resolver visits each missing occurrence in order using its own exact marker', () => {
  const calls = [];
  const values = Object.create(null);
  let reads = 0;
  Object.defineProperty(values, 'shown', {
    enumerable: true,
    get() {
      reads++;
      return undefined;
    }
  });
  const v = {};
  const renderer = template('[[ __proto__ ]]/[[shown]]/[[ y ]]/[[__proto__]]/[[shown]]', {
    startTag: '[[',
    endTag: ']]',
    outputMode: 'fragments',
    resolveMissing(name, placeholder) {
      assert.equal(this, undefined);
      calls.push([name, placeholder]);
      // Supplying an already observed missing name cannot change its presence in this render.
      values.__proto__ = 'later';
      return name === 'y' ? v : placeholder;
    }
  });

  const result = renderer(values);
  assert.deepEqual(result, ['[[ __proto__ ]]', '/', undefined, '/', v, '/', '[[__proto__]]', '/', undefined]);
  assert.equal(result[4], v);
  assert.deepEqual(calls, [
    ['__proto__', '[[ __proto__ ]]'],
    ['y', '[[ y ]]'],
    ['__proto__', '[[__proto__]]']
  ]);
  assert.equal(reads, 1);
  assert.deepEqual(renderer(values), ['later', '/', undefined, '/', v, '/', 'later', '/', undefined]);
  assert.equal(reads, 2);
});

test('resolver failures stop resolution and propagate unchanged before string conversion', () => {
  const sentinel = Object.freeze({ failure: true });
  const calls = [];
  const renderer = template('${a}/${b}/${c}', {
    resolveMissing(name) {
      calls.push(name);
      throw sentinel;
    }
  });
  assert.throws(
    () =>
      renderer({
        a: Symbol('conversion fails after resolution'),
        get c() {
          return assert.fail('read a later getter after a resolver failure');
        }
      }),
    (error) => error === sentinel
  );
  assert.deepEqual(calls, ['b']);
});

test('the default and empty-string resolver have distinct raw-fragment results', () => {
  assert.deepEqual(template('${gap}', { outputMode: 'fragments' })({}), [null]);
  assert.deepEqual(template('${gap}', { outputMode: 'fragments', resolveMissing: '' })({}), ['']);
  assert.deepEqual(template('${gap}', { outputMode: 'fragments', resolveMissing: () => undefined })({}), [undefined]);
  assert.equal(template('${gap}', { outputMode: 'string', resolveMissing: (_name, marker) => marker })(), '${gap}');
  assert.equal(template('plain', { resolveMissing: () => assert.fail('called for literal text') })(), 'plain');
});

test('validates compilation options and identifies the replacement for the retired fragment flag', () => {
  assert.throws(() => template('plain', { outputMode: false }), { name: 'TypeError', message: /outputMode/ });
  assert.throws(() => template('plain', { resolveMissing: null }), { name: 'TypeError', message: /resolveMissing/ });
  for (const options of [{ returnAsFragments: undefined }, Object.create({ returnAsFragments: false })]) {
    assert.throws(() => template('plain', options), { name: 'TypeError', message: /returnAsFragments.*outputMode/ });
  }
});

test('all required names report a fresh structured error at the first absent occurrence', () => {
  const render = template('${item}/${unit}', { requiredNames: 'all' });
  assert.equal(render({ item: 'Box', unit: undefined }), 'Box/');
  let previous;
  for (let i = 0; i < 2; i++) {
    assert.throws(
      () => render({ item: 'Box' }),
      (error) => {
        assert.equal(error.name, 'MissingValueError');
        assert.equal(error.code, 'ERR_TEMPLATE_MISSING_VALUE');
        assert.equal(error.placeholderName, 'unit');
        assert.notEqual(error, previous);
        previous = error;
        return true;
      }
    );
  }
});

test('a selected required name cannot be filled by a resolver', () => {
  assert.equal(Object.hasOwn(template, 'throwMissing'), false);
  const calls = [];
  const renderer = template('${caption}/${state}/${count}', {
    requiredNames: ['state'],
    resolveMissing(name, marker) {
      calls.push([name, marker]);
      return name === 'count' ? 0 : '—';
    }
  });
  assert.throws(() => renderer({}), { code: 'ERR_TEMPLATE_MISSING_VALUE', placeholderName: 'state' });
  assert.deepEqual(calls, [['caption', '${caption}']]);
  assert.equal(renderer({ state: 'Ready' }), '—/Ready/0');
  assert.deepEqual(renderer.findMissingNames({}), ['caption', 'state', 'count']);
  assert.deepEqual(calls, [
    ['caption', '${caption}'],
    ['caption', '${caption}'],
    ['count', '${count}']
  ]);
});

test('requiredNames is snapshotted and uses exact compiled names including special keys', () => {
  const names = Object.freeze(['__proto__', 'state', 'state']);
  const options = { startTag: '[[', endTag: ']]', requiredNames: names, resolveMissing: 'throw' };
  const render = template('[[ state ]]/[[__proto__]]/[[label]]', options);
  options.requiredNames = [];
  const values = Object.create(null);
  values.state = null;
  values.__proto__ = undefined;
  assert.equal(render(values), '//throw');
  assert.throws(() => render({ state: 'Ready' }), { placeholderName: '__proto__' });

  const mutableNames = ['state'];
  const fixed = template('${state}/${label}', { requiredNames: mutableNames });
  mutableNames[0] = 'label';
  assert.throws(() => fixed({ label: 'Ready' }), { placeholderName: 'state' });
  assert.equal(fixed({ state: 'Ready' }), 'Ready/');
});

test('requiredNames validates at compilation, including when no recognised names exist', () => {
  for (const requiredNames of [null, false, 'state', {}, [3], ['state', undefined], new Array(1)]) {
    assert.throws(() => template('${state}', { requiredNames }), { name: 'TypeError', message: /requiredNames/ });
  }
  for (const [text, requiredNames] of [
    ['${state}', ['sttae']],
    ['${state}', [' state ']],
    ['${state}', ['toString']],
    ['plain', ['state']],
    ['${}', ['state']],
    [undefined, ['state']]
  ]) {
    assert.throws(() => template(text, { requiredNames }), { name: 'TypeError', message: /requiredNames/ });
  }
  assert.equal(template('plain', { requiredNames: 'all' })(), 'plain');
  assert.equal(template('${}', { requiredNames: 'all' })(), '');
  assert.deepEqual(template('${state}', { outputMode: 'fragments', requiredNames: [] })(), [null]);
});

test('one-shot required names preserve fragments and literal fallback values', () => {
  const options = { outputMode: 'fragments', requiredNames: ['state'], resolveMissing: 'throw' };
  const state = {};
  assert.deepEqual(template.render('${state}/${label}', { state }, options), [state, '/', 'throw']);
  assert.throws(() => template.render('${state}/${label}', {}, options), {
    code: 'ERR_TEMPLATE_MISSING_VALUE',
    placeholderName: 'state'
  });
  assert.deepEqual(
    template.render('${state}/${label}', { state }, { requiredNames: ['state'], outputMode: 'fragments' }),
    [state, '/', null]
  );
});

test('findMissingNames inspects explicit objects even when they contain no values', () => {
  const renderer = template('${state}/${0}/${count}/${state}');
  const values = ['unit'];
  values.state = undefined;
  assert.deepEqual(renderer.findMissingNames(values), ['count']);
  assert.deepEqual(renderer.findMissingNames(Object.create(null)), ['state', '0', 'count']);
  assert.equal(Object.hasOwn(renderer, 'missingNames'), false);

  const constant = template('Ready');
  assert.deepEqual(constant.findMissingNames({}), []);
  for (const check of [renderer, constant]) {
    assert.throws(() => check.findMissingNames(), { name: 'TypeError', message: /values.*object/ });
    for (const invalid of [undefined, null, 0, false, '', Symbol('state'), () => {}, class Sample {}]) {
      assert.throws(() => check.findMissingNames(invalid), { name: 'TypeError', message: /values.*object/ });
    }
  }
});
