import template = require('../..');
// Explicit undefined is a documented default, even with exactOptionalPropertyTypes.
const options: template.Options = {
  startTag: undefined,
  endTag: undefined,
  returnAsFragments: undefined,
  missing: undefined
};
const delimiters: template.DelimiterOptions = { startTag: undefined, endTag: undefined };
const text: string = template('${x}', { returnAsFragments: undefined, missing: undefined })({ x: 1 });
const once: string = template.render('${x}', { x: 1 }, { returnAsFragments: undefined, missing: undefined });
const defaultOnce: string = template.render('${x}', { x: 1 }, undefined);
const names: readonly string[] = template('${x}', delimiters).placeholderNames;
// @ts-expect-error Explicit null is invalid, unlike undefined.
const bad: template.Options = { missing: null };
// @ts-expect-error Literal true is still required for FragmentOptions.
const badFragments: template.FragmentOptions = { returnAsFragments: undefined };
void [options, delimiters, text, once, defaultOnce, names, bad, badFragments];
