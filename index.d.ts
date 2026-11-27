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
 * @returns A reusable renderer that returns a string by default or a fresh raw-fragment array when `returnAsFragments` is `true`.
 * @see https://github.com/fishgoldworks/go-template-fn/blob/master/docs/API.md#templatetext-options
 */
declare function template<Values = unknown>(
  strTemplate: string | null | undefined,
  options: template.Options | null | undefined
): template.CompiledRenderer<template.Renderer<Values>>;

declare namespace template {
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
  /**
   * Policy for absent own enumerable properties: `"empty"`, `"preserve"` or `"throw"`.
   */
  type MissingPolicy = 'empty' | 'preserve' | 'throw';
  /**
   * Compilation options, read once when creating a renderer. Changes afterward do not affect that renderer.
   */
  interface Options extends DelimiterOptions {
    /**
     * Whether rendering returns a fresh array of literal strings and raw values. Defaults to `false`; explicit `undefined` uses the default.
     */
    returnAsFragments?: boolean | undefined;
    /**
     * Policy for absent own enumerable properties. Defaults to `"empty"`; explicit `undefined` uses the default.
     * Supplied `null` and `undefined` properties are present. This does not validate the contents of supplied values.
     */
    missing?: MissingPolicy | undefined;
  }
  /**
   * Compilation options selecting string output.
   */
  interface StringOptions extends Options {
    /**
     * Selects string output. Omission, `false` and `undefined` all use string mode.
     */
    returnAsFragments?: false | undefined;
  }
  /**
   * Compilation options selecting raw-fragment output.
   */
  interface FragmentOptions extends Options {
    /**
     * Selects a fresh raw-fragment array for every render, preserving supplied value identities.
     */
    returnAsFragments: true;
  }

  /**
   * Structured error raised for the first absent name under `missing: "throw"`. This interface is not an exported constructor.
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
     * The first absent placeholder name in template order.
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
   * @throws A `MissingValueError` for the first absent name under `missing: "throw"`. Getter, proxy-trap and conversion errors propagate unchanged.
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
   * @throws A `MissingValueError` for the first absent name under `missing: "throw"`. Getter and proxy-trap errors propagate unchanged.
   * @returns A fresh array of literal strings and raw values. Supplied values are not converted or copied; object identities are preserved.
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
   * @throws A `MissingValueError` for the first absent name under `missing: "throw"`. Getter, proxy-trap and conversion errors propagate unchanged.
   * @returns The rendered string by default or a fresh raw-fragment array when compiled with `returnAsFragments: true`. Symbols throw in string mode and remain unchanged in fragment mode.
   * @see https://github.com/fishgoldworks/go-template-fn/blob/master/docs/API.md#renderervalues
   */
  type Renderer<Values = unknown> = undefined extends Values
    ? (values?: Values) => string | unknown[]
    : (values: Values) => string | unknown[];

  /**
   * Callable renderer with inspection of the names captured during compilation.
   * @see https://github.com/fishgoldworks/go-template-fn/blob/master/docs/API.md#returned-renderer
   */
  type CompiledRenderer<Render = Renderer> = Render & {
    /** Unique, trimmed names in first-occurrence order. Each read returns a snapshot. */
    readonly placeholderNames: readonly string[];
    /**
     * Returns a fresh array of names absent from the supplied own enumerable properties.
     * Accepts incomplete samples. It does not read property values, but proxy descriptor traps can run.
     */
    readonly missingNames: (values?: unknown) => string[];
  };

  /**
   * One-shot string-rendering arguments. The values argument is required unless `Values` includes `undefined`.
   * Function parameter tuples preserve optional defaults in generic wrappers with `exactOptionalPropertyTypes`.
   */
  type OneShotArguments<Values> = undefined extends Values
    ? Parameters<(values?: Values, options?: StringOptions | null) => string>
    : Parameters<(values: Values, options?: StringOptions | null) => string>;

  /**
   * Renders a template once using supplied values.
   * Performs compilation and rendering on every call; there is no implicit cache. Output is not HTML-escaped.
   * @param strTemplate Template text. Nullish text produces empty output; other non-string inputs are rejected.
   * @param values Own enumerable values. Referenced getters can run; nullish inputs, primitives and functions used as the collection count as absent.
   * @param options Compilation options, including delimiters, `missing` and `returnAsFragments`.
   * @returns A fresh raw-fragment array. Values retain their original identities.
   * @throws `TypeError` for invalid compilation inputs. A `MissingValueError` is raised for the first absent name under `missing: "throw"`. Getter, proxy-trap and conversion errors propagate unchanged.
   * @see https://github.com/fishgoldworks/go-template-fn/blob/master/docs/API.md#templaterendertext-values-options
   */
  function render<Values = unknown>(
    strTemplate: string | null | undefined,
    values: Values,
    options: FragmentOptions
  ): unknown[];
  /**
   * Renders a template once using supplied values.
   * Performs compilation and rendering on every call; there is no implicit cache. Output is not HTML-escaped.
   * @param strTemplate Template text. Nullish text produces empty output; other non-string inputs are rejected.
   * @param args The values collection followed by optional compilation options. Omission of values is allowed when `Values` includes `undefined`.
   * @returns The rendered string. Supplied `null` and `undefined` contribute empty text.
   * @throws `TypeError` for invalid compilation inputs or a symbol converted to string output. A `MissingValueError` is raised for the first absent name under `missing: "throw"`. Getter, proxy-trap and conversion errors propagate unchanged.
   * @see https://github.com/fishgoldworks/go-template-fn/blob/master/docs/API.md#templaterendertext-values-options
   */
  function render<Values = unknown>(strTemplate?: string | null, ...args: OneShotArguments<Values>): string;
  /**
   * Renders a template once using supplied values.
   * Performs compilation and rendering on every call; there is no implicit cache. Output is not HTML-escaped.
   * @param strTemplate Template text. Nullish text produces empty output; other non-string inputs are rejected.
   * @param values Own enumerable values. Referenced getters can run; nullish inputs, primitives and functions used as the collection count as absent.
   * @param options Compilation options, including delimiters, `missing` and `returnAsFragments`.
   * @returns The rendered string by default or a fresh raw-fragment array when `returnAsFragments` is `true`.
   * @throws `TypeError` for invalid compilation inputs or a symbol converted to string output. A `MissingValueError` is raised for the first absent name under `missing: "throw"`. Getter, proxy-trap and conversion errors propagate unchanged.
   * @see https://github.com/fishgoldworks/go-template-fn/blob/master/docs/API.md#templaterendertext-values-options
   */
  function render<Values = unknown>(
    strTemplate: string | null | undefined,
    values: Values,
    options: Options | null | undefined
  ): string | unknown[];
}

export = template;
export as namespace template;
