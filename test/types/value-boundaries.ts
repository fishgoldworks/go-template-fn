import template = require('../..');

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Assert<T extends true> = T;

type Row = { name: string };

// Signature guards for overload selection and generic omission rules.
type RequiredArguments = Assert<Equal<Parameters<template.StringRenderer<Row>>, [values: Row]>>;
type OptionalArguments = Assert<
  Equal<Parameters<template.StringRenderer<Row | undefined>>, [values?: Row | undefined]>
>;
type DefaultArguments = Assert<Equal<Parameters<template.StringRenderer>, [values?: unknown]>>;
type AnyArguments = Assert<Equal<Parameters<template.StringRenderer<any>>, [values?: any]>>;
type NeverArguments = Assert<Equal<Parameters<template.StringRenderer<never>>, [values: never]>>;
type NullArguments = Assert<Equal<Parameters<template.FragmentRenderer<null>>, [values: null]>>;
type UnionArguments = Assert<Equal<Parameters<template.Renderer<Row | null>>, [values: Row | null]>>;
type OptionalFieldsArguments = Assert<Equal<Parameters<template.StringRenderer<Partial<Row>>>, [values: Partial<Row>]>>;
type StringResult = Assert<Equal<ReturnType<template.StringRenderer<Row>>, string>>;
type FragmentResult = Assert<Equal<ReturnType<template.FragmentRenderer<Row>>, unknown[]>>;
type DynamicResult = Assert<Equal<ReturnType<template.Renderer<Row>>, string | unknown[]>>;
type OneShotRequired = Assert<
  Equal<template.OneShotArguments<Row>, [values: Row, options?: template.StringOptions | null | undefined]>
>;
type OneShotOptional = Assert<
  Equal<
    template.OneShotArguments<Row | undefined>,
    [values?: Row | undefined, options?: template.StringOptions | null | undefined]
  >
>;

const never = template<never>('constant');
const any = template<any>('${name}');
const unknown = template<unknown>('${name}');
const nullOnly = template<null>('${name}');
const voidOnly = template<void>('${name}');
const union = template<Row | null>('${name}');
const optionalFields = template<Partial<Row>>('${name}');
const optional = template<Row | undefined>('${name}');
any();
any(42);
unknown();
unknown(Symbol('raw'));
nullOnly(null);
voidOnly();
voidOnly(undefined);
union(null);
union({ name: 'M' });
optionalFields({});
optional();
optional({ name: 'M' });
template.render<Row | undefined>('${name}');
template.render<Row | undefined>('${name}', undefined, { outputMode: 'fragments' });
template.render<Row | null>('${name}', null);

if (false) {
  // @ts-expect-error never cannot be satisfied by omission.
  never();
  // @ts-expect-error undefined is not never.
  never(undefined);
  // @ts-expect-error Null does not include undefined.
  nullOnly();
  // @ts-expect-error A null union still requires an argument.
  union();
  // @ts-expect-error Optional properties do not make their containing object optional.
  optionalFields();
  // @ts-expect-error One-shot null union still requires an argument.
  template.render<Row | null>('${name}');
  // @ts-expect-error One-shot never input cannot be omitted.
  template.render<never>();
  // @ts-expect-error Error metadata is a type-only interface, not a constructor.
  new template.MissingValueError();
}

// Test values whose options cannot be control-flow narrowed to one literal branch.
export function stringMode(options: template.StringOptions | null | undefined): string {
  return template<Row>('${name}', options)({ name: 'M' });
}
export function fragmentMode(options: Readonly<template.FragmentOptions>): unknown[] {
  return template<Row>('${name}', options)({ name: 'M' });
}
export function unionMode(options: template.FragmentOptions | null | undefined): string | unknown[] {
  const renderer = template<Row>('${name}', options);
  if (false) {
    // @ts-expect-error A maybe-fragment renderer cannot guarantee a string result.
    const text: string = renderer({ name: 'M' });
    void text;
  }
  return renderer({ name: 'M' });
}
export function oneShotUnion(options: template.StringOptions | template.FragmentOptions | undefined) {
  const value: string | unknown[] = template.render<Row>('${name}', { name: 'M' }, options);
  return value;
}
