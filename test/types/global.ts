/// <reference path="../../index.d.ts" />
{
  const template = goTemplateFn;
  const { render } = template;
  const globalText: string = template('${name}')({ name: 'Guest' });
  const globalFragments: unknown[] = template('${name}', { outputMode: 'fragments' })({ name: 'Guest' });

  const globalTyped: string = template<{ name: string }>('${name}', { requiredNames: 'all' })({
    name: 'Guest'
  });
  const globalOnce: string = render('${name}', { name: 'Guest' });
  const globalNames: readonly string[] = template('${name}').placeholderNames;
  const globalMissing: string[] = template('${name}').findMissingNames({});
  // @ts-expect-error Typed global renderer requires its argument.
  template<{ name: string }>('${name}')();
  void [globalText, globalFragments, globalTyped, globalOnce, globalNames, globalMissing];
}

// @ts-expect-error The global declaration must leave the name template available to the page.
template('${name}');

// GTF-001 also applies to the browser-global declaration surface.
function globalBatch<Values>(text: string, rows: readonly Values[]): string[] {
  return rows.map(goTemplateFn<Values>(text));
}
function globalFragmentBatch<Values>(text: string, rows: readonly Values[]): unknown[][] {
  return rows.map(goTemplateFn<Values>(text, { outputMode: 'fragments' }));
}
function globalDynamicBatch<Values>(text: string, rows: readonly Values[], options: goTemplateFn.Options) {
  const output: (string | unknown[])[] = rows.map(goTemplateFn<Values>(text, options));
  return output;
}
void [globalBatch, globalFragmentBatch, globalDynamicBatch];
