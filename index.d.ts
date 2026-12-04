/**
 * Creates a reusable renderer that replaces literal placeholders with supplied values.
 * Supply `Values` explicitly to check renderer inputs; template text is not type-parsed.
 * Names are literal property names. Output is not HTML-escaped or sanitised.
 * @param strTemplate Template text. Nullish text produces empty output; other non-string inputs are rejected.
 * @param options Non-array compilation options. Recognised properties are read once, including inherited properties; unknown properties are ignored.
 * @throws `TypeError` for invalid text or recognised options. Option getter and proxy-trap errors propagate unchanged. Value errors occur when the renderer is called.
 * @returns A reusable renderer that returns a fresh raw-fragment array. Values retain their original identities.
 * @see https://github.com/fishgoldworks/go-template-fn/blob/master/docs/API.md#templatetext-options
 */
declare function template<Values = unknown>(
  strTemplate: string | null | undefined,
  options: template.FragmentOptions
): template.CompiledRenderer<template.FragmentRenderer<Values>>;
/**
 * Creates a reusable renderer that replaces literal placeholders with supplied values.
 * Supply `Values` explicitly to check renderer inputs; template text is not type-parsed.
 * Names are literal property names. Output is not HTML-escaped or sanitised.
 * @param strTemplate Template text. Nullish text produces empty output; other non-string inputs are rejected.
 * @param options Non-array compilation options. Recognised properties are read once, including inherited properties; unknown properties are ignored.
 * @throws `TypeError` for invalid text or recognised options. Option getter and proxy-trap errors propagate unchanged. Value errors occur when the renderer is called.
 * @returns A reusable renderer that returns a string. Supplied `null` and `undefined` contribute empty text.
 * @see https://github.com/fishgoldworks/go-template-fn/blob/master/docs/API.md#templatetext-options
 */
declare function template<Values = unknown>(
  strTemplate?: string | null,
  options?: template.StringOptions | null
): template.CompiledRenderer<template.StringRenderer<Values>>;
/**
 * Creates a reusable renderer that replaces literal placeholders with supplied values.
 * Supply `Values` explicitly to check renderer inputs; template text is not type-parsed.
 * Names are literal property names. Output is not HTML-escaped or sanitised.
 * @param strTemplate Template text. Nullish text produces empty output; other non-string inputs are rejected.
 * @param options Non-array compilation options. Recognised properties are read once, including inherited properties; unknown properties are ignored.
 * @throws `TypeError` for invalid text or recognised options. Option getter and proxy-trap errors propagate unchanged. Value errors occur when the renderer is called.
 * @returns A reusable renderer that returns a string by default or a fresh raw-fragment array when `outputMode` is `"fragments"`.
 * @see https://github.com/fishgoldworks/go-template-fn/blob/master/docs/API.md#templatetext-options
 */
declare function template<Values = unknown>(
  strTemplate: string | null | undefined,
  options: template.Options | null | undefined
): template.CompiledRenderer<template.Renderer<Values>>;

type TemplateCompiler = typeof template;

declare namespace template {
  /** The named compiler export, identical to the default export. */
  const template: TemplateCompiler;

  /**
   * Literal delimiters shared by compilation and placeholder inspection.
   */
  interface DelimiterOptions {
    /**
     * Nonempty literal opening delimiter. Defaults to `"${"`; explicit `undefined` uses the default.
     */
    startTag?: string | undefined;
    /**
     * Nonempty literal closing delimiter. Defaults to `"}"`; explicit `undefined` uses the default.
     */
    endTag?: string | undefined;
  }
  /** Selects string or raw-fragment output. */
  type OutputMode = 'string' | 'fragments';
  /**
   * Called synchronously without a receiver for each missing optional occurrence, in template order.
   * Receives the trimmed name and the original placeholder, including its delimiters and spacing.
   * The result is used as the replacement. Thrown values propagate unchanged.
   */
  type MissingResolver = CallableMissingResolver;
  /**
   * Compilation options, read once when creating a renderer. Changes afterward do not affect that renderer.
   */
  interface Options extends DelimiterOptions {
    /** @deprecated Remove the retired flag and use `outputMode` instead. */
    returnAsFragments?: never;
    /**
     * Defaults to `"string"`. The `"fragments"` mode returns a fresh array of literal strings and raw values.
     * Explicit `undefined` uses the default.
     */
    outputMode?: OutputMode | undefined;
    /**
     * Use `"all"` or exact compiled names to require supplied own enumerable properties.
     * The list is snapshotted at compilation. Unknown names throw `TypeError`.
     * Omission, explicit `undefined` and an empty list require nothing.
     */
    requiredNames?: 'all' | readonly string[] | undefined;
    /**
     * A literal replacement string or a function for absent optional names.
     * Omission or explicit `undefined` produces empty text or a `null` fragment.
     * Supplied `null` and `undefined` properties count as present.
     */
    resolveMissing?: string | MissingResolver | undefined;
  }
  /**
   * Compilation options selecting string output.
   */
  interface StringOptions extends Options {
    /**
     * Selects string output. Omission and `undefined` also use string mode.
     */
    outputMode?: 'string' | undefined;
  }
  /**
   * Compilation options selecting raw-fragment output.
   */
  interface FragmentOptions extends Options {
    /**
     * Selects a fresh raw-fragment array for every render, preserving supplied value identities.
     */
    outputMode: 'fragments';
  }

