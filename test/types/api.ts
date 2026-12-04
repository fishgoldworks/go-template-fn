import template = require('../..');
import imported from '../..';
const currentFragments: unknown[] = template('${name}', {
  outputMode: 'fragments',
  resolveMissing(name, placeholder) {
    // @ts-expect-error Resolver parameters are strings.
    const incorrect: number = name;
    void incorrect;
    return [name.toUpperCase(), placeholder.trim()];
  }
})({});
const currentText: string = template.render('${name}', {}, { outputMode: 'string', resolveMissing: 'none' });
const requiredText: string = template('${name}/${age}', {
  requiredNames: ['name'] as const,
  resolveMissing: 'unknown'
})({ name: 'Michael' });
void [currentFragments, currentText, requiredText];

const formatter = {
  prefix: '[MISSING] ',
  resolve(this: { prefix: string }, name: string) {
    return this.prefix + name;
  }
};
// @ts-expect-error A resolver is called without a receiver.
template('${name}', { outputMode: 'string', resolveMissing: formatter.resolve });
// @ts-expect-error The one-shot renderer also calls a resolver without a receiver.
template.render('${name}', {}, { outputMode: 'fragments', resolveMissing: formatter.resolve });
const boundResolver: template.MissingResolver = formatter.resolve.bind(formatter);
const withBoundResolver: string = template('${name}', { resolveMissing: boundResolver })({});
void withBoundResolver;

const legacyOptions = { startTag: '[[', endTag: ']]', returnAsFragments: true };
// @ts-expect-error Reusing an options object must not bypass the retired flag check.
template('[[name]]', legacyOptions);
const partiallyMigratedOptions = { ...legacyOptions, outputMode: 'fragments' as const };
// @ts-expect-error An explicit fragment mode still rejects the retired flag.
template.render('[[name]]', {}, partiallyMigratedOptions);

interface Values {
  name: string;
  age: number;
}
const greeting = template<Values>('Hello ${name}, age ${age}', { requiredNames: 'all' });
const result: string = greeting({ name: 'Michael', age: 42 });
// @ts-expect-error Required input is not optional when Values excludes undefined.
greeting();
// @ts-expect-error Wrong property shape.
greeting({ name: 'Michael' });
// @ts-expect-error Typo is not the required name.
greeting({ nmae: 'Michael', age: 42 });
// @ts-expect-error A string is not a number.
greeting({ name: 'Michael', age: '42' });
// @ts-expect-error Null is not Values.
greeting(null);
// @ts-expect-error Undefined is not Values.
greeting(undefined);
const fragments = template<Values>('${name}', {
  outputMode: 'fragments',
  resolveMissing: (_name, placeholder) => placeholder
});
const f: unknown[] = fragments({ name: 'Michael', age: 42 });
// @ts-expect-error A typed fragments renderer requires its input.
fragments();
// @ts-expect-error Fragments are not strings.
const wrongString: string = fragments({ name: 'Michael', age: 42 });
const dynamicOptions: template.Options = {
  outputMode: Math.random() > 0.5 ? 'fragments' : 'string',
  resolveMissing: (_name, placeholder) => placeholder
};
const union: string | unknown[] = template<Values>('${name}', dynamicOptions)({ name: 'Michael', age: 42 });
const nullable: template.Options | null = Math.random() > 0.5 ? dynamicOptions : null;
const union2: string | unknown[] = template<Values>('${name}', nullable)({ name: 'Michael', age: 42 });
const alias: template.StringRenderer<Values> = greeting;
const fragAlias: template.FragmentRenderer<Values> = fragments;
const arbitrary: string = template('${x}')(42);
const noValues: string = template('${x}')();
const maybeValues = template<Values | undefined>('${name}');
maybeValues();
maybeValues(undefined);
maybeValues({ name: 'M', age: 1 });
const tuple: string = template<readonly [string, number]>('${0} ${1}')(['M', 1] as const);
const defaultImport: string = imported<Values>('${name}')({ name: 'M', age: 1 });
// The type argument does not parse or validate the template string itself.
const noTypeParsing: string = template<Values>('${anUnknownName}')({ name: 'M', age: 1 });
const once: string = template.render<Values>('${name}', { name: 'Michael', age: 42 }, { requiredNames: 'all' });
const onceFragments: unknown[] = template.render<Values>(
  '${name}',
  { name: 'Michael', age: 42 },
  { outputMode: 'fragments' }
);
const onceDynamic: string | unknown[] = template.render<Values>('${name}', { name: 'M', age: 1 }, dynamicOptions);
const onceNull: string = template.render<Values>('${name}', { name: 'M', age: 1 }, null);
const onceDefault: string = template.render();
const onceNoValues: string = template.render('${x}');
const onceUntyped: string = template.render('${x}', 42);
const onceFragNoInput: unknown[] = template.render(undefined, undefined, { outputMode: 'fragments' });
// @ts-expect-error Explicit Values requires a values argument.
template.render<Values>('${name}');
// @ts-expect-error Shape must match explicit Values.
template.render<Values>('${name}', { name: 'Michael' });
// @ts-expect-error Explicit Values cannot be omitted through fragment overload.
template.render<Values>('${name}', undefined, { outputMode: 'fragments' });
// @ts-expect-error The retired fragment flag is rejected.
template('${name}', { returnAsFragments: true });
// @ts-expect-error Boolean resolvers are rejected.
template('${name}', { resolveMissing: true });
// @ts-expect-error Null is not a missing resolver.
template('${name}', { resolveMissing: null });
// @ts-expect-error The unpublished draft policy is not a public option.
template('${name}', { missing: 'preserve' });
// @ts-expect-error The only supported scalar policy is 'all'.
template('${name}', { requiredNames: 'name' });
// @ts-expect-error Each required name must be a string.
template('${name}', { requiredNames: ['name', 42] });
// @ts-expect-error The callable export no longer exposes the retired helper.
void template.throwMissing;
const names: readonly string[] = template('${name} ${name}').placeholderNames;
const customNames: readonly string[] = template('[name]', { startTag: '[', endTag: ']' }).placeholderNames;
const absent: string[] = template('${name}').findMissingNames({});
const nullNames: readonly string[] = template(null, null).placeholderNames;
const noNames: readonly string[] = template().placeholderNames;
const noMissing: string[] = template().findMissingNames({});
// A compiler options variable is structurally compatible with delimiter options.
const fromOptions: readonly string[] = template('${x}', dynamicOptions).placeholderNames;
const compiled = template<Values>('[name]/[id]', { startTag: '[', endTag: ']' });
const oneShot = template.render;
// @ts-expect-error The attached one-shot helper is read-only.
template.render = oneShot;
// @ts-expect-error A compiled renderer must have a callable type.
const nonCallable: template.CompiledRenderer<42> | undefined = undefined;
void nonCallable;
const inspector = compiled.findMissingNames;
inspector({ id: 7 });
inspector(['Ada'] as const);
const namedSample: Values = { name: 'Ada', age: 42 };
inspector(namedSample);
inspector(Object.create(null));
inspector({ call() {}, bind() {}, apply() {}, prototype: {} });
// @ts-expect-error The inspection function is read-only.
compiled.findMissingNames = inspector;
// @ts-expect-error The previous method name was removed.
compiled.missingNames({});
// @ts-expect-error Inspection needs a sample.
inspector();
// @ts-expect-error Inspection rejects undefined inputs.
inspector(undefined);
// @ts-expect-error Inspection rejects null inputs.
inspector(null);
// @ts-expect-error Inspection rejects primitive inputs.
inspector('sample');
// @ts-expect-error A callable cannot be an inspection sample.
inspector(() => ({}));
// eslint-disable-next-line @typescript-eslint/no-unsafe-function-type -- Exercise the standard broad Function type.
const broadCallable: Function = () => ({});
// @ts-expect-error Widening a function to Function does not make it an inspection sample.
inspector(broadCallable);
// @ts-expect-error A class constructor cannot be an inspection sample.
inspector(class Row {});

