/// <reference path="../../index.d.ts" />
const globalText: string = template('${name}')({ name: 'Michael' });
const globalFragments: unknown[] = template('${name}', { outputMode: 'fragments' })({ name: 'Michael' });
void [globalText, globalFragments];

const globalTyped: string = template<{ name: string }>('${name}', { requiredNames: 'all' })({
  name: 'M'
});
const globalOnce: string = template.render('${name}', { name: 'M' });
const globalNames: readonly string[] = template('${name}').placeholderNames;
const globalMissing: string[] = template('${name}').findMissingNames({});
// @ts-expect-error Typed global renderer requires its argument.
template<{ name: string }>('${name}')();
void [globalTyped, globalOnce, globalNames, globalMissing];

// GTF-001 also applies to the browser-global declaration surface.
function globalBatch<Values>(text: string, rows: readonly Values[]): string[] {
  return rows.map(template<Values>(text));
}
function globalFragmentBatch<Values>(text: string, rows: readonly Values[]): unknown[][] {
  return rows.map(template<Values>(text, { outputMode: 'fragments' }));
}
function globalDynamicBatch<Values>(text: string, rows: readonly Values[], options: template.Options) {
  const output: (string | unknown[])[] = rows.map(template<Values>(text, options));
  return output;
}
void [globalBatch, globalFragmentBatch, globalDynamicBatch];