  /**
   * Structured error raised when a required placeholder is absent.
   */
  interface MissingValueError extends Error {
    /**
     * The error name, always `"MissingValueError"`.
     */
    name: 'MissingValueError';
    /**
     * Stable error code `"ERR_TEMPLATE_MISSING_VALUE"`. Use it instead of parsing the message.
     */
    code: 'ERR_TEMPLATE_MISSING_VALUE';
    /**
     * The absent required placeholder name.
     */
    placeholderName: string;
  }

  /**
   * Renderer arguments. Omission is allowed when `Values` includes `undefined`, including the default `unknown`.
   */
  type ValueArguments<Values> = undefined extends Values ? [values?: Values] : [values: Values];
  // A single unary signature preserves contextual typing and callable renderer unions.
  /**
   * Renders the compiled template using supplied values.
   * Reads each distinct own enumerable name once per call. Referenced getters and proxy traps can run.
   * Nullish inputs, primitives and functions used as the collection count as absent. Output is not HTML-escaped.
   * @param values The values collection; omission is allowed when `Values` includes `undefined`.
   * @throws `MissingValueError` for the first absent required name. Resolver, getter, proxy-trap and conversion errors propagate unchanged.
   * @returns The rendered string. Supplied `null` and `undefined` contribute empty text. Repeated objects may be converted at each output position; symbols throw `TypeError`.
   * @see https://github.com/fishgoldworks/go-template-fn/blob/master/docs/API.md#renderervalues
   */
  type StringRenderer<Values = unknown> = undefined extends Values
    ? (values?: Values) => string
    : (values: Values) => string;
  /**
   * Renders the compiled template using supplied values.
   * Reads each distinct own enumerable name once per call. Referenced getters and proxy traps can run.
   * Nullish inputs, primitives and functions used as the collection count as absent. Output is not HTML-escaped.
   * @param values The values collection; omission is allowed when `Values` includes `undefined`.
   * @throws `MissingValueError` for the first absent required name. Resolver, getter and proxy-trap errors propagate unchanged.
   * @returns A fresh array of literal strings and raw values. Supplied values and resolver results retain their identities.
   * @see https://github.com/fishgoldworks/go-template-fn/blob/master/docs/API.md#renderervalues
   */
  type FragmentRenderer<Values = unknown> = undefined extends Values
    ? (values?: Values) => unknown[]
    : (values: Values) => unknown[];
  /**
   * Renders the compiled template using supplied values.
   * Reads each distinct own enumerable name once per call. Referenced getters and proxy traps can run.
   * Nullish inputs, primitives and functions used as the collection count as absent. Output is not HTML-escaped.
   * @param values The values collection; omission is allowed when `Values` includes `undefined`.
   * @throws `MissingValueError` for the first absent required name. Resolver, getter, proxy-trap and conversion errors propagate unchanged.
   * @returns The rendered string by default or a fresh raw-fragment array when compiled with `outputMode: "fragments"`. Symbols throw in string mode and remain unchanged in fragment mode.
   * @see https://github.com/fishgoldworks/go-template-fn/blob/master/docs/API.md#renderervalues
   */
  type Renderer<Values = unknown> = undefined extends Values
    ? (values?: Values) => string | unknown[]
    : (values: Values) => string | unknown[];

  /**
   * Callable renderer with inspection of the names captured during compilation.
   * @see https://github.com/fishgoldworks/go-template-fn/blob/master/docs/API.md#returned-renderer
   */
  type CompiledRenderer<Render extends (...args: never[]) => unknown = Renderer> = Render & {
    /** Unique, trimmed names in first-occurrence order. Each read returns a snapshot. */
    readonly placeholderNames: readonly string[];
    /**
     * Returns a fresh array of names absent from the supplied own enumerable properties.
     * Accepts incomplete objects without reading property values. Proxy descriptor traps can run.
     * @param values A non-null object to inspect, including arrays.
     * @throws `TypeError` for a missing argument or a value that is null, a primitive or a function.
     */
    readonly findMissingNames: <Sample extends object>(values: Sample & NonFunctionSample<Sample>) => string[];
  };

