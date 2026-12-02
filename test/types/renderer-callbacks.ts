import template = require('../..');

// GTF-001: a renderer is a unary callback even while Values is still generic.
export function renderRows<Values>(text: string, rows: readonly Values[]): string[] {
  return rows.map(template<Values>(text));
}
export function renderFragmentRows<Values>(text: string, rows: readonly Values[]): unknown[][] {
  return rows.map(template<Values>(text, { outputMode: 'fragments' }));
}
export function renderDynamicRows<Values>(
  text: string,
  rows: readonly Values[],
  options: template.Options
): (string | unknown[])[] {
  return rows.map(template<Values>(text, options));
}
export function acceptRenderers<Values>(
  text: template.StringRenderer<Values>,
  fragments: template.FragmentRenderer<Values>,
  dynamic: template.Renderer<Values>,
  rows: readonly Values[]
) {
  const textCallback: (row: Values, index: number) => string = text;
  const fragmentCallback: (row: Values, index: number) => unknown[] = fragments;
  const dynamicCallback: (row: Values, index: number) => string | unknown[] = dynamic;
  return { text: rows.map(textCallback), fragments: rows.map(fragmentCallback), dynamic: rows.map(dynamicCallback) };
}

// Generic utilities use the public argument tuple and explicit output types.
// Unresolved Parameters/ReturnType restrictions are guarded in renderer-generic-limitations.ts.
export function rendererArguments<Values>(value: Values): template.ValueArguments<Values> {
  return [value];
}
export function renderValue<Values>(render: template.StringRenderer<Values>, value: Values): string {
  return render(value);
}
export function fragmentArguments<Values>(value: Values): template.ValueArguments<Values> {
  return [value];
}
export function fragmentValue<Values>(render: template.FragmentRenderer<Values>, value: Values): unknown[] {
  return render(value);
}
export function dynamicArguments<Values>(value: Values): template.ValueArguments<Values> {
  return [value];
}
export function dynamicValue<Values>(render: template.Renderer<Values>, value: Values): string | unknown[] {
  return render(value);
}

interface Row {
  readonly name: string;
  format: (value: { count: number }) => string;
}
const text = template<Row>('${name}');
const fragments = template<Row>('${name}', { outputMode: 'fragments' });
const dynamic = template<Row>('${name}', { outputMode: Math.random() > 0.5 ? 'fragments' : 'string' });
const output: string = text({
  name: 'Michael',
  format(value) {
    const count: number = value.count;
    // @ts-expect-error Contextual callback input must not become any.
    const invalid: string = value.count;
    // @ts-expect-error Unknown callback members must remain errors.
    void value.missing;
    void invalid;
    return String(count);
  }
});
const parts: unknown[] = fragments({
  name: 'Michael',
  format(value) {
    // @ts-expect-error Fragment input callbacks must retain their contextual type.
    const invalid: string = value.count;
    void invalid;
    return String(value.count);
  }
});
const either: string | unknown[] = dynamic({
  name: 'Michael',
  format(value) {
    // @ts-expect-error Dynamic-output callbacks must retain their contextual type.
    const invalid: string = value.count;
    void invalid;
    return String(value.count);
  }
});

// These negative controls are type-checked but never deliberately executed.
if (false) {
  // @ts-expect-error A concrete Values type still requires an argument.
  text();
  // @ts-expect-error Fragment renderers still require an argument.
  fragments();
  // @ts-expect-error Dynamic renderers still require an argument.
  dynamic();
  // @ts-expect-error Wrong callback return type must not be accepted by another signature.
  text({ name: 'M', format: (value) => value.count });
  // @ts-expect-error Callers cannot invent additional renderer parameters.
  text({ name: 'M', format: () => '1' }, 1);
  // @ts-expect-error Literal fragment output must not widen to any or string.
  const wrongText: string = fragments({ name: 'M', format: () => '1' });
  // @ts-expect-error Dynamic output cannot guarantee a string.
  const wrongDynamic: string = dynamic({ name: 'M', format: () => '1' });
  void [wrongText, wrongDynamic];
}

