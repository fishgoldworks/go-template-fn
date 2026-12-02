import template = require('go-template-fn');
import focusedCompiler = require('go-template-fn/template');
import render = require('go-template-fn/render');

function check(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error('CommonJS subpath consumer failed');
}
if (focusedCompiler !== template || focusedCompiler.template !== template || template.template !== template) {
  throw new Error('CommonJS compiler identity changed');
}
if (render !== template.render || render.render !== render) {
  throw new Error('CommonJS subpath identity changed');
}
type Row = { name: string };
const text: string = render<Row>('Hello ${name}', { name: 'Ada' });
const fragments: unknown[] = render<Row>('Hello ${name}', { name: 'Ada' }, { outputMode: 'fragments' });
const names: readonly string[] = template('${name}/${id}/${name}').placeholderNames;
const missing: string[] = template('${name}/${id}').findMissingNames({ name: undefined });
const optional: string = render<Row | undefined>('Hello ${name}');
const compiledFragments: unknown[] = focusedCompiler<Row>('Hello ${name}', {
  outputMode: 'fragments',
  requiredNames: ['name'] as const
})({
  name: 'Guest'
});
check(compiledFragments, ['Hello ', 'Guest']);
check(text, 'Hello Ada');
check(fragments, ['Hello ', 'Ada']);
check(names, ['name', 'id']);
check(missing, ['id']);
check(optional, 'Hello ');
check(render.render('${name}', { name: 'Ada' }), 'Ada');
check(template('<name>', { startTag: '<', endTag: '>' }).placeholderNames, ['name']);
check(template('${name}').findMissingNames({}), ['name']);

function preserveMarker(this: undefined, _name: string, placeholder: string): string {
  if (this !== undefined) throw new Error('The resolver received a receiver');
  return placeholder;
}
function preserveWithoutReceiver(this: void, _name: string, placeholder: string): string {
  return placeholder;
}
function forwardResolver(next: template.MissingResolver): template.MissingResolver {
  return (...args) => next(...args);
}
const contextualResolver: template.MissingResolver = function (name, placeholder) {
  const invocation: { receiver: void } = { receiver: this };
  if (invocation.receiver !== undefined || name !== 'unit') throw new Error('Unexpected resolver call');
  return placeholder;
};
function keepOptions<Options extends template.Options>(options: Options): Options {
  return options;
}
function lookup<State>(this: State, name: State extends void ? string : keyof State & string, placeholder: string) {
  return this == null ? placeholder : String(this[name as keyof State]);
}
interface TaggedResolver extends template.MissingResolver {
  readonly tag: string;
}
const markerText = '[[unit]]';
const preserveOptions = {
  startTag: '[[',
  endTag: ']]',
  outputMode: 'string' as const,
  resolveMissing: preserveMarker
};
check(template(markerText, preserveOptions)({}), markerText);
check(render(markerText, {}, preserveOptions), markerText);
check(render(markerText, {}, { ...preserveOptions, resolveMissing: preserveWithoutReceiver }), markerText);
const forwarded = forwardResolver(preserveMarker);
check(forwarded('unit', markerText), markerText);
check(forwarded.call(undefined, 'unit', markerText), markerText);
check(forwarded.apply(undefined, ['unit', markerText]), markerText);
check(forwarded.bind(undefined, 'unit')(markerText), markerText);
check(render(markerText, {}, { ...preserveOptions, resolveMissing: forwarded }), markerText);
check(render(markerText, {}, { ...preserveOptions, resolveMissing: contextualResolver }), markerText);
check(render(markerText, {}, { ...preserveOptions, resolveMissing: lookup }), markerText);
const retainedOptions = keepOptions({
  resolveMissing: (name, placeholder) => (name === 'unit' ? placeholder : '')
});
const retained = retainedOptions.resolveMissing;
check(retained('unit', markerText), markerText);
const wrapper: typeof forwarded = (name, placeholder) => forwarded(name, placeholder);
check(wrapper('unit', markerText), markerText);
const tagged = Object.defineProperty(wrapper, 'tag', { value: 'preview' }) as TaggedResolver;
check(tagged('unit', markerText), markerText);
check(tagged.tag, 'preview');

