import template = require('go-template-fn');
import render = require('go-template-fn/render');

function check(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error('CommonJS subpath consumer failed');
}
if (render !== template.render || render.render !== render) {
  throw new Error('CommonJS subpath identity changed');
}

type Row = { name: string };
const text: string = render<Row>('Hello ${name}', { name: 'Ada' });
const fragments: unknown[] = render<Row>('Hello ${name}', { name: 'Ada' }, { returnAsFragments: true });
const names: readonly string[] = template('${name}/${id}/${name}').placeholderNames;
const missing: string[] = template('${name}/${id}').missingNames({ name: undefined });
const optional: string = render<Row | undefined>('Hello ${name}');
check(text, 'Hello Ada');
check(fragments, ['Hello ', 'Ada']);
check(names, ['name', 'id']);
check(missing, ['id']);
check(optional, 'Hello ');
check(render.render('${name}', { name: 'Ada' }), 'Ada');
check(template('<name>', { startTag: '<', endTag: '>' }).placeholderNames, ['name']);
check(template('${name}').missingNames({}), ['name']);

function forward<Values>(text: string, values: Values, options?: template.StringOptions | null): string {
  return render<Values>(text, values, options);
}
function forwardArguments<Values>(text: string, ...args: template.OneShotArguments<Values>): string {
  return render<Values>(text, ...args);
}
function renderRows<Values>(rows: readonly Values[]): string[] {
  return rows.map((value) => render<Values>('Hello ${name}', value));
}
function renderMode(fragmentMode: boolean) {
  const result: string | unknown[] = render<Row>('${name}', { name: 'Ada' }, { returnAsFragments: fragmentMode });
  check(result, fragmentMode ? ['Ada'] : 'Ada');
}
check(forward('Hello ${name}', { name: 'Ada' }, undefined), 'Hello Ada');
check(forwardArguments<Row>('Hello ${name}', { name: 'Ada' }, null), 'Hello Ada');
check(renderRows([{ name: 'Ada' }, { name: 'Michael' }]), ['Hello Ada', 'Hello Michael']);
renderMode(false);
renderMode(true);

const object = { count: 7 };
const raw: unknown[] = render('${value}', { value: object }, { returnAsFragments: true });
if (raw[0] !== object) throw new Error('CommonJS fragments lost raw identity');

// These controls must be checked by the compiler without reaching runtime.
if (false) {
  // @ts-expect-error Explicit required values cannot be omitted.
  render<Row>('${name}');
  // @ts-expect-error Explicit values retain their property types.
  render<Row>('${name}', { name: 7 });
  // @ts-expect-error Fragment output is not a string.
  const wrongText: string = render<Row>('${name}', { name: 'Ada' }, { returnAsFragments: true });
  // @ts-expect-error String output is not an array.
  const wrongFragments: unknown[] = render('${name}', { name: 'Ada' });
  // @ts-expect-error The subpath does not weaken text validation.
  void template(7).placeholderNames;
  // @ts-expect-error Delimiter options require strings.
  void template('${name}', { startTag: 7 }).missingNames({});
  // @ts-expect-error Indexed results remain possibly undefined.
  const missingName: string = names[99];
  void [wrongText, wrongFragments, missingName];
}
