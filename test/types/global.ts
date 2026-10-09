/// <reference path="../../index.d.ts" />
const globalText: string = template('${name}')({ name: 'Michael' });
const globalFragments: unknown[] = template('${name}', { returnAsFragments: true })({ name: 'Michael' });
void [globalText, globalFragments];

const globalTyped: string = template<{ name: string }>('${name}', { missing: 'throw' })({ name: 'M' });
const globalOnce: string = template.render('${name}', { name: 'M' });
const globalNames: string[] = template.getPlaceholderNames('${name}');
const globalMissing: string[] = template.getMissingPlaceholderNames('${name}', {});
// @ts-expect-error Typed global renderer requires its argument.
template<{ name: string }>('${name}')();
void [globalTyped, globalOnce, globalNames, globalMissing];

// GTF-001 also applies to the browser-global declaration surface.
function globalBatch<Values>(text: string, rows: readonly Values[]): string[] {
  return rows.map(template<Values>(text));
}
function globalFragmentBatch<Values>(text: string, rows: readonly Values[]): unknown[][] {
  return rows.map(template<Values>(text, { returnAsFragments: true }));
}
function globalDynamicBatch<Values>(text: string, rows: readonly Values[], options: template.Options) {
  const output: (string | unknown[])[] = rows.map(template<Values>(text, options));
  return output;
}
void [globalBatch, globalFragmentBatch, globalDynamicBatch];