try {
  render('${unit}', {}, { requiredNames: 'all' });
  throw new Error('CommonJS rendering did not reject a missing required name');
} catch (error) {
  const missingError = error as template.MissingValueError;
  check(missingError.name, 'MissingValueError');
  check(missingError.code, 'ERR_TEMPLATE_MISSING_VALUE');
  check(missingError.placeholderName, 'unit');
}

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
  const result: string | unknown[] = render<Row>(
    '${name}',
    { name: 'Ada' },
    { outputMode: fragmentMode ? 'fragments' : 'string' }
  );
  check(result, fragmentMode ? ['Ada'] : 'Ada');
}
check(forward('Hello ${name}', { name: 'Ada' }, undefined), 'Hello Ada');
check(forwardArguments<Row>('Hello ${name}', { name: 'Ada' }, null), 'Hello Ada');
check(renderRows([{ name: 'Ada' }, { name: 'Michael' }]), ['Hello Ada', 'Hello Michael']);
renderMode(false);
renderMode(true);

const object = { count: 7 };
const raw: unknown[] = render('${value}', { value: object }, { outputMode: 'fragments' });
if (raw[0] !== object) throw new Error('CommonJS fragments lost raw identity');

// These controls must be checked by the compiler without reaching runtime.
if (false) {
  // @ts-expect-error The renderer can pass any placeholder name.
  const narrowResolver: template.MissingResolver = (name: 'unit') => name;
  void narrowResolver;
  const numericMarker: template.MissingResolver = (...args) => {
    // @ts-expect-error The marker is a string, including in an inferred rest tuple.
    return args[1]?.toFixed(2);
  };
  const assignToMethod = (resolver: template.MissingResolver) => {
    // @ts-expect-error A receiverless callback cannot be used as a method with an object receiver.
    const method: (this: { prefix: string }, name: string, placeholder: string) => unknown = resolver;
    return method;
  };
  void [numericMarker, assignToMethod];
  const receiver = { forwarded };
  // @ts-expect-error Calling a resolver with an object receiver violates its contract.
  receiver.forwarded('unit', markerText);
  const disguisedReceiver: () => void = () => receiver;
  // @ts-expect-error A void-returning function can hide an object at runtime.
  forwarded.call(disguisedReceiver(), 'unit', markerText);
  // @ts-expect-error Function.apply enforces the same receiver constraint.
  forwarded.apply(disguisedReceiver(), ['unit', markerText]);
  // @ts-expect-error Function.bind enforces the same receiver constraint.
  forwarded.bind(disguisedReceiver());
  // @ts-expect-error The retired helper has no focused module.
  type RemovedEntry = typeof import('go-template-fn/throwMissing');
  // @ts-expect-error Focused compilation requires string elements in the list.
  focusedCompiler('${name}', { requiredNames: [7] });
  // @ts-expect-error Explicit required values cannot be omitted.
  render<Row>('${name}');
  // @ts-expect-error Explicit values retain their property types.
  render<Row>('${name}', { name: 7 });
  // @ts-expect-error Fragment output is not a string.
  const wrongText: string = render<Row>('${name}', { name: 'Ada' }, { outputMode: 'fragments' });
  // @ts-expect-error String output is not an array.
  const wrongFragments: unknown[] = render('${name}', { name: 'Ada' });
  // @ts-expect-error The subpath does not weaken text validation.
  void template(7).placeholderNames;
  // @ts-expect-error Delimiter options require strings.
  void template('${name}', { startTag: 7 }).findMissingNames({});
  // @ts-expect-error Indexed results remain possibly undefined.
  const missingName: string = names[99];
  void [wrongText, wrongFragments, missingName];
}
