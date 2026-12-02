import template = require('../..');

type First = { first: string };
type Last = { last: string };

// Differently typed renderers remain callable with values accepted by both branches.
export function renderUnions(flag: boolean, options: template.Options) {
  const values = { first: 'Ada', last: 'Lovelace' };
  const text = flag ? template<First>('${first}') : template<Last>('${last}');
  const fragments = flag
    ? template<First>('${first}', { outputMode: 'fragments' })
    : template<Last>('${last}', { outputMode: 'fragments' });
  const dynamic = flag ? template<First>('${first}', options) : template<Last>('${last}', options);
  const textResult: string = text(values);
  const fragmentResult: unknown[] = fragments(values);
  const dynamicResult: string | unknown[] = dynamic(values);

  if (false) {
    // @ts-expect-error A required union cannot omit values.
    text();
    // @ts-expect-error Every possible renderer must accept the values.
    text({ first: 'Ada' });
    // @ts-expect-error A required fragment union cannot omit values.
    fragments();
    // @ts-expect-error Every possible fragment renderer must accept the values.
    fragments({ last: 'Lovelace' });
    // @ts-expect-error A required dynamic union cannot omit values.
    dynamic();
    // @ts-expect-error Every possible dynamic renderer must accept the values.
    dynamic({ first: 'Ada' });
  }
  return { textResult, fragmentResult, dynamicResult };
}

// Omission is valid only when all branches accept undefined.
export function renderOptionalUnions(flag: boolean, options: template.Options) {
  const values = { first: 'Ada', last: 'Lovelace' };
  const text = flag ? template<First | undefined>('${first}') : template<Last | undefined>('${last}');
  const fragments = flag
    ? template<First | undefined>('${first}', { outputMode: 'fragments' })
    : template<Last | undefined>('${last}', { outputMode: 'fragments' });
  const dynamic = flag
    ? template<First | undefined>('${first}', options)
    : template<Last | undefined>('${last}', options);
  const textResults: string[] = [text(values), text(), text(undefined)];
  const fragmentResults: unknown[][] = [fragments(values), fragments(), fragments(undefined)];
  const dynamicResults: (string | unknown[])[] = [dynamic(values), dynamic(), dynamic(undefined)];

  if (false) {
    // @ts-expect-error Supplied values must still satisfy every optional branch.
    text({ first: 'Ada' });
    // @ts-expect-error Supplied fragment values must satisfy every optional branch.
    fragments({ last: 'Lovelace' });
    // @ts-expect-error Supplied dynamic values must satisfy every optional branch.
    dynamic({ first: 'Ada' });
  }
  return { textResults, fragmentResults, dynamicResults };
}

export function renderMixedUnions(flag: boolean, options: template.Options) {
  const values = { first: 'Ada', last: 'Lovelace' };
  const text = flag ? template<First | undefined>('${first}') : template<Last>('${last}');
  const fragments = flag
    ? template<First | undefined>('${first}', { outputMode: 'fragments' })
    : template<Last>('${last}', { outputMode: 'fragments' });
  const dynamic = flag ? template<First | undefined>('${first}', options) : template<Last>('${last}', options);
  const textResult: string = text(values);
  const fragmentResult: unknown[] = fragments(values);
  const dynamicResult: string | unknown[] = dynamic(values);

  if (false) {
    // @ts-expect-error One optional branch does not make the union optional.
    text();
    // @ts-expect-error Undefined is not accepted by the required branch.
    text(undefined);
    // @ts-expect-error One optional fragment branch does not make the union optional.
    fragments();
    // @ts-expect-error Undefined is not accepted by the required fragment branch.
    fragments(undefined);
    // @ts-expect-error One optional dynamic branch does not make the union optional.
    dynamic();
    // @ts-expect-error Undefined is not accepted by the required dynamic branch.
    dynamic(undefined);
  }
  return { textResult, fragmentResult, dynamicResult };
}

// Explicit unions preserve their signatures without conditional-expression simplification.
export function annotatedOptionalUnions(
  text: template.StringRenderer<First | undefined> | template.StringRenderer<Last | undefined>,
  fragments: template.FragmentRenderer<First | undefined> | template.FragmentRenderer<Last | undefined>,
  dynamic: template.Renderer<First | undefined> | template.Renderer<Last | undefined>,
  mixed: template.StringRenderer<First | undefined> | template.FragmentRenderer<Last | undefined>
) {
  const values = { first: 'Ada', last: 'Lovelace' };
  const strings: string[] = [text(), text(undefined), text(values)];
  const arrays: unknown[][] = [fragments(), fragments(undefined), fragments(values)];
  const either: (string | unknown[])[] = [dynamic(), dynamic(undefined), dynamic(values)];
  const mixedResults: (string | unknown[])[] = [mixed(), mixed(undefined), mixed(values)];
  if (false) {
    // @ts-expect-error Explicit string unions require values accepted by every member.
    text({ first: 'Ada' });
    // @ts-expect-error Explicit fragment unions require values accepted by every member.
    fragments({ last: 'Lovelace' });
    // @ts-expect-error Explicit dynamic unions require values accepted by every member.
    dynamic({ first: 'Ada' });
    // @ts-expect-error Mixed output modes do not relax the values requirement.
    mixed({ last: 'Lovelace' });
    // @ts-expect-error Mixed output modes cannot promise a string.
    const wrong: string = mixed(values);
    void wrong;
  }
  return { strings, arrays, either, mixedResults };
}

