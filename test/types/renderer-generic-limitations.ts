import template = require('../..');

// These uncalled functions preserve the exact unsupported generic forms for TypeScript 5.8.3.
// Working migrations live in renderer-callbacks.ts: use ValueArguments and explicit output
// types, and assert the equivalent rest-callee shape at a generic forwarding boundary.
export function genericUtilityLimitations<Values>(
  text: template.StringRenderer<Values>,
  fragments: template.FragmentRenderer<Values>,
  dynamic: template.Renderer<Values>,
  value: Values
) {
  // @ts-expect-error Unresolved Parameters cannot infer a constructed tuple.
  const textArgs: Parameters<typeof text> = [value];
  // @ts-expect-error Unresolved Parameters cannot infer a constructed tuple.
  const fragmentArgs: Parameters<typeof fragments> = [value];
  // @ts-expect-error Unresolved Parameters cannot infer a constructed tuple.
  const dynamicArgs: Parameters<typeof dynamic> = [value];
  // @ts-expect-error Unresolved ReturnType cannot verify the known output type.
  const textResult: ReturnType<typeof text> = text(value);
  // @ts-expect-error Unresolved ReturnType cannot verify the known output type.
  const fragmentResult: ReturnType<typeof fragments> = fragments(value);
  // @ts-expect-error Unresolved ReturnType cannot verify the known output type.
  const dynamicResult: ReturnType<typeof dynamic> = dynamic(value);
  return { textArgs, fragmentArgs, dynamicArgs, textResult, fragmentResult, dynamicResult };
}

export function genericSpreadLimitations<Values>(
  text: template.StringRenderer<Values>,
  fragments: template.FragmentRenderer<Values>,
  dynamic: template.Renderer<Values>,
  textArgs: Parameters<typeof text>,
  fragmentArgs: Parameters<typeof fragments>,
  dynamicArgs: Parameters<typeof dynamic>,
  args: template.ValueArguments<Values>
) {
  // @ts-expect-error Unresolved Parameters cannot be spread into the conditional unary callee.
  text(...textArgs);
  // @ts-expect-error Unresolved Parameters cannot be spread into the conditional unary callee.
  fragments(...fragmentArgs);
  // @ts-expect-error Unresolved Parameters cannot be spread into the conditional unary callee.
  dynamic(...dynamicArgs);
  // @ts-expect-error ValueArguments needs an explicit rest-callee assertion while Values is generic.
  text(...args);
  // @ts-expect-error ValueArguments needs an explicit rest-callee assertion while Values is generic.
  fragments(...args);
  // @ts-expect-error ValueArguments needs an explicit rest-callee assertion while Values is generic.
  dynamic(...args);
}

export function genericRestAssignmentLimitations<Values>(
  text: (...args: template.ValueArguments<Values>) => string,
  fragments: (...args: template.ValueArguments<Values>) => unknown[],
  dynamic: (...args: template.ValueArguments<Values>) => string | unknown[]
) {
  // @ts-expect-error Equivalent conditional-rest functions need an explicit renderer assertion.
  const textRenderer: template.StringRenderer<Values> = text;
  // @ts-expect-error Equivalent conditional-rest functions need an explicit renderer assertion.
  const fragmentRenderer: template.FragmentRenderer<Values> = fragments;
  // @ts-expect-error Equivalent conditional-rest functions need an explicit renderer assertion.
  const dynamicRenderer: template.Renderer<Values> = dynamic;
  return { textRenderer, fragmentRenderer, dynamicRenderer };
}

export function genericOptionalOmissionLimitations<Values>(
  text: template.StringRenderer<Values | undefined>,
  fragments: template.FragmentRenderer<Values | undefined>,
  dynamic: template.Renderer<Values | undefined>
) {
  // @ts-expect-error An unresolved optional Values type still needs explicit undefined or a callee assertion.
  text();
  // @ts-expect-error An unresolved optional Values type still needs explicit undefined or a callee assertion.
  fragments();
  // @ts-expect-error An unresolved optional Values type still needs explicit undefined or a callee assertion.
  dynamic();
}

export function genericBindLimitations<Values>(
  text: template.StringRenderer<Values>,
  fragments: template.FragmentRenderer<Values>,
  dynamic: template.Renderer<Values>
) {
  // @ts-expect-error Generic bind cannot restore the unresolved conditional renderer type.
  const boundText: template.StringRenderer<Values> = text.bind(undefined);
  // @ts-expect-error Generic bind cannot restore the unresolved conditional renderer type.
  const boundFragments: template.FragmentRenderer<Values> = fragments.bind(undefined);
  // @ts-expect-error Generic bind cannot restore the unresolved conditional renderer type.
  const boundDynamic: template.Renderer<Values> = dynamic.bind(undefined);
  return { boundText, boundFragments, boundDynamic };
}