const optional = template<Row | undefined>('${name}');
const noValues: string = optional();
const explicitUndefined: string = optional(undefined);
const tuple: string = template<readonly [string, number]>('${0}: ${1}')(['M', 1] as const);
const batches: string[] = renderRows('${name}', [{ name: 'Michael' }] as const);
const fragmentBatches: unknown[][] = renderFragmentRows('${name}', [{ name: 'Michael' }] as const);
void [output, parts, either, noValues, explicitUndefined, tuple, batches, fragmentBatches];

// A generic decorator bridges the equivalent conditional-rest and unary shapes explicitly.
export function restoreString<Values>(
  render: (...args: template.ValueArguments<Values>) => string
): template.StringRenderer<Values> {
  return render as template.StringRenderer<Values>;
}
export function restoreFragments<Values>(
  render: (...args: template.ValueArguments<Values>) => unknown[]
): template.FragmentRenderer<Values> {
  return render as template.FragmentRenderer<Values>;
}
export function restoreDynamic<Values>(
  render: (...args: template.ValueArguments<Values>) => string | unknown[]
): template.Renderer<Values> {
  return render as template.Renderer<Values>;
}
export function decorateString<Values>(render: template.StringRenderer<Values>): template.StringRenderer<Values> {
  const forward = render as (...args: template.ValueArguments<Values>) => string;
  return ((...args: template.ValueArguments<Values>) => forward(...args)) as template.StringRenderer<Values>;
}
export function decorateFragments<Values>(
  render: template.FragmentRenderer<Values>
): template.FragmentRenderer<Values> {
  const forward = render as (...args: template.ValueArguments<Values>) => unknown[];
  return ((...args: template.ValueArguments<Values>) => forward(...args)) as template.FragmentRenderer<Values>;
}
export function decorateDynamic<Values>(render: template.Renderer<Values>): template.Renderer<Values> {
  const forward = render as (...args: template.ValueArguments<Values>) => string | unknown[];
  return ((...args: template.ValueArguments<Values>) => forward(...args)) as template.Renderer<Values>;
}

// Renderer annotations provide contextual parameter types to their implementations.
const customString: template.StringRenderer<Row> = (row) => {
  // @ts-expect-error Renderer inputs must retain their contextual type.
  const bad: number = row.name;
  void bad;
  return row.name;
};
const customFragments: template.FragmentRenderer<Row> = (row) => {
  // @ts-expect-error Fragment renderer inputs must retain their contextual type.
  const bad: number = row.name;
  void bad;
  return [row.name];
};
const customDynamic: template.Renderer<Row> = (row) => {
  // @ts-expect-error Dynamic renderer inputs must retain their contextual type.
  const bad: number = row.name;
  void bad;
  return row.name;
};
void [customString, customFragments, customDynamic];

// ValueArguments preserves omission rules at a generic wrapper boundary; assert the callee shape once.

export function forwardStringArguments<Values>(
  render: template.StringRenderer<Values>,
  args: template.ValueArguments<Values>
): string {
  const forward = render as (...args: template.ValueArguments<Values>) => string;
  return forward(...args);
}
export function forwardFragmentArguments<Values>(
  render: template.FragmentRenderer<Values>,
  args: template.ValueArguments<Values>
): unknown[] {
  const forward = render as (...args: template.ValueArguments<Values>) => unknown[];
  return forward(...args);
}
export function forwardDynamicArguments<Values>(
  render: template.Renderer<Values>,
  args: template.ValueArguments<Values>
): string | unknown[] {
  const forward = render as (...args: template.ValueArguments<Values>) => string | unknown[];
  return forward(...args);
}