export function annotatedMixedRequiredUnions(
  text: template.StringRenderer<First | undefined> | template.StringRenderer<Last>,
  fragments: template.FragmentRenderer<First | undefined> | template.FragmentRenderer<Last>,
  dynamic: template.Renderer<First | undefined> | template.Renderer<Last>,
  mixed: template.StringRenderer<First | undefined> | template.FragmentRenderer<Last>
) {
  const values = { first: 'Ada', last: 'Lovelace' };
  const stringResult: string = text(values);
  const fragmentsResult: unknown[] = fragments(values);
  const dynamicResult: string | unknown[] = dynamic(values);
  const mixedResult: string | unknown[] = mixed(values);
  if (false) {
    // @ts-expect-error Explicit unions cannot omit a required branch's argument.
    text();
    // @ts-expect-error Explicit fragment unions cannot omit a required branch's argument.
    fragments();
    // @ts-expect-error Explicit dynamic unions cannot omit a required branch's argument.
    dynamic();
    // @ts-expect-error Explicit mixed-mode unions cannot omit a required branch's argument.
    mixed();
    // @ts-expect-error Undefined cannot satisfy the required string branch.
    text(undefined);
    // @ts-expect-error Undefined cannot satisfy the required fragment branch.
    fragments(undefined);
    // @ts-expect-error Undefined cannot satisfy the required dynamic branch.
    dynamic(undefined);
    // @ts-expect-error Undefined cannot satisfy the required mixed-mode branch.
    mixed(undefined);
  }
  return { stringResult, fragmentsResult, dynamicResult, mixedResult };
}

export function annotatedRequiredUnions(
  text: template.StringRenderer<First> | template.StringRenderer<Last>,
  fragments: template.FragmentRenderer<First> | template.FragmentRenderer<Last>,
  dynamic: template.Renderer<First> | template.Renderer<Last>
) {
  const values = { first: 'Ada', last: 'Lovelace' };
  const stringResult: string = text(values);
  const fragmentsResult: unknown[] = fragments(values);
  const dynamicResult: string | unknown[] = dynamic(values);
  if (false) {
    // @ts-expect-error Required string unions cannot omit values.
    text();
    // @ts-expect-error Required fragment unions cannot omit values.
    fragments();
    // @ts-expect-error Required dynamic unions cannot omit values.
    dynamic();
    // @ts-expect-error Every required string branch must accept the input.
    text({ first: 'Ada' });
    // @ts-expect-error Every required fragment branch must accept the input.
    fragments({ last: 'Lovelace' });
    // @ts-expect-error Every required dynamic branch must accept the input.
    dynamic({ first: 'Ada' });
  }
  return { stringResult, fragmentsResult, dynamicResult };
}

// A declared variable must work without control-flow narrowing its annotation.
declare const optionalUnionVariable:
  template.StringRenderer<First | undefined> | template.StringRenderer<Last | undefined>;
const optionalVariableResults: string[] = [
  optionalUnionVariable(),
  optionalUnionVariable(undefined),
  optionalUnionVariable({ first: 'Ada', last: 'Lovelace' })
];
void optionalVariableResults;

// Generic unions must accept the intersection of the branches' value types.
export function genericUnions<A, B>(
  text: template.StringRenderer<A> | template.StringRenderer<B>,
  fragments: template.FragmentRenderer<A> | template.FragmentRenderer<B>,
  dynamic: template.Renderer<A> | template.Renderer<B>,
  values: A & B
) {
  const stringResult: string = text(values);
  const fragmentsResult: unknown[] = fragments(values);
  const dynamicResult: string | unknown[] = dynamic(values);
  return { stringResult, fragmentsResult, dynamicResult };
}

export function genericOptionalUnions<A, B>(
  text: template.StringRenderer<A | undefined> | template.StringRenderer<B | undefined>,
  fragments: template.FragmentRenderer<A | undefined> | template.FragmentRenderer<B | undefined>,
  dynamic: template.Renderer<A | undefined> | template.Renderer<B | undefined>,
  values: A & B
) {
  const strings: string[] = [text(values), text(undefined)];
  const arrays: unknown[][] = [fragments(values), fragments(undefined)];
  const either: (string | unknown[])[] = [dynamic(values), dynamic(undefined)];
  return { strings, arrays, either };
}
