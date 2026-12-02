import template from 'go-template-fn';
import { render } from 'go-template-fn';
const greet = template<{ name: string }>('Hello ${name}', { requiredNames: 'all' });
const greeting: string = greet({ name: 'Ada' });
const fragments: unknown[] = render('${x}', { x: 7 }, { outputMode: 'fragments' });
const missingNames: string[] = greet.findMissingNames({});
if (
  greeting !== 'Hello Ada' ||
  fragments[0] !== 7 ||
  template('${ x }').placeholderNames[0] !== 'x' ||
  missingNames.length !== 1 ||
  missingNames[0] !== 'name'
)
  throw Error('CommonJS TypeScript consumer failed');
if (false) {
  // @ts-expect-error Checked values are required.
  greet();
  // @ts-expect-error The supplied value has the wrong type.
  greet({ name: 7 });
}
console.log('Compiled CommonJS default import passed');

// The installed CommonJS consumer exercises the same generic callback contract.
function renderRows<Values>(text: string, rows: readonly Values[]): string[] {
  return rows.map(template<Values>(text));
}
function renderFragmentRows<Values>(text: string, rows: readonly Values[]): unknown[][] {
  return rows.map(template<Values>(text, { outputMode: 'fragments' }));
}
const names = [{ name: 'Ada' }, { name: 'Michael' }] as const;
if (JSON.stringify(renderRows('Hello ${name}', names)) !== '["Hello Ada","Hello Michael"]')
  throw Error('Generic CommonJS renderer callback failed');
if (JSON.stringify(renderFragmentRows('${name}', names)) !== '[["Ada"],["Michael"]]')
  throw Error('Generic CommonJS fragment callback failed');
console.log('Generic CommonJS renderer callbacks passed');

// Concrete tuple forwarding, optional implementation typing, and explicitly annotated
// unions must work for consumers in all three output modes.
type ConsumerRow = { name: string };
type ConsumerId = { id: string };
function checkRendererRegression(value: unknown, expected: unknown) {
  if (JSON.stringify(value) !== JSON.stringify(expected)) throw new Error('Renderer declaration regression');
}
function checkRendererUnions(
  text: template.StringRenderer<ConsumerRow | undefined> | template.StringRenderer<ConsumerId | undefined>,
  fragments: template.FragmentRenderer<ConsumerRow | undefined> | template.FragmentRenderer<ConsumerId | undefined>,
  dynamic: template.Renderer<ConsumerRow | undefined> | template.Renderer<ConsumerId | undefined>,
  selected: string,
  fragmentMode: boolean
) {
  const values = { name: 'Ada', id: '42' };
  const strings: string[] = [text(values), text(), text(undefined)];
  const arrays: unknown[][] = [fragments(values), fragments(), fragments(undefined)];
  const mixed: (string | unknown[])[] = [dynamic(values), dynamic(), dynamic(undefined)];
  checkRendererRegression(strings, [selected, '', '']);
  checkRendererRegression(arrays, [[selected], [undefined], [undefined]]);
  checkRendererRegression(mixed, fragmentMode ? [[selected], [undefined], [undefined]] : [selected, '', '']);
}
function checkConcreteRendererRegressions(fragmentMode: boolean) {
  const row = { name: 'Ada' };
  const text = template<ConsumerRow>('${name}');
  const fragment = template<ConsumerRow>('${name}', { outputMode: 'fragments' });
  const dynamic = template<ConsumerRow>('${name}', { outputMode: fragmentMode ? 'fragments' : 'string' });
  const textArgs: Parameters<typeof text> = [row];
  const fragmentArgs: Parameters<typeof fragment> = [row];
  const dynamicArgs: Parameters<typeof dynamic> = [row];
  const textOutput: string = text(...textArgs);
  const fragmentOutput: unknown[] = fragment(...fragmentArgs);
  const dynamicOutput: string | unknown[] = dynamic(...dynamicArgs);
  checkRendererRegression(textOutput, 'Ada');
  checkRendererRegression(fragmentOutput, ['Ada']);
  checkRendererRegression(dynamicOutput, fragmentMode ? ['Ada'] : 'Ada');

  const optionalText = template<ConsumerRow | undefined>('${name}');
  const optionalFragment = template<ConsumerRow | undefined>('${name}', { outputMode: 'fragments' });
  const optionalDynamic = template<ConsumerRow | undefined>('${name}', {
    outputMode: fragmentMode ? 'fragments' : 'string'
  });
  const noTextArgs: Parameters<typeof optionalText> = [];
  const noFragmentArgs: Parameters<typeof optionalFragment> = [];
  const noDynamicArgs: Parameters<typeof optionalDynamic> = [];
  checkRendererRegression(optionalText(...noTextArgs), '');
  checkRendererRegression(optionalFragment(...noFragmentArgs), [undefined]);
  checkRendererRegression(optionalDynamic(...noDynamicArgs), fragmentMode ? [undefined] : '');
  checkRendererUnions(optionalText, optionalFragment, optionalDynamic, 'Ada', fragmentMode);
  checkRendererUnions(
    template<ConsumerId | undefined>('${id}'),
    template<ConsumerId | undefined>('${id}', { outputMode: 'fragments' }),
    template<ConsumerId | undefined>('${id}', { outputMode: fragmentMode ? 'fragments' : 'string' }),
    '42',
    fragmentMode
  );
}
const customOptionalText: template.StringRenderer<ConsumerRow | undefined> = (value) => (value ? value.name : '');
const customOptionalFragment: template.FragmentRenderer<ConsumerRow | undefined> = (value) =>
  value ? [value.name] : [];
