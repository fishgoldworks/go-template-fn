import template = require('../..');
import defaultTemplate from '../..';

const text: string = template('${name}')({ name: 'Michael' });
const empty: string = template()();
const nullOptions: string = template(null, null)();
const explicitString: string = template('${name}', { outputMode: 'string' })({ name: 'Michael' });
const fragments: unknown[] = template('${name}', { outputMode: 'fragments' })({ name: 'Michael' });
const nullFragments: unknown[] = template(null, { outputMode: 'fragments' })();
const undefinedFragments: unknown[] = template(undefined, { outputMode: 'fragments' })();
const defaultImport: string = defaultTemplate('${0}')([1]);
const dynamicOptions: template.Options = { outputMode: Math.random() > 0.5 ? 'fragments' : 'string' };
const dynamic: string | unknown[] = template('${name}', dynamicOptions)({ name: 'Michael' });
const nullableOptions: template.Options | null = Math.random() > 0.5 ? dynamicOptions : null;
const nullable: string | unknown[] = template('text', nullableOptions)();
const immutable: Readonly<template.FragmentOptions> = { outputMode: 'fragments' };
const readonlyOptions: unknown[] = template('${0}', immutable)([1, 2] as const);
const invalidValuesAreAbsent: string = template('${x}')(42);

// @ts-expect-error Template text must be a primitive string or nullish.
template(42);
// @ts-expect-error Options must be an object or nullish.
template('text', false);
// @ts-expect-error Output modes are limited to string and fragments.
template('text', { outputMode: 'false' });
// @ts-expect-error Delimiters must be strings.
template('text', { startTag: 1 });
// @ts-expect-error Literal true returns fragments, never a string.
const wrongString: string = template('text', { outputMode: 'fragments' })();
// @ts-expect-error Default output is string, never an array.
const wrongFragments: unknown[] = template('text')();
// @ts-expect-error A dynamic output mode cannot promise a string result.
const uncertain: string = template('text', dynamicOptions)();
void [
  text,
  empty,
  nullOptions,
  explicitString,
  fragments,
  nullFragments,
  undefinedFragments,
  defaultImport,
  dynamic,
  nullable,
  readonlyOptions,
  invalidValuesAreAbsent
];