  /**
   * One-shot string-rendering arguments. The values argument is required unless `Values` includes `undefined`.
   * Function parameter tuples preserve optional defaults in generic wrappers with `exactOptionalPropertyTypes`.
   */
  type OneShotArguments<Values> = undefined extends Values
    ? Parameters<(values?: Values, options?: StringOptions | null) => string>
    : Parameters<(values: Values, options?: StringOptions | null) => string>;

  const render: {
    /**
     * Renders a template once using supplied values.
     * Performs compilation and rendering on every call; there is no implicit cache. Output is not HTML-escaped.
     * @param strTemplate Template text. Nullish text produces empty output; other non-string inputs are rejected.
     * @param values Own enumerable values. Referenced getters can run; nullish inputs, primitives and functions used as the collection count as absent.
     * @param options Compilation options, including delimiters, `outputMode`, `requiredNames` and `resolveMissing`.
     * @returns A fresh raw-fragment array. Values retain their original identities.
     * @throws `TypeError` for invalid compilation inputs and `MissingValueError` for the first absent required name. Resolver, getter and proxy-trap errors propagate unchanged.
     * @see https://github.com/fishgoldworks/go-template-fn/blob/master/docs/API.md#templaterendertext-values-options
     */
    <Values = unknown>(strTemplate: string | null | undefined, values: Values, options: FragmentOptions): unknown[];
    /**
     * Renders a template once using supplied values.
     * Performs compilation and rendering on every call; there is no implicit cache. Output is not HTML-escaped.
     * @param strTemplate Template text. Nullish text produces empty output; other non-string inputs are rejected.
     * @param args The values collection followed by optional compilation options. Omission of values is allowed when `Values` includes `undefined`.
     * @returns The rendered string. Supplied `null` and `undefined` contribute empty text.
     * @throws `TypeError` for invalid compilation inputs or a symbol converted to string output. Throws `MissingValueError` for the first absent required name. Resolver, getter, proxy-trap and conversion errors propagate unchanged.
     * @see https://github.com/fishgoldworks/go-template-fn/blob/master/docs/API.md#templaterendertext-values-options
     */
    <Values = unknown>(strTemplate?: string | null, ...args: OneShotArguments<Values>): string;
    /**
     * Renders a template once using supplied values.
     * Performs compilation and rendering on every call; there is no implicit cache. Output is not HTML-escaped.
     * @param strTemplate Template text. Nullish text produces empty output; other non-string inputs are rejected.
     * @param values Own enumerable values. Referenced getters can run; nullish inputs, primitives and functions used as the collection count as absent.
     * @param options Compilation options, including delimiters, `outputMode`, `requiredNames` and `resolveMissing`.
     * @returns The rendered string by default or a fresh raw-fragment array when `outputMode` is `"fragments"`.
     * @throws `TypeError` for invalid compilation inputs or a symbol converted to string output. Throws `MissingValueError` for the first absent required name. Resolver, getter, proxy-trap and conversion errors propagate unchanged.
     * @see https://github.com/fishgoldworks/go-template-fn/blob/master/docs/API.md#templaterendertext-values-options
     */
    <Values = unknown>(
      strTemplate: string | null | undefined,
      values: Values,
      options: Options | null | undefined
    ): string | unknown[];
  };
}

type CallableOrConstructable =
  // eslint-disable-next-line @typescript-eslint/no-unsafe-function-type -- Include the standard Function interface without a call signature.
  Function | ((...args: never[]) => unknown) | (abstract new (...args: never[]) => unknown);

// Leave any to the runtime check and reject unions with a known function or constructor type.
type NonFunctionSample<Sample extends object> = unknown extends Sample
  ? unknown
  : Extract<Sample, CallableOrConstructable> extends never
    ? unknown
    : never;

// The method allows a bare call and accepts a provider with this: undefined.
// Keep its receiver distinct from plain void, which skips property-call checks.
type ReceiverlessResolverCall = {
  resolve(this: void | (void & { readonly receiverCannotExist: never }), name: string, placeholder: string): unknown;
}['resolve'];

// The function signature checks arguments contravariantly in strict mode.
type ExplicitResolverCall = (this: undefined, name: string, placeholder: string) => unknown;

// Built-in call, apply and bind infer the receiver from the final signature.
// With bivariant checking, the method must be last to exclude object receivers.
type BivariantFunctionParameters = ((name: 'unit') => void) extends (name: string) => void ? true : false;
type CallableMissingResolver = BivariantFunctionParameters extends true
  ? ExplicitResolverCall & ReceiverlessResolverCall
  : ReceiverlessResolverCall & ExplicitResolverCall;

export = template;
export as namespace goTemplateFn;
