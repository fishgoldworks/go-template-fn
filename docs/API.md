# Go Template API

[← Back to README](../README.md)

Full API documentation for [go-template-fn 2.0.0](../CHANGELOG.md).

[Runtime support](../README.md#runtime-support)

## Contents

- [API summary](#api-summary)
- [Optional native capabilities](#optional-native-capabilities)
- [Compiler and helpers](#compiler-and-helpers)
- [Returned renderer](#returned-renderer)
- [Behaviour](#behaviour)
  - [Missing-value policies](#missing-value-policies)
  - [Renderer behaviour](#renderer-behaviour)
- [TypeScript](#typescript)
  - [Optional typed values](#optional-typed-values)

## API summary

<!-- prettier-ignore-start -->

The reference covers 5 public contracts. A `?` marks an optional parameter. Renderer input types can be supplied explicitly; see [TypeScript](#typescript).

### Package exports

| API | Description | Returns |
| --- | --- | --- |
| [`template(text?, options?)`](#templatetext-options) | **Default export.** Compiles a template into a reusable renderer. `template` is the local name used here for the imported function. | **`Function`** — `(values?) => string \| unknown[]`<br><br>A reusable [`renderer`](#renderervalues). When called, it returns a string by default or a fresh raw-fragment array when compiled with [`returnAsFragments`](#compiler-parameters) set to `true`. |
| [`render(text?, values?, options?)`](#templaterendertext-values-options) | **Named export.** Renders a template once. The package also makes it available as the `.render` property of the default export, for example `template.render(...)`. | **`string \| unknown[]`**<br><br>The rendered string, or a fresh raw-fragment array when compiled with [`returnAsFragments`](#compiler-parameters) set to `true`. |

### Compiled renderer

| API | Description | Returns |
| --- | --- | --- |
| [`renderer(values?)`](#renderervalues) | Calls a function returned by the compiler. `renderer` stands for a variable you assign that function to, such as `greet`. | **`string \| unknown[]`**<br><br>The rendered string, or a fresh raw-fragment array when compiled with `returnAsFragments: true`. |
| [`renderer.placeholderNames`](#rendererplaceholdernames) | Lists the unique placeholder names in the compiled template. | **`readonly string[]`**<br><br>A snapshot in first-occurrence order. |
| [`renderer.missingNames(values?)`](#renderermissingnamesvalues) | Lists the compiled placeholder names absent from the supplied values. | **`string[]`**<br><br>A fresh array of missing names in first-occurrence order. |

<!-- prettier-ignore-end -->

## Optional native capabilities

Loading and calling the compiler, renderer and inspection methods does not require the globals
`Symbol`, `BigInt`, `Proxy`, `Reflect`, `Map`, `Set`, `WeakMap`, `WeakSet`, `Promise` or `Intl`.
The library never reads those constructors or their members, including `Symbol.toPrimitive`
and `BigInt.asIntN`. It also does not use `Array.from`, `Object.assign` or `Object.hasOwn`.
Required ES5 built-ins remain part of the [runtime baseline](../README.md#runtime-support).

String rendering uses the host's ordinary string conversion: bigints become text, symbols
throw `TypeError`, and object conversion hooks receive the string hint at each occurrence.
Removing a constructor global does not change native values or hooks already supplied by a caller.
Proxy traps and getter or conversion exceptions propagate unchanged. Inspection never converts
supplied values or invokes ordinary value getters. Raw-fragment mode skips string conversion
and preserves each supplied value, including objects, functions, symbols, bigints and proxies.

There are no native-type construction or conditional-conversion APIs here. Creating a symbol,
bigint or proxy in application code requires the corresponding host capability; the library
neither creates substitutes nor installs global polyfills. Simulated missing APIs do not prove
that an older engine can parse the code or load a particular module format.

## Compiler and helpers

### `template(text?, options?)`

Creates a reusable renderer that replaces literal placeholders with supplied values.
Compile once, then call the returned function with different values. Placeholder names
are literal property names; the compiler does not evaluate expressions or escape HTML.

The package default export is the compiler. These examples call it `template`; you can choose
any local name for the default import or for the value returned by `require("go-template-fn")`.
In the browser, the UMD bundle exposes the compiler as the global `template`.

#### Compiler parameters

<!-- prettier-ignore -->
| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `text?` | `string`, `null`, or `undefined` | `undefined` | Nullish text produces empty output; other non-string values throw `TypeError` without conversion. |
| `options?` | Non-array object, `null`, or `undefined` | `undefined` | Recognised properties are read once. Unknown properties are ignored; inherited recognised options are supported. |
| `options.startTag?` | Nonempty string | `"${"` | Literal opening delimiter. |
| `options.endTag?` | Nonempty string | `"}"` | Literal closing delimiter. |
| `options.returnAsFragments?` | `boolean` | `false` | Return a fresh array of raw fragments instead of a string. |
| `options.missing?` | `"empty"`, `"preserve"`, or `"throw"` | `"empty"` | Policy for absent own enumerable properties; supplied nullish property values are present. |

**Returns:** `Function` — `(values?) => string | unknown[]`. A reusable [`renderer`](#renderervalues).
Call it repeatedly with new values. The result is a string by default or a fresh raw-fragment array when
compiled with [`returnAsFragments`](#compiler-parameters) set to `true`. Compilation captures the names for [inspection](#rendererplaceholdernames).

**Errors:** `TypeError` for invalid text, options or recognised option values. Errors from
option getters and proxy traps propagate unchanged. Missing values, value getters and
string conversion are handled later, when the returned renderer is called.

**Examples**

<!-- prettier-ignore -->
```javascript
const greet = template("Hello ${name}");
greet({ name: "Guest" });      // => "Hello Guest"
```

**Repeated placeholders and numeric array keys**

<!-- prettier-ignore -->
```javascript
const repeat = template("${name} / ${name}");
repeat({ name: "Guest" });     // => "Guest / Guest"

const numbered = template("${0}: ${1}; again ${0}");
numbered(["apples", 3]);       // => "apples: 3; again apples"
```

**Custom delimiters**

<!-- prettier-ignore -->
```javascript
const greet = template("Hello, <%name%>!", {
  startTag: "<%",
  endTag: "%>"
});
greet({ name: "Guest" });      // => "Hello, Guest!"
```

Delimiters are literal strings, not regular expressions. They may be identical,
overlapping, multi-character, or Unicode strings, provided both are nonempty.

**Raw fragments**

<!-- prettier-ignore -->
```javascript
const formatPerson = template("Hello ${name}, age ${age}.", {
  returnAsFragments: true
});
const person = { name: "Guest", age: 42 };
formatPerson(person);            // => ["Hello ", "Guest", ", age ", 42, "."]

const value = { id: 7 };
const fragments = template("${item}/${item}", {
  returnAsFragments: true
})({ item: value });
fragments[0] === value;          // => true
fragments[0] === fragments[2];   // => true
```

**Missing values and empty markers**

<!-- prettier-ignore -->
```javascript
template("A${missing}B")({});          // => "AB"
const values = { zero: 0, flag: false };
template("${zero}/${flag}")(values);   // => "0/false"
template("a${}b")();                   // => "ab"

template("${missing}|${nil}|${undef}", {
  returnAsFragments: true
})({ nil: null, undef: undefined });   // => [null, "|", null, "|", undefined]
```

**Unfinished placeholders remain literal**

<!-- prettier-ignore -->
```javascript
const unfinished = template("Hello ${name}! ${unfinished");
unfinished({ name: "Guest" });   // => "Hello Guest! ${unfinished"
```

**Literal names, not paths or expressions**

<!-- prettier-ignore -->
```javascript
const literalName = template("${user.name}");
const literalValues = { "user.name": "Guest" };
const nestedValues = { user: { name: "Guest" } };
literalName(literalValues);    // => "Guest"
literalName(nestedValues);     // => ""
// No JavaScript is evaluated.
template("${1 + 1}")();        // => ""
```

**Generate Markdown text**

<!-- prettier-ignore -->
```javascript
const markdown = template("[${label}](${url})");
markdown({ label: "View order", url: "/orders/1042" });  // => "[View order](/orders/1042)"
```

The result is plain text; rendering it as Markdown is the caller's responsibility.

**Notes**

An explicit `undefined` option uses its default. Explicit `null` delimiters, fragment flags and missing policies are invalid; empty delimiters are invalid even for empty text. Changing options after compilation does not change an existing renderer. See [renderer behaviour](#renderer-behaviour) for the returned function’s `values` contract.

---

### `template.render(text?, values?, options?)`

Renders a template once using supplied values.
This performs `template(text, options)(values)`, including fragment output and missing
policies. It compiles on every call.

Import `render` by name from `go-template-fn`, or call `.render` on the default compiler
function. In `template.render(...)`, `template` is the local name for that compiler and
`render` is the property supplied by the package. The `go-template-fn/render` subpath
also exports the helper directly, including through CommonJS `require`. The named root
import and the subpath keep the original helper if you reassign the compiler's `.render` property.

**Parameters**

<!-- prettier-ignore -->
| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `text?` | `string`, `null`, or `undefined` | `undefined` | Nullish text produces empty output; other non-string values throw `TypeError` without conversion. |
| `values?` | `unknown` | `undefined` | Own enumerable string-named properties supply values. Nullish, primitive and function collections count as absent; referenced getters can run during rendering. |
| `options?` | Non-array object, `null`, or `undefined` | `undefined` | Recognised properties are read once. Unknown properties are ignored; inherited recognised options are supported. |
| `options.startTag?` | Nonempty string | `"${"` | Literal opening delimiter. |
| `options.endTag?` | Nonempty string | `"}"` | Literal closing delimiter. |
| `options.returnAsFragments?` | `boolean` | `false` | Return a fresh array of raw fragments instead of a string. |
| `options.missing?` | `"empty"`, `"preserve"`, or `"throw"` | `"empty"` | Policy for absent own enumerable properties; supplied nullish property values are present. |

**Returns:** `string | unknown[]` — the rendered string, or a fresh raw-fragment array
when [`returnAsFragments`](#compiler-parameters) is `true`. Fragment values retain their original identities.

**Errors:** Compilation and rendering errors propagate unchanged, including `TypeError`, [`MissingValueError`](#missing-value-error), getter errors and conversion errors.

**Examples**

<!-- prettier-ignore -->
```javascript
import { render } from "go-template-fn";

const greetingText = "Hello ${name}";
render(greetingText, { name: "Guest" });   // => "Hello Guest"

const copyFormat = "${listingTitle} | ${priceLabel} | ${listingUrl}";
const summary = render(copyFormat, {
  listingTitle: "Solid oak desk",
  priceLabel: "$180",
  listingUrl: "/listings/4821"
});                                        // => "Solid oak desk | $180 | /listings/4821"

render("Name: ${name}; age: ${age}", {
  name: "Guest", age: 42
}, { returnAsFragments: true });           // => ["Name: ", "Guest", "; age: ", 42]
```

**Notes**

This is a convenience for a one-off result, not an optimisation. There is **no implicit
cache**: when rendering the same format repeatedly, compile once using [`template`](#templatetext-options).

---

## Returned renderer

Here, `renderer` denotes the function you get from calling the compiler. The examples
assign it to local variables such as `greet`. The library supplies that function's
`placeholderNames` property and `missingNames()` method.

### `renderer(values?)`

Renders the compiled template using supplied values.
The options selected during compilation determine missing-value handling and whether
the output is a string or an array. Each distinct name is read once per call, in template
order; repeated object values may still be converted at each output position.

**Parameters**

<!-- prettier-ignore -->
| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `values?` | `unknown` | `undefined` | An object or array whose own enumerable string-named properties supply values. Nullish inputs, primitives and functions used as the collection count as absent. Referenced getters and proxy traps can run. |

**Returns:** `string | unknown[]` — the rendered string by default, or a fresh array
when compiled with `returnAsFragments: true`. String mode converts supplied values,
with `null` and `undefined` contributing empty text. Fragment mode preserves the
original values and object identities. Output is not HTML-escaped or sanitised.

**Errors:** [`MissingValueError`](#missing-value-error) for the first absent name under `missing: "throw"`.
Referenced getter, proxy-trap and conversion errors propagate unchanged. Symbol values
throw `TypeError` in string mode and remain unchanged in fragment mode.

**Examples**

<!-- prettier-ignore -->
```javascript
const greet = template("Hello ${name}!");
greet({ name: "Guest" });      // => "Hello Guest!"
greet({ name: "Reader" });     // => "Hello Reader!"
greet();                       // => "Hello !"

const preview = template("Hello ${ name }!", { missing: "preserve" });
preview();                     // => "Hello ${ name }!"
```

**Notes**

Changing the original options after compilation does not affect this renderer. A
constant template never inspects `values`. See [missing-value policies](#missing-value-policies)
and [renderer behaviour](#renderer-behaviour) for property access, conversion and empty-output rules.

### `renderer.placeholderNames`

Lists the unique placeholder names used by this compiled template, in first-occurrence order.
Names use the delimiter settings captured during compilation. Empty markers are omitted,
unfinished markers remain literal, and dotted names are literal keys.

**Value**

A read-only property typed as `readonly string[]`. Each read returns a fresh snapshot, so
changing a snapshot in JavaScript cannot affect the renderer or a later inspection.

**Example**

<!-- prettier-ignore -->
```javascript
const message = template('Hi [ name ], order [id] for [name]', { startTag: '[', endTag: ']' });
message.placeholderNames;            // => ["name", "id"]
template('Plain text').placeholderNames;  // => []
```

Use the names to check a template against the fields supported by an editor before saving it.

### `renderer.missingNames(values?)`

Lists every compiled placeholder name without an own enumerable property in `values`.
Use it to report all missing fields in a preview. Each inspection uses the renderer's
captured names and returns a fresh `string[]` in first-occurrence order.

Omit `values` to list all names. Nullish inputs, primitives and functions used as the
collection supply no fields. An own enumerable property containing `undefined`, `null`
or `""` counts as supplied.

**Example**

<!-- prettier-ignore -->
```javascript
const greet = template('Hi ${name}, order ${id}');
greet.missingNames({ name: 'Visitor' });           // => ["id"]
greet.missingNames({ name: undefined, id: 42 });   // => []
greet({ name: 'Visitor', id: 42 });                // => "Hi Visitor, order 42"
```

Inspection checks descriptors without invoking ordinary value getters or converting values.
Proxy descriptor errors propagate unchanged. A later render can observe changes to the
input or throw during lookup or conversion. Use the [`"throw"` policy](#missing-value-policies)
when rendering should stop at the first missing name.

## Behaviour

### Missing-value policies

<!-- prettier-ignore -->
| Policy | Absent property in string mode | Absent property in fragment mode |
| --- | --- | --- |
| `"empty"` (default) | Empty text | `null` slot, preserving previous behaviour |
| `"preserve"` | Original marker, including whitespace and custom delimiters | Original marker string |
| `"throw"` | [`MissingValueError`](#missing-value-error) | [`MissingValueError`](#missing-value-error) |

**Missing means absent, not falsy.** Only own enumerable properties are available;
inherited or non-enumerable names are missing. Supplied `undefined`, `null`, `""`, `0`,
and `false` are all present. `null`/`undefined` still become empty text in string mode,
and retain their original values in fragment mode. Functions/primitives supplied as
an entire values collection remain treated as absent.

#### Preview an incomplete template

<!-- prettier-ignore -->
```javascript
const preview = template(
  "Hi ${recipientName}, your offer for ${listingTitle} was accepted. View: ${listingUrl}",
  { missing: "preserve" }
);

const current = { recipientName: "Guest", listingTitle: "Garden tidy-up" };
preview(current);              // => "Hi Guest, your offer for Garden tidy-up was accepted. View: ${listingUrl}"

const originalMarkers = template("${ name } / ${name}", { missing: "preserve" });
originalMarkers({});           // => "${ name } / ${name}"
// Each occurrence retains its own original marker.
```

For every preview, render the **original template** with the current values. Recompiling
rendered output is not safe partial evaluation: supplied text may itself contain marker
syntax. There is no automatic recursive substitution.

#### Reject incomplete notification data

<!-- prettier-ignore -->
```javascript
const renderNotification = template(
  "Order ${orderId} is ready. View: ${orderUrl}",
  { missing: "throw" }
);

try {
  renderNotification({ orderId: "ORD-1042" });
} catch (error) {
  if (error.code !== "ERR_TEMPLATE_MISSING_VALUE") throw error;
  error.placeholderName;       // => "orderUrl"
  console.error(error.placeholderName);
}
```

Names are checked sequentially in template order. The first absent name throws; later
getters are not read and output conversion has not begun. An earlier getter or descriptor
error still propagates unchanged. A constant or unfinished-only template has no missing
names and does not throw merely because values are absent.

#### Missing-value error

The error is an `Error` instance with these stable fields:

```json
{
  "name": "MissingValueError",
  "code": "ERR_TEMPLATE_MISSING_VALUE",
  "placeholderName": "orderUrl"
}
```

Use `code` and `placeholderName`, not message parsing. Each failure creates a new error.
The package exposes [`template.MissingValueError`](#missing-value-error) only as a TypeScript interface. This policy does not validate nonempty names, valid URLs or other
application data requirements. It also does not reject unfinished markers or unused keys.

### Renderer behaviour

The returned function accepts `values`. Objects and arrays are supported, including
null-prototype objects, cross-realm objects, typed arrays, and instance fields.
Nullish inputs, primitives, and functions supplied as the values collection are treated
as absent. A function supplied as an individual property value is preserved or stringified,
not called.

Only **own enumerable string-named properties** are read. Inherited, non-enumerable,
and symbol-keyed properties are ignored. Special string keys such as `__proto__` and
`constructor` work as ordinary data keys. A missing key is not an error under the default
policy; `missing: "throw"` makes it an error.

Names are case-sensitive and trimmed using JavaScript's `trim()` rules. The first
closing delimiter ends a placeholder; nested placeholder syntax is not interpreted.
There is no escape syntax, recursive interpolation, dotted-path traversal, expression
evaluation, automatic HTML escaping, or global template cache.

Each distinct name is resolved **once per render**, in order of first appearance in
the template. Repeated placeholders reuse that value. Only required names are visited;
unrelated keys are not enumerated and unrelated getters are not read. Ownership and
enumerability are checked when each name is first resolved, so an earlier getter may
affect a later name. Referenced proxy traps and getters can run and their errors propagate.
Constant templates do not inspect the values collection at all.

In string mode, supplied values use JavaScript array-join conversion: `null` and
`undefined` contribute empty text, while `0` and `false` are retained. Missing properties
contribute empty text under the default policy; other policies preserve or throw.
Objects are converted with the string hint. A symbol cannot be joined into a string.
Reading a repeated object value once does **not** promise one conversion: that object's
conversion method can be called separately at each output position.

In fragment mode, values are not converted or deeply copied. Each call returns a new
array, including constant templates, but object, array, function, and symbol values
retain their original identities. Literal segments separated by empty markers are not
merged. For compatibility, empty-string text returns `[""]` in fragment mode; nullish
text and a template containing only empty placeholders return `[]`.

#### HTML safety

Output is **not HTML-escaped or sanitised**. Use `textContent` when displaying plain text.
Do not insert output containing untrusted values into `innerHTML` without appropriate
context-specific protection. Fragment mode does not provide automatic HTML safety either.

### Error behaviour

Compilation throws `TypeError` for non-string, non-nullish text; non-object/non-nullish
or array options; empty/non-string delimiters; non-boolean fragment flags; and unsupported
missing policies. Inspection uses the names captured during compilation.

Missing values are errors only with `missing: "throw"`; unfinished placeholders are
literal text under every policy. Errors thrown by option
getters, referenced value getters, proxy traps, or string conversion are propagated
unchanged. Symbol values work in fragment mode but throw during string output.

<!-- prettier-ignore -->
```javascript
template(42);                                    // => throws TypeError
template("${name}", { startTag: "" });           // => throws TypeError
template("${name}", { missing: "throw" })({});   // => throws MissingValueError
template("${name}")({ name: Symbol("name") });   // => throws TypeError
```

## TypeScript

Declarations are included. Literal fragment flags narrow the renderer's return type:

```typescript
import template = require('go-template-fn');

const text: string = template('${name}')({ name: 'Guest' });
const fragments: unknown[] = template('${name}', {
  returnAsFragments: true
})({ name: 'Guest' });

const options: template.Options = { returnAsFragments: Math.random() > 0.5 };
const result: string | unknown[] = template('${name}', options)({ name: 'Guest' });
```

CommonJS imports, default and named ES module imports, helper subpaths and the
browser-global [`template`](#templatetext-options) declaration are checked by the type fixtures. TypeScript 4.3.5
is the minimum consumer compiler. Modern Node16/NodeNext and Bundler resolution use the
package export map. Native ES module imports use an ESM declaration and work without
synthetic defaults in Bundler mode. Older compilers use legacy Node resolution, with `esModuleInterop`
for default imports. An additional configuration checks explicit default-valued
`undefined` options with `exactOptionalPropertyTypes`. See the
[compiler matrix](https://github.com/fishgoldworks/go-template-fn/blob/master/CONTRIBUTING.md#typescript-compatibility)
for the tested versions and compiler commands.

### Optional typed values

Provide a type argument to check the shape of a renderer's inputs:

```typescript
interface OfferAcceptedValues {
  recipientName: string;
  listingTitle: string;
  listingUrl: string;
}

const renderAccepted = template<OfferAcceptedValues>(
  'Hi ${recipientName}, your offer for ${listingTitle} was accepted. View: ${listingUrl}',
  { missing: 'throw' }
);

renderAccepted({
  recipientName: 'Guest',
  listingTitle: 'Garden tidy-up',
  listingUrl: '/listings/4821'
});
// Omitting listingUrl, passing the wrong field type, or calling renderAccepted()
// without a values argument is a TypeScript error.

const preview = template<Partial<OfferAcceptedValues>>('Hi ${recipientName}: ${listingTitle}', { missing: 'preserve' });
preview({ recipientName: 'Guest' });
```

Types without `undefined` require a values argument. Calls without a type argument remain
permissive, including `template(text)()` and primitive input values. Types that explicitly
include `undefined` allow omission. Arrays, readonly tuples and interfaces are supported.

#### Renderer types

[`StringRenderer<Values>`](#renderer-types) returns strings, [`FragmentRenderer<Values>`](#renderer-types) returns raw-fragment arrays, and [`Renderer<Values>`](#renderer-types) supports either output. Their default type parameter preserves the original untyped signatures. Compilation returns a `CompiledRenderer` with read-only inspection metadata. Use the plain callable types when writing wrappers that return a new function.

Compiled renderers can be passed directly to array methods, including in generic
batch helpers. Array methods supply additional callback arguments; the renderer uses
only the values argument.

```typescript
function renderMessages<Values>(text: string, values: readonly Values[]): string[] {
  const renderMessage = template<Values>(text);
  return values.map(renderMessage);
}

const messages = renderMessages('Hello ${name}!', [{ name: 'Reader' }, { name: 'Guest' }]);
// ["Hello Reader!", "Hello Guest!"]
```

The same callback pattern supports fragment and dynamic-output renderers. It does
not weaken input validation in TypeScript: omitting a required values argument or
passing a payload of the wrong type still produces a type error. Unions of renderers
with different input types accept values that satisfy every possible branch.

`Parameters` and `ReturnType` describe concrete renderer inputs and outputs, including
argument tuples forwarded with a spread. Renderers have a single conditional unary
signature so explicit unions and custom implementations retain their input types.

#### Forward generic renderer arguments

When `Values` is still generic, TypeScript 5.8.3 cannot fully resolve that conditional
signature. A wrapper can call `renderer(value)` directly. For tuple forwarding, use
[`ValueArguments<Values>`](#forward-generic-renderer-arguments) and explicitly describe the matching callable signature:

```typescript
function forward<Values>(
  renderer: template.StringRenderer<Values>,
  ...values: template.ValueArguments<Values>
): string {
  const call = renderer as (...args: template.ValueArguments<Values>) => string;
  return call(...values);
}

const greeting = forward(template<{ name: string }>('Hello ${name}!'), { name: 'Reader' });
```

Generic helpers that construct argument tuples should return [`ValueArguments<Values>`](#forward-generic-renderer-arguments)
instead of `Parameters<typeof renderer>`. Declare their output as `string`, `unknown[]`
or `string | unknown[]`, according to the renderer mode, instead of an unresolved
`ReturnType`. Generic decorators and wrappers returning a bound renderer also need an
explicit renderer-type assertion:

```typescript
function decorate<Values>(renderer: template.StringRenderer<Values>): template.StringRenderer<Values> {
  const call = renderer as (...args: template.ValueArguments<Values>) => string;
  return ((...args: template.ValueArguments<Values>) => call(...args)) as template.StringRenderer<Values>;
}

const decorated = decorate(template<{ name: string }>('Hello ${name}!'));
const decoratedGreeting = decorated({ name: 'Reader' });
```

When a generic wrapper must preserve an optional input type, supply that type argument
explicitly, for example `decorate<Row | undefined>(renderer)`. Inference may otherwise
choose `Row` and require a values argument on the returned renderer.

These assertions describe the same values and output contract; they must not be used to
claim a different input or output type. [`ValueArguments`](#forward-generic-renderer-arguments) preserves the required-versus-optional
values rule. Apply the same pattern to [`FragmentRenderer<Values>`](#renderer-types) with `unknown[]`, or
[`Renderer<Values>`](#renderer-types) with `string | unknown[]`.

For a renderer whose input is the still-generic `Values | undefined`, pass `undefined`
explicitly when no collection is supplied. Calling it with no arguments requires the
matching callable assertion above. Concrete optional renderers allow omission directly.
These are declaration limitations; rendering behaviour is unchanged.

#### Forward one-shot render arguments

[`template.render`](#templaterendertext-values-options) supports the same optional generic input type:

```typescript
const result: string = template.render<{ name: string }>('Hello ${name}', { name: 'Guest' }, { missing: 'throw' });
const pieces: unknown[] = template.render<{ count: number }>(
  'Count: ${count}',
  { count: 3 },
  { returnAsFragments: true }
);
```

String-mode one-shot wrappers can forward optional options directly, including with
`exactOptionalPropertyTypes`. [`OneShotArguments<Values>`](#forward-one-shot-render-arguments) also accepts explicit `undefined`
for the options element in concrete tuples and generic tuple builders; omission of values
still depends on the input type.

```typescript
function renderOnce<Values>(text: string, values: Values, options?: template.StringOptions): string {
  return template.render<Values>(text, values, options);
}
```

These declarations **do not parse template strings or validate incoming JSON at runtime**.
They check the supplied input shape, not that a database template references the same keys.
Use [`renderer.placeholderNames`](#rendererplaceholdernames) to check for supported names and validate application data
separately. [`MissingPolicy`](#missing-value-policies) describes the missing-value policies. [`DelimiterOptions`](#compiler-parameters) describes the delimiters, and [`Options`](#compiler-parameters) includes the output and missing-value settings. [`MissingValueError`](#missing-value-error) describes structured errors.
