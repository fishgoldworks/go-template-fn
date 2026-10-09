import template = require('../..');
import imported from '../..';
interface Values {
  name: string;
  age: number;
}
const greeting = template<Values>('Hello ${name}, age ${age}', { missing: 'throw' });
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
const fragments = template<Values>('${name}', { returnAsFragments: true, missing: 'preserve' });
const f: unknown[] = fragments({ name: 'Michael', age: 42 });
// @ts-expect-error A typed fragments renderer requires its input.
fragments();
// @ts-expect-error Fragments are not strings.
const wrongString: string = fragments({ name: 'Michael', age: 42 });
const dynamicOptions: template.Options = { returnAsFragments: Math.random() > 0.5, missing: 'preserve' };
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
const once: string = template.render<Values>('${name}', { name: 'Michael', age: 42 }, { missing: 'throw' });
const onceFragments: unknown[] = template.render<Values>(
  '${name}',
  { name: 'Michael', age: 42 },
  { returnAsFragments: true }
);
const onceDynamic: string | unknown[] = template.render<Values>('${name}', { name: 'M', age: 1 }, dynamicOptions);
const onceNull: string = template.render<Values>('${name}', { name: 'M', age: 1 }, null);
const onceDefault: string = template.render();
const onceNoValues: string = template.render('${x}');
const onceUntyped: string = template.render('${x}', 42);
const onceFragNoInput: unknown[] = template.render(undefined, undefined, { returnAsFragments: true });
// @ts-expect-error Explicit Values requires a values argument.
template.render<Values>('${name}');
// @ts-expect-error Shape must match explicit Values.
template.render<Values>('${name}', { name: 'Michael' });
// @ts-expect-error Explicit Values cannot be omitted through fragment overload.
template.render<Values>('${name}', undefined, { returnAsFragments: true });
// @ts-expect-error Unknown policy is rejected.
template('${name}', { missing: 'strict' });
// @ts-expect-error Boolean policy is rejected.
template('${name}', { missing: true });
// @ts-expect-error Null is not a missing policy.
template('${name}', { missing: null });
const names: string[] = template.getPlaceholderNames('${name} ${name}');
const customNames: string[] = template.getPlaceholderNames('[name]', { startTag: '[', endTag: ']' });
const absent: string[] = template.getMissingPlaceholderNames('${name}', {});
const nullNames: string[] = template.getPlaceholderNames(null, null);
const noNames: string[] = template.getPlaceholderNames();
const noMissing: string[] = template.getMissingPlaceholderNames();
// A compiler options variable is structurally compatible with delimiter options.
const fromOptions: string[] = template.getPlaceholderNames('${x}', dynamicOptions);
const inspector: typeof template.getMissingPlaceholderNames = template.getMissingPlaceholderNames;
// @ts-expect-error Inspection requires a string template.
template.getPlaceholderNames(42);
// @ts-expect-error Delimiters must be strings.
template.getMissingPlaceholderNames('${x}', {}, { startTag: 42 });
const policy: template.MissingPolicy = 'preserve';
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
  policy,
  delimiters,
  report
];
