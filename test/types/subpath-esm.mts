import template, { render as rootRender } from 'go-template-fn';
import * as templateModule from 'go-template-fn';
import type { CompiledRenderer, FragmentRenderer, MissingValueError, Options, ValueArguments } from 'go-template-fn';
import render, { render as namedRender } from 'go-template-fn/render';

function check(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error('ES module subpath consumer failed');
}
if (render !== namedRender || render !== rootRender || render !== template.render) {
  throw new Error('ES module subpath identity changed');
}

type Row = { name: string };
const text: string = render<Row>('Hello ${name}', { name: 'Ada' });
const fragments: unknown[] = namedRender<Row>('Hello ${name}', { name: 'Ada' }, { returnAsFragments: true });
const compiled: CompiledRenderer<template.StringRenderer> = template('${name}/${id}/${name}');
const names = compiled.placeholderNames;
const missing: string[] = template('${name}/${id}').missingNames({ name: undefined });
const optional: string = namedRender<Row | undefined>('Hello ${name}');
check(text, 'Hello Ada');
check(fragments, ['Hello ', 'Ada']);
check(names, ['name', 'id']);
check(missing, ['id']);
check(optional, 'Hello ');
check(template('<name>', { startTag: '<', endTag: '>' }).placeholderNames, ['name']);
check(template('${name}').missingNames({}), ['name']);

function forward<Values>(text: string, values: Values, options?: template.StringOptions | null): string {
  return render<Values>(text, values, options);
}
function forwardArguments<Values>(text: string, ...args: template.OneShotArguments<Values>): string {
  return namedRender<Values>(text, ...args);
}
function renderRows<Values>(rows: readonly Values[]): string[] {
  return rows.map((value) => namedRender<Values>('Hello ${name}', value));
}
function renderMode(fragmentMode: boolean) {
  const options: Options = { returnAsFragments: fragmentMode };
  const result = render<Row>('${name}', { name: 'Ada' }, options);
  const union: string | unknown[] = result;
  check(union, fragmentMode ? ['Ada'] : 'Ada');
  if (false) {
    // @ts-expect-error A dynamic flag cannot promise string output.
    const wrong: string = result;
    void wrong;
  }
}
check(forward('Hello ${name}', { name: 'Ada' }, undefined), 'Hello Ada');
check(forwardArguments<Row>('Hello ${name}', { name: 'Ada' }, null), 'Hello Ada');
check(renderRows([{ name: 'Ada' }, { name: 'Michael' }]), ['Hello Ada', 'Hello Michael']);
renderMode(false);
renderMode(true);

type CallbackRow = { format: (value: { count: number }) => string };
const formatted: unknown[] = namedRender<CallbackRow>(
  '${format}',
  {
    format(value) {
      const count: number = value.count;
      if (false) {
        // @ts-expect-error Contextual callback input must not widen to any.
        const wrong: string = value.count;
        // @ts-expect-error Contextual callback members remain checked.
        void value.missing;
        void wrong;
      }
      return String(count);
    }
  },
  { returnAsFragments: true }
);
if (typeof formatted[0] !== 'function' || formatted[0]({ count: 7 }) !== '7') {
  throw new Error('ES module callback fragment changed');
}

function checkRendererUnion(flag: boolean) {
  const renderer = flag ? template<Row>('${name}') : template<{ id: string }>('${id}');
  const result: string = renderer({ name: 'Ada', id: '42' });
  check(result, flag ? 'Ada' : '42');
  if (false) {
    // @ts-expect-error A renderer union requires values accepted by both branches.
    renderer({ name: 'Ada' });
  }
}
checkRendererUnion(false);
checkRendererUnion(true);

// Type-only errors must never execute in emitted consumer tests.
if (false) {
  // @ts-expect-error A native ES module namespace is not callable.
  templateModule('Hello');
  // @ts-expect-error Explicit required values cannot be omitted.
  render<Row>('${name}');
  // @ts-expect-error Named imports retain explicit value types.
  namedRender<Row>('${name}', { name: 7 });
  // @ts-expect-error Fragment output is not a string.
  const wrongText: string = render<Row>('${name}', { name: 'Ada' }, { returnAsFragments: true });
  // @ts-expect-error String output is not an array.
  const wrongFragments: unknown[] = namedRender('${name}', { name: 'Ada' });
  // @ts-expect-error The default inspection import rejects invalid text.
  void template(7).placeholderNames;
  // @ts-expect-error The named inspection import rejects invalid delimiters.
  void template('${name}', { endTag: 7 }).placeholderNames;
  // @ts-expect-error The default missing-name import rejects invalid delimiters.
  void template('${name}', { startTag: 7 }).missingNames({});
  // @ts-expect-error The named missing-name import rejects invalid text.
  template(7).missingNames();
  // @ts-expect-error Indexed results remain possibly undefined.
  const missingName: string = names[99];
  void [wrongText, wrongFragments, missingName];
}

// Named type imports and the callable default's namespace share the existing declarations.
export type ConsumerTypes = [FragmentRenderer, MissingValueError, ValueArguments<unknown>];
