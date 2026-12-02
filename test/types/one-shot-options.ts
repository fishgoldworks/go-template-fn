import template = require('../..');

type Row = { name: string };

// Generic forwarding must preserve string output when options cannot select fragments.
export function optionalOptions<Values>(text: string, values: Values, options?: template.StringOptions): string {
  return template.render<Values>(text, values, options);
}
export function inferredOptions<Values>(text: string, values: Values, options?: template.StringOptions): string {
  return template.render(text, values, options);
}
export function nullableOptions<Values>(
  text: string | null | undefined,
  values: Values,
  options?: template.StringOptions | null
): string {
  return template.render<Values>(text, values, options);
}
export function defaultOptions<Values>(text: string, values: Values): string {
  return template.render<Values>(text, values, undefined);
}
export function optionalValues<Values>(text: string, values?: Values, options?: template.StringOptions): string {
  return template.render<Values | undefined>(text, values, options);
}
export function makeArguments<Values>(
  values: Values,
  options?: template.StringOptions
): template.OneShotArguments<Values> {
  return [values, options];
}
export function makeDefaultArguments<Values>(values: Values): template.OneShotArguments<Values> {
  return [values, undefined];
}
export function omittedGenericValues<Values>(text: string): string {
  return template.render<Values | undefined>(text);
}
export function forwardArguments<Values>(text: string, ...args: template.OneShotArguments<Values>): string {
  return template.render<Values>(text, ...args);
}
export function fragmentOptions<Values>(text: string, values: Values, options: template.FragmentOptions): unknown[] {
  return template.render<Values>(text, values, options);
}
export function dynamicOptions<Values>(text: string, values: Values, options?: template.Options): string | unknown[] {
  const result = template.render<Values>(text, values, options);
  // @ts-expect-error Dynamic options can select fragments.
  const textOnly: string = result;
  void textOnly;
  return result;
}

const row: Row = { name: 'Ada' };
const defaults: template.OneShotArguments<Row> = [row, undefined];
const nullOptions: template.OneShotArguments<Row> = [row, null];
const omittedOptions: template.OneShotArguments<Row> = [row];
const optionalDefaults: template.OneShotArguments<Row | undefined> = [undefined, undefined];
const omittedValues: template.OneShotArguments<Row | undefined> = [];
const text: string = template.render<Row>('Hello ${name}', ...defaults);
const optionalText: string = template.render<Row | undefined>('Hello ${name}', ...optionalDefaults);
const omittedText: string = template.render<Row | undefined>('Hello ${name}', ...omittedValues);
const readonlyDefaults: readonly [Row, undefined] = [row, undefined];
const readonlyText: string = template.render<Row>('Hello ${name}', ...readonlyDefaults);
const requiredArgs: template.OneShotArguments<Row> = [row, { requiredNames: ['name'] as const }];
const requiredText: string = template.render<Row>('Hello ${name}', ...requiredArgs);

if (false) {
  // @ts-expect-error Required values cannot be omitted in one-shot calls.
  template.render<Row>('Hello ${name}');
  // @ts-expect-error A required values collection cannot be undefined.
  template.render<Row>('Hello ${name}', undefined, undefined);
  // @ts-expect-error Required values cannot be omitted in argument tuples.
  const absent: template.OneShotArguments<Row> = [];
  // @ts-expect-error The supplied property must match the explicit input type.
  template.render<Row>('Hello ${name}', { name: 42 }, undefined);
  // @ts-expect-error Fragment selection cannot return a string.
  const fragmentsAsText: string = template.render<Row>('Hello ${name}', row, { outputMode: 'fragments' });
  // @ts-expect-error String selection cannot return a fragment array.
  const textAsFragments: unknown[] = template.render<Row>('Hello ${name}', row, undefined);
  // @ts-expect-error String-mode tuples cannot select fragments.
  const fragmentArgs: template.OneShotArguments<Row> = [row, { outputMode: 'fragments' }];
  // @ts-expect-error A boolean cannot configure required names.
  template.render<Row>('Hello ${name}', row, { requiredNames: true });
  void [absent, fragmentsAsText, textAsFragments, fragmentArgs];
}
void [nullOptions, omittedOptions, text, optionalText, omittedText, readonlyText, requiredText];