export function optionalString<Values>(
  render: template.StringRenderer<Values | undefined>,
  args: template.ValueArguments<Values | undefined>
): string[] {
  const forward = render as (...args: template.ValueArguments<Values | undefined>) => string;
  return [forward(...args), render(undefined), forward()];
}
export function optionalFragments<Values>(
  render: template.FragmentRenderer<Values | undefined>,
  args: template.ValueArguments<Values | undefined>
): unknown[][] {
  const forward = render as (...args: template.ValueArguments<Values | undefined>) => unknown[];
  return [forward(...args), render(undefined), forward()];
}
export function optionalDynamic<Values>(
  render: template.Renderer<Values | undefined>,
  args: template.ValueArguments<Values | undefined>
): (string | unknown[])[] {
  const forward = render as (...args: template.ValueArguments<Values | undefined>) => string | unknown[];
  return [forward(...args), render(undefined), forward()];
}

export function optionalStringParameters<Values>(
  render: template.StringRenderer<Values | undefined>,
  args: Parameters<typeof render>
) {
  const forward = render as (...args: Parameters<typeof render>) => string;
  return forward(...args);
}
export function optionalFragmentParameters<Values>(
  render: template.FragmentRenderer<Values | undefined>,
  args: Parameters<typeof render>
) {
  const forward = render as (...args: Parameters<typeof render>) => unknown[];
  return forward(...args);
}
export function optionalDynamicParameters<Values>(
  render: template.Renderer<Values | undefined>,
  args: Parameters<typeof render>
) {
  const forward = render as (...args: Parameters<typeof render>) => string | unknown[];
  return forward(...args);
}

export function optionalStringDecorator<Values>(
  render: template.StringRenderer<Values | undefined>
): template.StringRenderer<Values | undefined> {
  const forward = render as (...args: template.ValueArguments<Values | undefined>) => string;
  return (...args: template.ValueArguments<Values | undefined>) => forward(...args);
}
export function optionalFragmentDecorator<Values>(
  render: template.FragmentRenderer<Values | undefined>
): template.FragmentRenderer<Values | undefined> {
  const forward = render as (...args: template.ValueArguments<Values | undefined>) => unknown[];
  return (...args: template.ValueArguments<Values | undefined>) => forward(...args);
}
export function optionalDynamicDecorator<Values>(
  render: template.Renderer<Values | undefined>
): template.Renderer<Values | undefined> {
  const forward = render as (...args: template.ValueArguments<Values | undefined>) => string | unknown[];
  return (...args: template.ValueArguments<Values | undefined>) => forward(...args);
}

export function optionalGenericRows<Values>(
  text: string,
  rows: readonly (Values | undefined)[],
  options: template.Options
) {
  const strings: string[] = rows.map(template<Values | undefined>(text));
  const fragments: unknown[][] = rows.map(template<Values | undefined>(text, { outputMode: 'fragments' }));
  const dynamic: (string | unknown[])[] = rows.map(template<Values | undefined>(text, options));
  return { strings, fragments, dynamic };
}

const forwardRow: Row = { name: 'Michael', format: (value) => String(value.count) };
const forwardedText: string = forwardStringArguments<Row>(text, [forwardRow]);
const forwardedFragments: unknown[] = forwardFragmentArguments<Row>(fragments, [forwardRow]);
const forwardedDynamic: string | unknown[] = forwardDynamicArguments<Row>(dynamic, [forwardRow]);
const forwardedOptionalText: string = forwardStringArguments<Row | undefined>(optional, []);
const forwardedOptionalFragments: unknown[] = forwardFragmentArguments<Row | undefined>(
  template<Row | undefined>('name', { outputMode: 'fragments' }),
  []
);
const forwardedOptionalDynamic: string | unknown[] = forwardDynamicArguments<Row | undefined>(
  template<Row | undefined>('name', { outputMode: Math.random() > 0.5 ? 'fragments' : 'string' }),
  []
);
if (false) {
  // @ts-expect-error Generic forwarding still requires values for a required string renderer.
  forwardStringArguments<Row>(text, []);
  // @ts-expect-error Generic forwarding still requires values for a required fragment renderer.
  forwardFragmentArguments<Row>(fragments, []);
  // @ts-expect-error Generic forwarding still requires values for a required dynamic renderer.
  forwardDynamicArguments<Row>(dynamic, []);
}
void [
  forwardedText,
  forwardedFragments,
  forwardedDynamic,
  forwardedOptionalText,
  forwardedOptionalFragments,
  forwardedOptionalDynamic
];

