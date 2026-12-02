import template = require('../..');
// Explicit undefined is a documented default, even with exactOptionalPropertyTypes.
const options: template.Options = {
  startTag: undefined,
  endTag: undefined,
  outputMode: undefined,
  resolveMissing: undefined,
  requiredNames: undefined
};
const delimiters: template.DelimiterOptions = { startTag: undefined, endTag: undefined };
const text: string = template('${x}', {
  outputMode: undefined,
  resolveMissing: undefined,
  requiredNames: undefined
})({ x: 1 });
const once: string = template.render(
  '${x}',
  { x: 1 },
  { outputMode: undefined, resolveMissing: undefined, requiredNames: undefined }
);
const defaultOnce: string = template.render('${x}', { x: 1 }, undefined);
const names: readonly string[] = template('${x}', delimiters).placeholderNames;
// @ts-expect-error Explicit null is invalid, unlike undefined.
const bad: template.Options = { resolveMissing: null };
// @ts-expect-error Required names can be omitted or undefined but cannot be null.
const nullRequiredNames: template.Options = { requiredNames: null };
// @ts-expect-error The literal 'fragments' mode is required for FragmentOptions.
const badFragments: template.FragmentOptions = { outputMode: undefined };
const legacyFlagWithUndefined = { outputMode: 'string' as const, returnAsFragments: undefined };
// @ts-expect-error With exact optional properties, even an explicitly undefined retired flag is rejected.
template('${x}', legacyFlagWithUndefined);
void [options, delimiters, text, once, defaultOnce, names, bad, badFragments];