const customOptionalDynamic: template.Renderer<ConsumerRow | undefined> = (value) => (value ? value.name : '');
const customDefaultText: template.StringRenderer = (value) => String(value);
const customDefaultFragment: template.FragmentRenderer = (value) => [value];
const customDefaultDynamic: template.Renderer = (value) => String(value);
checkRendererRegression(customOptionalText(), '');
checkRendererRegression(customOptionalText({ name: 'Ada' }), 'Ada');
checkRendererRegression(customOptionalFragment(), []);
checkRendererRegression(customOptionalFragment({ name: 'Ada' }), ['Ada']);
checkRendererRegression(customOptionalDynamic(), '');
checkRendererRegression(customOptionalDynamic({ name: 'Ada' }), 'Ada');
checkRendererRegression(customDefaultText(), 'undefined');
checkRendererRegression(customDefaultFragment('Ada'), ['Ada']);
checkRendererRegression(customDefaultDynamic(42), '42');
checkConcreteRendererRegressions(false);
checkConcreteRendererRegressions(true);
console.log('Concrete renderer typing regressions passed');

// Optional string options must remain string-only through generic wrappers.
function renderOnce<Values>(text: string, values: Values, options?: template.StringOptions | null): string {
  return render<Values>(text, values, options);
}
const oneShotDefaults: template.OneShotArguments<ConsumerRow> = [{ name: 'Ada' }, undefined];
checkRendererRegression(renderOnce('Hello ${name}', { name: 'Ada' }), 'Hello Ada');
checkRendererRegression(renderOnce('Hello ${name}', { name: 'Ada' }, undefined), 'Hello Ada');
checkRendererRegression(renderOnce('Hello ${name}', { name: 'Ada' }, null), 'Hello Ada');
checkRendererRegression(
  renderOnce('Hello ${name}', {}, { resolveMissing: (_name, placeholder) => placeholder }),
  'Hello ${name}'
);
checkRendererRegression(renderOnce<ConsumerRow | undefined>('Hello ${name}', undefined), 'Hello ');
checkRendererRegression(render<ConsumerRow>('Hello ${name}', ...oneShotDefaults), 'Hello Ada');
console.log('Generic one-shot options passed');

function makeOneShotArguments<Values>(
  values: Values,
  options?: template.StringOptions
): template.OneShotArguments<Values> {
  return [values, options];
}
checkRendererRegression(render<ConsumerRow>('Hello ${name}', ...makeOneShotArguments({ name: 'Ada' })), 'Hello Ada');
checkRendererRegression(
  render('Hello ${name}', ...makeOneShotArguments({}, { resolveMissing: (_name, placeholder) => placeholder })),
  'Hello ${name}'
);