// Optional/default annotations contextually type custom implementations in every mode.
const customOptionalString: template.StringRenderer<Row | undefined> = (row) => {
  // @ts-expect-error Optional renderer inputs must not become any.
  const bad: number | undefined = row?.name;
  void bad;
  return row?.name ?? '';
};
const customOptionalFragments: template.FragmentRenderer<Row | undefined> = (row) => {
  // @ts-expect-error Optional fragment inputs must not become any.
  const bad: number | undefined = row?.name;
  void bad;
  return [row?.name];
};
const customOptionalDynamic: template.Renderer<Row | undefined> = (row) => {
  // @ts-expect-error Optional dynamic inputs must not become any.
  const bad: number | undefined = row?.name;
  void bad;
  return row?.name ?? '';
};
const customDefaultString: template.StringRenderer = (value) => {
  // @ts-expect-error The default renderer input remains unknown.
  void value.name;
  return String(value);
};
const customDefaultFragments: template.FragmentRenderer = (value) => {
  // @ts-expect-error The default fragment renderer input remains unknown.
  void value.name;
  return [value];
};
const customDefaultDynamic: template.Renderer = (value) => {
  // @ts-expect-error The default dynamic renderer input remains unknown.
  void value.name;
  return [value];
};
void [
  customOptionalString,
  customOptionalFragments,
  customOptionalDynamic,
  customDefaultString,
  customDefaultFragments,
  customDefaultDynamic
];

// Renderer assignments must remain contravariant even if normalization uses method types.
export function rendererVariance(
  narrowString: template.StringRenderer<Row & { extra: string }>,
  narrowFragments: template.FragmentRenderer<Row & { extra: string }>,
  narrowDynamic: template.Renderer<Row & { extra: string }>,
  narrowOptionalString: template.StringRenderer<(Row & { extra: string }) | undefined>,
  narrowOptionalFragments: template.FragmentRenderer<(Row & { extra: string }) | undefined>,
  narrowOptionalDynamic: template.Renderer<(Row & { extra: string }) | undefined>
) {
  // @ts-expect-error A string renderer that requires extra cannot handle every Row.
  const wideString: template.StringRenderer<Row> = narrowString;
  // @ts-expect-error A fragment renderer that requires extra cannot handle every Row.
  const wideFragments: template.FragmentRenderer<Row> = narrowFragments;
  // @ts-expect-error A dynamic renderer that requires extra cannot handle every Row.
  const wideDynamic: template.Renderer<Row> = narrowDynamic;
  // @ts-expect-error Optional string renderers must preserve their input requirements.
  const wideOptionalString: template.StringRenderer<Row | undefined> = narrowOptionalString;
  // @ts-expect-error Optional fragment renderers must preserve their input requirements.
  const wideOptionalFragments: template.FragmentRenderer<Row | undefined> = narrowOptionalFragments;
  // @ts-expect-error Optional dynamic renderers must preserve their input requirements.
  const wideOptionalDynamic: template.Renderer<Row | undefined> = narrowOptionalDynamic;
  void [wideString, wideFragments, wideDynamic, wideOptionalString, wideOptionalFragments, wideOptionalDynamic];
}

