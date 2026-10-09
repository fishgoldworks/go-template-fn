# Go Template API reference

Version [2.0.0](../CHANGELOG.md). Return to the [README](../README.md) for installation, runtime requirements and usage.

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

The reference covers 5 callable contracts: the compiler, its three helpers and the returned renderer. Each named helper import is the same function object as its attached helper. A `?` marks an optional parameter. Renderer input types can be supplied explicitly; see [TypeScript](#typescript).

**Compiler and helpers**

| API | Description | Returns |
| --- | --- | --- |
| [`template(text?, options?)`](#templatetext-options) | Creates a reusable renderer that replaces literal placeholders with supplied values. | **`Function`** — `(values?) => string \| unknown[]`<br><br>A reusable renderer. When called, it returns a string by default or a fresh raw-fragment array when `returnAsFragments` is `true`. |
| [`template.render(text?, values?, options?)`](#templaterendertext-values-options) | Renders a template once using supplied values. | **`string \| unknown[]`**<br><br>The rendered string, or a fresh raw-fragment array when `returnAsFragments` is `true`. |
| [`template.getPlaceholderNames(text?, options?)`](#templategetplaceholdernamestext-options) | Returns the unique placeholder names used by a template. | **`string[]`**<br><br>A fresh array of unique, trimmed placeholder names in first-occurrence order. |
| [`template.getMissingPlaceholderNames(text?, values?, options?)`](#templategetmissingplaceholdernamestext-values-options) | Returns the placeholder names missing from the supplied values. | **`string[]`**<br><br>A fresh array of unique placeholder names absent from the supplied own enumerable properties, in first-occurrence order. |

**Named helper aliases**

| API | Description | Returns |
| --- | --- | --- |
| [`render(text?, values?, options?)`](#templaterendertext-values-options) | Renders a template once using supplied values. Alias of `template.render`. | **`string \| unknown[]`**<br><br>The rendered string, or a fresh raw-fragment array when `returnAsFragments` is `true`. |
| [`getPlaceholderNames(text?, options?)`](#templategetplaceholdernamestext-options) | Returns the unique placeholder names used by a template. Alias of `template.getPlaceholderNames`. | **`string[]`**<br><br>A fresh array of unique, trimmed placeholder names in first-occurrence order. |
| [`getMissingPlaceholderNames(text?, values?, options?)`](#templategetmissingplaceholdernamestext-values-options) | Returns the placeholder names missing from the supplied values. Alias of `template.getMissingPlaceholderNames`. | **`string[]`**<br><br>A fresh array of unique placeholder names absent from the supplied own enumerable properties, in first-occurrence order. |

**Returned renderer**

| API | Description | Returns |
| --- | --- | --- |
| [`renderer(values?)`](#renderervalues) | Renders the compiled template using supplied values. | **`string \| unknown[]`**<br><br>The rendered string, or a fresh raw-fragment array when compiled with `returnAsFragments: true`. |

<!-- prettier-ignore-end -->

## Optional native capabilities

Loading and calling the compiler, renderer and three helpers does not require the globals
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

The default export is this compiler. `render`, `getPlaceholderNames` and
`getMissingPlaceholderNames` are attached helpers and named exports. They can be
destructured without binding `this`.

**Parameters**

<!-- prettier-ignore -->
| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `text?` | `string`, `null`, or `undefined` | `undefined` | Nullish text produces empty output; other non-string values throw `TypeError` without conversion. |
| `options?` | Non-array object, `null`, or `undefined` | `undefined` | Recognised properties are read once. Unknown properties are ignored; inherited recognised options are supported. |
| `options.startTag?` | Nonempty string | `"${"` | Literal opening delimiter. |
| `options.endTag?` | Nonempty string | `"}"` | Literal closing delimiter. |
| `options.returnAsFragments?` | `boolean` | `false` | Return a fresh array of raw fragments instead of a string. |
| `options.missing?` | `"empty"`, `"preserve"`, or `"throw"` | `"empty"` | Policy for absent own enumerable properties; supplied nullish property values are present. |

**Returns:** `Function` — `(values?) => string | unknown[]`. A reusable [renderer](#renderervalues).
Calling it returns a string by default or a fresh raw-fragment array when
`returnAsFragments` is `true`. Compilation does not read any values.

**Errors:** `TypeError` for invalid text, options or recognised option values. Errors from
option getters and proxy traps propagate unchanged. Missing values, value getters and
string conversion are handled later, when the returned renderer is called.

**Examples**

<!-- prettier-ignore -->
```javascript
const render = template("Hello ${name}");
render({ name: "Michael" });           // => "Hello Michael"
```

**Repeated placeholders and numeric array keys**

<!-- prettier-ignore -->
```javascript
const repeat = template("${name} / ${name}");
repeat({ name: "Michael" });           // => "Michael / Michael"

const numbered = template("${0}: ${1}; again ${0}");
numbered(["apples", 3]);               // => "apples: 3; again apples"
```

**Custom delimiters**

<!-- prettier-ignore -->
```javascript
const greet = template("Hello, <%name%>!", {
  startTag: "<%",
  endTag: "%>"
});
greet({ name: "Michael" });            // => "Hello, Michael!"
```

Delimiters are literal strings, not regular expressions. They may be identical,
overlapping, multi-character, or Unicode strings, provided both are nonempty.

**Raw fragments**

<!-- prettier-ignore -->
```javascript
const render = template("Hello ${name}, age ${age}.", {
  returnAsFragments: true
});
const person = { name: "Michael", age: 42 };
render(person);                        // => ["Hello ", "Michael", ", age ", 42, "."]

const value = { id: 7 };
const fragments = template("${item}/${item}", {
  returnAsFragments: true
})({ item: value });
fragments[0] === value;                // => true
fragments[0] === fragments[2];         // => true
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
unfinished({ name: "Michael" });       // => "Hello Michael! ${unfinished"
```

**Literal names, not paths or expressions**

<!-- prettier-ignore -->
```javascript
const literalName = template("${user.name}");
const literalValues = { "user.name": "Michael" };
const nestedValues = { user: { name: "Michael" } };
literalName(literalValues);            // => "Michael"
literalName(nestedValues);             // => ""
// No JavaScript is evaluated.
template("${1 + 1}")();                // => ""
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
policies. It compiles on every call. The named import `render` is the same function.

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
when `returnAsFragments` is `true`. Fragment values retain their original identities.

**Errors:** Compilation and rendering errors propagate unchanged, including `TypeError`, `MissingValueError`, getter errors and conversion errors.

**Examples**

<!-- prettier-ignore -->
```javascript
const greeting = "Hello ${name}";
template.render(greeting, { name: "Michael" });  // => "Hello Michael"

const copyFormat = "${listingTitle} | ${priceLabel} | ${listingUrl}";
const summary = template.render(copyFormat, {
  listingTitle: "Solid oak desk",
  priceLabel: "$180",
  listingUrl: "/listings/4821"
});                                              // => "Solid oak desk | $180 | /listings/4821"

template.render("Name: ${name}; age: ${age}", {
  name: "Michael", age: 42
}, { returnAsFragments: true });                 // => ["Name: ", "Michael", "; age: ", 42]
```

**Notes**

This is a convenience for a one-off result, not an optimisation. There is **no implicit
cache**: when rendering the same format repeatedly, compile once using `template()`.

---

### `template.getPlaceholderNames(text?, options?)`

Returns the unique placeholder names used by a template.
Names are trimmed and listed once in first-occurrence order, without rendering values.
Only `startTag` and `endTag` options are read; rendering-only options and their getters
are ignored. The named import `getPlaceholderNames` is the same function.

**Parameters**

<!-- prettier-ignore -->
| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `text?` | `string`, `null`, or `undefined` | `undefined` | Nullish text produces empty output; other non-string values throw `TypeError` without conversion. |
| `options?` | Non-array object, `null`, or `undefined` | `undefined` | Only delimiter properties are read; rendering-only properties and their getters are ignored. |
| `options.startTag?` | Nonempty string | `"${"` | Literal opening delimiter. |
| `options.endTag?` | Nonempty string | `"}"` | Literal closing delimiter. |

**Returns:** `string[]` — a fresh array of unique, trimmed names in first-occurrence
order. Returns `[]` when there are no nonempty, complete placeholders.

**Errors:** Invalid text or delimiter options throw `TypeError`; option getters and proxy traps can throw. Rendering-only option properties are not read.

**Examples**

<!-- prettier-ignore -->
```javascript
const message = "Hello ${ name }, order ${orderId}; thanks ${name}.";
template.getPlaceholderNames(message);                         // => ["name", "orderId"]

template.getPlaceholderNames("{{NAME}} / {{ORDER_ID}}", {
  startTag: "{{", endTag: "}}"
});                                                            // => ["NAME", "ORDER_ID"]

const emptyMarkers = "${} ${   } ";
template.getPlaceholderNames(emptyMarkers + "${unfinished}");  // => ["unfinished"]

template.getPlaceholderNames(emptyMarkers + "${unfinished");   // => []
// An incomplete marker is literal text, not a placeholder.
```

**Administrator-edited notification templates:** compare used fields against the
application's supported field names before saving the template.

<!-- prettier-ignore -->
```javascript
const supportedFields = new Set(["recipientName", "listingTitle", "listingUrl"]);
const editedText = "Your offer for ${listingTtile} was accepted.";
const unsupported = template.getPlaceholderNames(editedText)
  .filter(name => !supportedFields.has(name));                 // => ["listingTtile"]
// The editor can report the typo before saving.
```

**Notes**

The helper does not decide which fields are allowed or required. A translation checker
can also compare these arrays using its own application-specific requirements. Empty
markers are omitted, incomplete markers remain literal, and dotted names are literal
keys, exactly as during compilation. Inspection shares the compiler's scanner; there
is no second regex-based grammar. Each inspection reparses its supplied text.

---

### `template.getMissingPlaceholderNames(text?, values?, options?)`

Returns the placeholder names missing from the supplied values.
A name is present only when `values` has an own enumerable property with that name.
The helper inspects descriptors without invoking ordinary value getters or converting
values; proxy descriptor traps can still run. It does not guarantee that a later render
will succeed. The named import `getMissingPlaceholderNames` is the same function.

**Parameters**

<!-- prettier-ignore -->
| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `text?` | `string`, `null`, or `undefined` | `undefined` | Nullish text produces empty output; other non-string values throw `TypeError` without conversion. |
| `values?` | `unknown` | `undefined` | Names are present only for own enumerable string-named properties. Other collections count as absent. Inspection checks descriptors without invoking ordinary value getters. |
| `options?` | Non-array object, `null`, or `undefined` | `undefined` | Only delimiter properties are read; rendering-only properties and their getters are ignored. |
| `options.startTag?` | Nonempty string | `"${"` | Literal opening delimiter. |
| `options.endTag?` | Nonempty string | `"}"` | Literal closing delimiter. |

**Returns:** `string[]` — a fresh array of unique missing names in first-occurrence
order. Returns `[]` when every referenced name is present or the text has no placeholders.
An own enumerable property containing `undefined`, `null` or `""` is present.

**Errors:** `TypeError` for invalid text or delimiter options. Errors from option getters,
option proxy traps and value descriptor traps propagate unchanged. Ordinary value getters
and conversions are not invoked by inspection.

**Examples**

<!-- prettier-ignore -->
```javascript
const notificationText =
  "Hi ${recipientName}, your offer for ${listingTitle} was accepted. " +
  "View: ${listingUrl}";

const sample = { recipientName: "Michael" };
template.getMissingPlaceholderNames(notificationText, sample);   // => ["listingTitle", "listingUrl"]

const present = { name: undefined };
template.getMissingPlaceholderNames("${name}", present);         // => []
// The property exists, even though its supplied value is undefined.
```

**Notes**

Use this in a template-testing screen to show **all absent sample fields together**.
It is not a required/nonempty-field validator: an empty string is present.

This helper checks descriptors without invoking ordinary value getters or converting
values. Proxy descriptor traps can still run and throw. Errors propagate unchanged.
It reports presence **at inspection time**, not whether a future render will succeed:
a referenced getter or conversion can throw, and an earlier getter can change later
properties during rendering. Usually a production caller should render with
`missing: "throw"` rather than performing a redundant inspection before each render.

## Returned renderer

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

**Errors:** `MissingValueError` for the first absent name under `missing: "throw"`.
Referenced getter, proxy-trap and conversion errors propagate unchanged. Symbol values
throw `TypeError` in string mode and remain unchanged in fragment mode.

**Examples**

<!-- prettier-ignore -->
```javascript
const greet = template("Hello ${name}!");
greet({ name: "Michael" });    // => "Hello Michael!"
greet({ name: "Jane" });       // => "Hello Jane!"
greet();                       // => "Hello !"

const preview = template("Hello ${ name }!", { missing: "preserve" });
preview();                     // => "Hello ${ name }!"
```

**Notes**

Changing the original options after compilation does not affect this renderer. A
constant template never inspects `values`. See [missing-value policies](#missing-value-policies)
and [renderer behaviour](#renderer-behaviour) for property access, conversion and empty-output rules.

## Behaviour

### Missing-value policies

<!-- prettier-ignore -->
| Policy | Absent property in string mode | Absent property in fragment mode |
| --- | --- | --- |
| `"empty"` (default) | Empty text | `null` slot, preserving previous behaviour |
| `"preserve"` | Original marker, including whitespace and custom delimiters | Original marker string |
| `"throw"` | `MissingValueError` | `MissingValueError` |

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

const current = { recipientName: "Michael", listingTitle: "Garden tidy-up" };
preview(current);              // => "Hi Michael, your offer for Garden tidy-up was accepted. View: ${listingUrl}"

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

The error is an `Error` instance with these stable fields:

```json
{
  "name": "MissingValueError",
  "code": "ERR_TEMPLATE_MISSING_VALUE",
  "placeholderName": "orderUrl"
}
```

Use `code` and `placeholderName`, not message parsing. Each failure creates a new error.
There is no exported error constructor; `template.MissingValueError` is a TypeScript
interface only. This policy does not validate nonempty names, valid URLs or other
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
missing policies. Inspection validates template/delimiter inputs but ignores output-only options.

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

const text: string = template('${name}')({ name: 'Michael' });
const fragments: unknown[] = template('${name}', {
  returnAsFragments: true
})({ name: 'Michael' });

const options: template.Options = { returnAsFragments: Math.random() > 0.5 };
const result: string | unknown[] = template('${name}', options)({ name: 'Michael' });
```

CommonJS imports, default imports with `esModuleInterop`, and the browser-global
`template` declaration are checked by the type fixtures. An additional configuration
checks explicit default-valued `undefined` options with `exactOptionalPropertyTypes`.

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
  recipientName: 'Michael',
  listingTitle: 'Garden tidy-up',
  listingUrl: '/listings/4821'
});
// Omitting listingUrl, passing the wrong field type, or calling renderAccepted()
// without a values argument is a TypeScript error.

const preview = template<Partial<OfferAcceptedValues>>('Hi ${recipientName}: ${listingTitle}', { missing: 'preserve' });
preview({ recipientName: 'Michael' });
```

Types without `undefined` require a values argument. Calls without a type argument remain
permissive, including `template(text)()` and primitive input values. Types that explicitly
include `undefined` allow omission. Arrays, readonly tuples and interfaces are supported.
`StringRenderer<Values>`, `FragmentRenderer<Values>` and `Renderer<Values>` are also generic;
their default type parameter preserves the original untyped signatures.

Compiled renderers can be passed directly to array methods, including in generic
batch helpers. Array methods supply additional callback arguments; the renderer uses
only the values argument.

```typescript
function renderMessages<Values>(text: string, values: readonly Values[]): string[] {
  const renderMessage = template<Values>(text);
  return values.map(renderMessage);
}

const messages = renderMessages('Hello ${name}!', [{ name: 'Ada' }, { name: 'Michael' }]);
// ["Hello Ada!", "Hello Michael!"]
```

The same callback pattern supports fragment and dynamic-output renderers. It does
not weaken input validation in TypeScript: omitting a required values argument or
passing a payload of the wrong type still produces a type error. Unions of renderers
with different input types accept values that satisfy every possible branch.

`Parameters` and `ReturnType` describe concrete renderer inputs and outputs, including
argument tuples forwarded with a spread. Renderers have a single conditional unary
signature so explicit unions and custom implementations retain their input types.

When `Values` is still generic, TypeScript 5.8.3 cannot fully resolve that conditional
signature. A wrapper can call `renderer(value)` directly. For tuple forwarding, use
`ValueArguments<Values>` and explicitly describe the matching callable signature:

```typescript
function forward<Values>(
  renderer: template.StringRenderer<Values>,
  ...values: template.ValueArguments<Values>
): string {
  const call = renderer as (...args: template.ValueArguments<Values>) => string;
  return call(...values);
}

const greeting = forward(template<{ name: string }>('Hello ${name}!'), { name: 'Ada' });
```

Generic helpers that construct argument tuples should return `ValueArguments<Values>`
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
const decoratedGreeting = decorated({ name: 'Ada' });
```

When a generic wrapper must preserve an optional input type, supply that type argument
explicitly, for example `decorate<Row | undefined>(renderer)`. Inference may otherwise
choose `Row` and require a values argument on the returned renderer.

These assertions describe the same values and output contract; they must not be used to
claim a different input or output type. `ValueArguments` preserves the required-versus-optional
values rule. Apply the same pattern to `FragmentRenderer<Values>` with `unknown[]`, or
`Renderer<Values>` with `string | unknown[]`.

For a renderer whose input is the still-generic `Values | undefined`, pass `undefined`
explicitly when no collection is supplied. Calling it with no arguments requires the
matching callable assertion above. Concrete optional renderers allow omission directly.
These are declaration limitations; rendering behaviour is unchanged.

The one-shot helper supports the same optional generic input type:

```typescript
const result: string = template.render<{ name: string }>('Hello ${name}', { name: 'Michael' }, { missing: 'throw' });
const pieces: unknown[] = template.render<{ count: number }>(
  'Count: ${count}',
  { count: 3 },
  { returnAsFragments: true }
);
```

String-mode one-shot wrappers can forward optional options directly, including with
`exactOptionalPropertyTypes`. `OneShotArguments<Values>` also accepts explicit `undefined`
for the options element in concrete tuples and generic tuple builders; omission of values
still depends on the input type.

```typescript
function renderOnce<Values>(text: string, values: Values, options?: template.StringOptions): string {
  return template.render<Values>(text, values, options);
}
```

These declarations **do not parse template strings or validate incoming JSON at runtime**.
They check the supplied input shape, not that a database template references the same keys.
Use placeholder inspection for supported-name validation and validate application data
separately. `MissingPolicy`, `DelimiterOptions`, `Options`, and `MissingValueError` provide
named types for configuration and structured error handling.