abstract class AbstractRow {
  constructor(readonly name: string) {}
}
// @ts-expect-error An abstract class is still a constructor value.
inspector(AbstractRow);

function inspectUnions(
  values: Values | readonly string[],
  maybeCallable: Partial<Values> | (() => void),
  // eslint-disable-next-line @typescript-eslint/no-unsafe-function-type -- Exercise a union with the standard broad Function type.
  maybeBroadCallable: Partial<Values> | Function,
  unknownSample: unknown
): string[] {
  // @ts-expect-error Narrow an input with a callable alternative before inspecting it.
  inspector(maybeCallable);
  // @ts-expect-error Narrow an input with a Function alternative before inspecting it.
  inspector(maybeBroadCallable);
  // @ts-expect-error An unknown input must be narrowed to an object.
  inspector(unknownSample);
  if (typeof unknownSample === 'object' && unknownSample !== null) inspector(unknownSample);
  return inspector(values);
}

function inspectGeneric<Sample extends object>(values: Sample): string[] {
  return inspector<object>(values);
}

void [inspectUnions, inspectGeneric];
const plain: template.StringRenderer<Values> = (value) => value.name;
// @ts-expect-error A plain wrapper need not carry inspection metadata.
const invalidCompiled: typeof compiled = plain;
void invalidCompiled;
// @ts-expect-error A renderer still requires the complete typed payload.
compiled({});
// @ts-expect-error The property is read-only.
compiled.placeholderNames = [];
// @ts-expect-error The list is read-only.
compiled.placeholderNames.push('outside');
// @ts-expect-error Inspection requires a string template.
void template(42).placeholderNames;
// @ts-expect-error Delimiters must be strings.
void template('${x}', { startTag: 42 }).findMissingNames({});
const resolver: template.MissingResolver = (_name, placeholder) => placeholder;
const outputMode: template.OutputMode = 'fragments';
const delimiters: template.DelimiterOptions = { startTag: '[', endTag: ']' };
function report(error: template.MissingValueError): string {
  const code: 'ERR_TEMPLATE_MISSING_VALUE' = error.code;
  const name: 'MissingValueError' = error.name;
  return code + name + error.placeholderName + error.message;
}
void [
  result,
  f,
  union,
  union2,
  alias,
  fragAlias,
  arbitrary,
  noValues,
  tuple,
  defaultImport,
  noTypeParsing,
  once,
  onceFragments,
  onceDynamic,
  onceNull,
  onceDefault,
  onceNoValues,
  onceUntyped,
  onceFragNoInput,
  names,
  customNames,
  absent,
  nullNames,
  noNames,
  noMissing,
  fromOptions,
  inspector,
  resolver,
  outputMode,
  delimiters,
  report
];