// Concrete Parameters tuples can be spread back into each renderer mode.
const stringArgs: Parameters<typeof text> = [forwardRow];
const fragmentArgs: Parameters<typeof fragments> = [forwardRow];
const dynamicArgs: Parameters<typeof dynamic> = [forwardRow];
const spreadString: string = text(...stringArgs);
const spreadFragments: unknown[] = fragments(...fragmentArgs);
const spreadDynamic: string | unknown[] = dynamic(...dynamicArgs);
const optionalFragment = template<Row | undefined>('${name}', { outputMode: 'fragments' });
const optionalDynamicRenderer = template<Row | undefined>('${name}', {
  outputMode: Math.random() > 0.5 ? 'fragments' : 'string'
});
const optionalStringArgs: Parameters<typeof optional> = [];
const optionalFragmentArgs: Parameters<typeof optionalFragment> = [];
const optionalDynamicArgs: Parameters<typeof optionalDynamicRenderer> = [];
const spreadOptionalString: string = optional(...optionalStringArgs);
const spreadOptionalFragments: unknown[] = optionalFragment(...optionalFragmentArgs);
const spreadOptionalDynamic: string | unknown[] = optionalDynamicRenderer(...optionalDynamicArgs);
void [
  spreadString,
  spreadFragments,
  spreadDynamic,
  spreadOptionalString,
  spreadOptionalFragments,
  spreadOptionalDynamic
];

// Binding keeps the generic public contract through a narrow renderer assertion.
export function bindString<Values>(render: template.StringRenderer<Values>): template.StringRenderer<Values> {
  return render.bind(undefined) as template.StringRenderer<Values>;
}
export function bindFragments<Values>(render: template.FragmentRenderer<Values>): template.FragmentRenderer<Values> {
  return render.bind(undefined) as template.FragmentRenderer<Values>;
}
export function bindDynamic<Values>(render: template.Renderer<Values>): template.Renderer<Values> {
  return render.bind(undefined) as template.Renderer<Values>;
}
export function inferredOptionalRenderers<Values>(value: Values, options: template.Options) {
  const text = template<Values | undefined>('${name}');
  const fragments = template<Values | undefined>('${name}', { outputMode: 'fragments' });
  const dynamic = template<Values | undefined>('${name}', options);
  const textResult: string = text(undefined);
  const fragmentResult: unknown[] = fragments(undefined);
  const dynamicResult: string | unknown[] = dynamic(undefined);
  return [textResult, fragmentResult, dynamicResult, text(value), fragments(value), dynamic(value)];
}
const boundText: string = bindString(text)(forwardRow);
const boundFragments: unknown[] = bindFragments(fragments)(forwardRow);
const boundDynamic: string | unknown[] = bindDynamic(dynamic)(forwardRow);
const boundOptionalText: string = bindString<Row | undefined>(optional)();
const boundOptionalFragments: unknown[] = bindFragments<Row | undefined>(optionalFragment)();
const boundOptionalDynamic: string | unknown[] = bindDynamic<Row | undefined>(optionalDynamicRenderer)();
if (false) {
  // @ts-expect-error Binding must preserve the required argument.
  bindString(text)();
  // @ts-expect-error Fragment binding must preserve the required argument.
  bindFragments(fragments)();
  // @ts-expect-error Dynamic binding must preserve the required argument.
  bindDynamic(dynamic)();
  // @ts-expect-error A wrapper cannot accept the wrong string input.
  forwardStringArguments<Row>(text, [{ name: 7 }]);
  // @ts-expect-error A wrapper cannot accept the wrong fragment input.
  forwardFragmentArguments<Row>(fragments, [{ name: 7 }]);
  // @ts-expect-error A wrapper cannot accept the wrong dynamic input.
  forwardDynamicArguments<Row>(dynamic, [{ name: 7 }]);
  // @ts-expect-error Fragment renderers reject additional arguments.
  fragments(forwardRow, 1);
  // @ts-expect-error Dynamic renderers reject additional arguments.
  dynamic(forwardRow, 1);
  // @ts-expect-error Optional custom implementations reject incorrect inputs.
  customOptionalString({ name: 7 });
  // @ts-expect-error Optional custom fragment implementations reject incorrect inputs.
  customOptionalFragments({ name: 7 });
  // @ts-expect-error Optional custom dynamic implementations reject incorrect inputs.
  customOptionalDynamic({ name: 7 });
}
void [boundText, boundFragments, boundDynamic, boundOptionalText, boundOptionalFragments, boundOptionalDynamic];
