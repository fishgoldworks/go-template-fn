# Go Template Function API

[← Back to README](../README.md)

Full API documentation for [go-template-fn 2.0.1](../CHANGELOG.md).

[Runtime support](../README.md#runtime-support)

## Contents

- [API summary](#api-summary)
- [Optional native capabilities](#optional-native-capabilities)
- [Compiler and helpers](#compiler-and-helpers)
- [Returned renderer](#returned-renderer)
- [Behaviour](#behaviour)
  - [Resolve missing values](#resolve-missing-values)
  - [Renderer behaviour](#renderer-behaviour)
- [TypeScript](#typescript)
  - [Optional typed values](#optional-typed-values)

## API summary

<!-- prettier-ignore-start -->

The reference covers 5 public contracts. A `?` marks an optional parameter. Renderer input types can be supplied explicitly; see [TypeScript](#typescript).

### Package exports

| API | Description | Returns |
| --- | --- | --- |
| [`template(text?, options?)`](#templatetext-options) | **Default and named export.** Compiles a template into a reusable renderer. | **`Function`** — `(values?) => string \| unknown[]`<br><br>A reusable [`renderer`](#renderervalues). The result is a string by default or a fresh raw-fragment array with [`outputMode: "fragments"`](#compiler-parameters). |
| [`render(text?, values?, options?)`](#templaterendertext-values-options) | **Named export.** Renders a template once. The read-only [`.render`](#templaterendertext-values-options) property of the default export exposes the same helper, for example `template.render(...)`. | **`string \| unknown[]`**<br><br>The rendered string, or a fresh raw-fragment array with [`outputMode: "fragments"`](#compiler-parameters). |

### Compiled renderer

| API | Description | Returns |
| --- | --- | --- |
| [`renderer(values?)`](#renderervalues) | Calls a function returned by the compiler. `renderer` stands for a variable you assign that function to, such as `greet`. | **`string \| unknown[]`**<br><br>The rendered string, or a fresh raw-fragment array with `outputMode: "fragments"`. |
| [`renderer.placeholderNames`](#rendererplaceholdernames) | Lists the unique placeholder names in the compiled template. | **`readonly string[]`**<br><br>A snapshot in first-occurrence order. |
| [`renderer.findMissingNames(values)`](#rendererfindmissingnamesvalues) | Lists the compiled placeholder names absent from a supplied values object. | **`string[]`**<br><br>A fresh array of missing names in first-occurrence order. |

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

The named `template` export, the default export and the `go-template-fn/template` subpath
provide the same callable compiler. The subpath supports default and named ES module
imports and returns the compiler directly through CommonJS `require`. These examples use
`template` as the local name for the compiler. In the browser, the UMD bundle exposes
the compiler as the global `goTemplateFn`.

#### Compiler parameters

<!-- prettier-ignore -->
| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `text?` | `string`, `null`, or `undefined` | `undefined` | Nullish text produces empty output; other non-string values throw `TypeError` without conversion. |
| `options?` | Non-array object, `null`, or `undefined` | `undefined` | Recognised properties are read once. Unknown properties are ignored; inherited recognised options are supported. |
| `options.startTag?` | Nonempty string | `"${"` | Literal opening delimiter. |
| `options.endTag?` | Nonempty string | `"}"` | Literal closing delimiter. |
| `options.outputMode?` | `"string"` or `"fragments"` | `"string"` | Select text or a fresh array of raw fragments. |
| `options.resolveMissing?` | String or [`(name, placeholder) => unknown`](#resolve-missing-values) | `undefined` | Supply a literal replacement or synchronous resolver for absent optional occurrences. |
| `options.requiredNames?` | `"all"` or `readonly string[]` | `undefined` | [Require values](#require-placeholder-values) for every placeholder or the listed names. An empty array requires none. |

**Returns:** `Function` — `(values?) => string | unknown[]`. A reusable [`renderer`](#renderervalues).
Call it repeatedly with new values. The result is a string by default or a fresh raw-fragment array when
compiled with [`outputMode: "fragments"`](#compiler-parameters). Compilation captures the names for [inspection](#rendererplaceholdernames).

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
  outputMode: "fragments"
});
const person = { name: "Guest", age: 42 };
formatPerson(person);            // => ["Hello ", "Guest", ", age ", 42, "."]

const value = { id: 7 };
const fragments = template("${item}/${item}", {
  outputMode: "fragments"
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
  outputMode: "fragments"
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

An explicit `undefined` option uses its default. Delimiters must be nonempty, even for empty text.
Delimiters, the output mode, the resolver and `requiredNames` each reject `null`. The renderer
uses the option values captured during compilation. See [renderer behaviour](#renderer-behaviour)
for the returned function’s `values` contract.

---

### `template.render(text?, values?, options?)`

Renders a template once using supplied values.
This performs `template(text, options)(values)`, including the selected output mode,
required names and resolver. It compiles on every call.

Import `render` by name from `go-template-fn`, or call `.render` on the default [`template`](#templatetext-options)
compiler. In `template.render(...)`, `template` is the local name for that compiler and
`render` is the property supplied by the package. The `go-template-fn/render` subpath
also exports the helper directly, including through CommonJS `require`. The root and
subpath exports share one function. The compiler's `.render` property is read-only and
cannot be redefined.

Pass `values` second and `options` third. A second argument such as
`{ resolveMissing: "[MISSING]" }` supplies a value for a placeholder named `resolveMissing`.
Unknown option names are ignored.

**Parameters**

<!-- prettier-ignore -->
| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `text?` | `string`, `null`, or `undefined` | `undefined` | Nullish text produces empty output; other non-string values throw `TypeError` without conversion. |
| `values?` | `unknown` | `undefined` | Own enumerable string-named properties supply values. Nullish, primitive and function collections count as absent; referenced getters can run during rendering. |
| `options?` | Non-array object, `null`, or `undefined` | `undefined` | Recognised properties are read once. Unknown properties are ignored; inherited recognised options are supported. |
| `options.startTag?` | Nonempty string | `"${"` | Literal opening delimiter. |
| `options.endTag?` | Nonempty string | `"}"` | Literal closing delimiter. |
| `options.outputMode?` | `"string"` or `"fragments"` | `"string"` | Select text or a fresh array of raw fragments. |
| `options.resolveMissing?` | String or [`(name, placeholder) => unknown`](#resolve-missing-values) | `undefined` | Supply a literal replacement or synchronous resolver for absent optional occurrences. |
| `options.requiredNames?` | `"all"` or `readonly string[]` | `undefined` | [Require values](#require-placeholder-values) for every placeholder or the listed names. An empty array requires none. |

**Returns:** `string | unknown[]` — the rendered string, or a fresh raw-fragment array
when [`outputMode`](#compiler-parameters) is `"fragments"`. Fragment values retain their original identities.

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
}, { outputMode: "fragments" });           // => ["Name: ", "Guest", "; age: ", 42]
```

Pass `requiredNames` in the third argument to enforce placeholder presence on a one-shot call.

<!-- prettier-ignore -->
```javascript
import { render } from "go-template-fn";

const text = "Status: ${state}";
render(text, { resolveMissing: "[MISSING]" });       // => "Status: "
render(text, {}, { resolveMissing: "[MISSING]" });   // => "Status: [MISSING]"
render(text, {}, { requiredNames: "all" });          // => throws MissingValueError
```

**Notes**

This is a convenience for a one-off result, not an optimisation. There is **no implicit
cache**: when rendering the same format repeatedly, compile once using [`template`](#templatetext-options).

---

## Returned renderer

Here, `renderer` denotes the function you get from calling the compiler. The examples
assign it to local variables such as `greet`. The library supplies that function's
[`placeholderNames`](#rendererplaceholdernames) property and [`findMissingNames(values)`](#rendererfindmissingnamesvalues) method.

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
when compiled with `outputMode: "fragments"`. String mode converts supplied and resolved
values, with `null` and `undefined` contributing empty text. Fragment mode preserves the
original values and object identities. Output is not HTML-escaped or sanitised.

**Errors:** [`MissingValueError`](#missing-value-error) at the first absent required name.
Resolver, referenced getter, proxy-trap and conversion errors propagate unchanged.
Symbol values throw `TypeError` in string mode and remain unchanged in fragment mode.

**Examples**

<!-- prettier-ignore -->
```javascript
const greet = template("Hello ${name}!");
greet({ name: "Guest" });      // => "Hello Guest!"
greet({ name: "Reader" });     // => "Hello Reader!"
greet();                       // => "Hello !"

const preview = template("Hello ${ name }!", {
  resolveMissing: (_name, placeholder) => placeholder
});
preview();                     // => "Hello ${ name }!"
```

**Notes**

Changing the original options after compilation does not affect this renderer. A
constant template never inspects `values`. See [missing-value resolution](#resolve-missing-values)
and [renderer behaviour](#renderer-behaviour) for property access, conversion and empty-output rules.

### `renderer.placeholderNames`

Lists the unique placeholder names used by this compiled template, in first-occurrence order.
Names use the delimiter settings captured during compilation. Empty markers are omitted,
unfinished markers remain literal, and dotted names are literal keys.

**Value**

A read-only property typed as `readonly string[]`. Each read returns a fresh snapshot, so
changing a snapshot in JavaScript cannot affect the renderer or a later inspection.
Keep one snapshot per renderer when your code compares array identity.

**Example**

<!-- prettier-ignore -->
```javascript
const message = template('Hi [ name ], order [id] for [name]', { startTag: '[', endTag: ']' });
message.placeholderNames;            // => ["name", "id"]
template('Plain text').placeholderNames;  // => []
```

Read `placeholderNames` to list every compiled name without a sample values object.
Use the names to check a template against the fields supported by an editor before saving it.

### `renderer.findMissingNames(values)`

Use a sample values object to identify the fields still missing from a preview or before rendering.

**Parameters**

<!-- prettier-ignore -->
| Parameter | Type | Description |
| --- | --- | --- |
| `values` | Non-null object | A values container with `typeof values === "object"`. Arrays and objects with a null prototype are accepted. A sample can be incomplete or empty. Only own enumerable string-named properties count as supplied, including properties containing `undefined`, `null` or `""`. |

**Returns**

A fresh `string[]` of unique names with no supplied property, in first-occurrence order.
The result includes missing optional and required names.

**Errors**

Omitting `values` or passing `undefined`, `null`, a primitive or a function throws
`TypeError`, including on constant templates. The [renderer call](#renderervalues)
treats these inputs as an empty values collection.

**Example**

<!-- prettier-ignore -->
```javascript
const greet = template("Hi ${name}, order ${id}");
greet.findMissingNames({ name: "Visitor" });           // => ["id"]
greet.findMissingNames({ name: undefined, id: 42 });   // => []
greet.findMissingNames();                              // => throws TypeError
greet({ name: "Visitor", id: 42 });                    // => "Hi Visitor, order 42"
```

Inspection checks descriptors without invoking ordinary value getters or converting values.
Proxy descriptor traps can run and their errors propagate unchanged. An empty result means
every referenced name was present when checked. A later render can observe changes to the
input or throw during lookup, resolution or conversion.

## Behaviour

### Resolve missing values

<!-- prettier-ignore -->
| `resolveMissing` | Absent optional property in string mode | Absent optional property in fragment mode |
| --- | --- | --- |
| Omitted or `undefined` | Empty text | `null` slot |
| String | The string as supplied | The string as supplied |
| Function | Its result converted to text | Its raw result |

The renderer checks for an own enumerable property when it first encounters each name.
A supplied `undefined`, `null`, `""`, `0` or `false` counts as present.
Functions and primitives supplied as the values collection count as absent.

A string is inserted literally, including strings such as `"throw"` and `"preserve"`.
When you provide a function, it is called synchronously as `resolveMissing(name, placeholder)`
for each absent optional occurrence in template order. The first argument is the trimmed placeholder
name. The second is the exact marker from the template, including delimiters and whitespace.
The renderer calls the function without a receiver. Bind a method before passing it if it uses `this`.
The function's return value follows the usual string conversion or raw-fragment rules.
Thrown values propagate unchanged. In string mode all lookups and resolver calls finish
before conversion begins.

#### Mark gaps and supply named defaults

<!-- prettier-ignore -->
```javascript
const status = template("Count: [[count]] ([[unit]])", {
  startTag: "[[",
  endTag: "]]",
  outputMode: "string",
  resolveMissing: "[MISSING]"
});
status({ count: 0 }); // => "Count: 0 ([MISSING])"

const defaults = { count: 0 };
const statusWithDefaults = template("Count: [[count]] ([[unit]])", {
  startTag: "[[",
  endTag: "]]",
  outputMode: "fragments",
  resolveMissing: (name) => Object.prototype.propertyIsEnumerable.call(defaults, name)
    ? defaults[name]
    : "[MISSING:" + name + "]"
});
statusWithDefaults({});         // => ["Count: ", 0, " (", "[MISSING:unit]", ")"]
statusWithDefaults({ count: 5, unit: "boxes" }); // => ["Count: ", 5, " (", "boxes", ")"]
```

The example's `defaults` map belongs to the caller. The resolver reads it only for absent
optional fields, and the presence check lets its entries contain deliberate `null` or `undefined` values.

#### Preview an incomplete template

<!-- prettier-ignore -->
```javascript
const preview = template(
  "Hi ${recipientName}, your offer for ${listingTitle} was accepted. View: ${listingUrl}",
  { resolveMissing: (_name, placeholder) => placeholder }
);

const current = { recipientName: "Guest", listingTitle: "Garden tidy-up" };
preview(current);              // => "Hi Guest, your offer for Garden tidy-up was accepted. View: ${listingUrl}"

const originalMarkers = template("${ name } / ${name}", {
  resolveMissing: (_name, placeholder) => placeholder
});
originalMarkers({});           // => "${ name } / ${name}"
// Each occurrence retains its own original marker.
```

For every preview, render the **original template** with the current values. Recompiling
rendered output is not safe partial evaluation: supplied text may itself contain marker
syntax. There is no automatic recursive substitution.

### Require placeholder values

Set `requiredNames: "all"` to require every recognised placeholder, or pass an array
of names to require selected placeholders. Omit the option, pass `undefined` or pass
an empty array to leave every placeholder optional. Both [`template`](#templatetext-options) and [`render`](#templaterendertext-values-options)
accept the option in string and fragment modes.

Compilation snapshots the array and ignores duplicate names. Each entry must be a
string that exactly matches a compiled placeholder name, including case. The compiler
trims names from the template and compares the array entries as supplied. An invalid
option, non-string entry or unknown name throws `TypeError`, including an array with
any name for a constant template. `"all"` is valid for a template with no placeholders.

#### Require selected values and fill optional gaps

<!-- prettier-ignore -->
```javascript
import { render, template } from "go-template-fn";

const text = "Item: [[item]] ([[unit]])";
const options = {
  startTag: "[[",
  endTag: "]]",
  outputMode: "string",
  resolveMissing: "each",
  requiredNames: ["item"]
};
const formatItem = template(text, options);
formatItem({ item: "Box" });       // => "Item: Box (each)"
formatItem({ item: null });        // => "Item:  (each)"
formatItem({ unit: "kg" });        // => throws MissingValueError
formatItem.findMissingNames({});   // => ["item", "unit"]

const fragments = render(text, { item: "Box" }, {
  startTag: "[[",
  endTag: "]]",
  outputMode: "fragments",
  resolveMissing: (_name, marker) => marker,
  requiredNames: ["item"]
});                                // => ["Item: ", "Box", " (", "[[unit]]", ")"]
```

#### Require every value

<!-- prettier-ignore -->
```javascript
const renderNotification = template(
  "Order ${orderId} is ready. View: ${orderUrl}",
  { requiredNames: "all" }
);

try {
  renderNotification({ orderId: "ORD-1042" });
} catch (error) {
  if (error.code !== "ERR_TEMPLATE_MISSING_VALUE") throw error;
  error.placeholderName;       // => "orderUrl"
  console.error(error.placeholderName);
}
```

Rendering checks required presence as it reaches each name in template order. The first
absent required name throws a fresh [`MissingValueError`](#missing-value-error). Earlier value getters and optional
resolver calls may already have run. An error from an earlier getter, resolver or descriptor
trap propagates unchanged. In string mode, this check happens before output conversion.
An own enumerable property containing `null` or `undefined` satisfies the presence requirement.

#### Missing-value error

The error is an `Error` instance with these stable fields:

```json
{
  "name": "MissingValueError",
  "code": "ERR_TEMPLATE_MISSING_VALUE",
  "placeholderName": "orderUrl"
}
```

Use `code` and `placeholderName` to identify the error. Each failure creates a new error.
`template.MissingValueError` is a TypeScript interface. Use application validation for
template syntax, required value contents or unused keys.

### Renderer behaviour

The returned function accepts `values`. Objects and arrays are supported, including
null-prototype objects, cross-realm objects, typed arrays, and instance fields.
Nullish inputs, primitives, and functions supplied as the values collection are treated
as absent. A function supplied as an individual property value is preserved or stringified,
not called.

Only **own enumerable string-named properties** are read. Inherited, non-enumerable,
and symbol-keyed properties are ignored. Special string keys such as `__proto__` and
`constructor` work as ordinary data keys.

Names are case-sensitive and trimmed using JavaScript's `trim()` rules. The scanner finds
the next opening delimiter, then the first closing delimiter after the full opener.
It resumes after that closer. An opening delimiter inside a pair is part of the literal
name. An opener without a closer and a closer outside a pair both remain literal text.
There is no escape syntax, recursive interpolation, dotted-path traversal, expression
evaluation, automatic HTML escaping, or global template cache.

The values collection is checked **once per distinct name per render**, in order of first
appearance in the template. Repeated placeholders reuse the first presence check and
any supplied value. An absent optional name uses the resolver separately at each occurrence. The
renderer checks ownership and enumerability when it first sees a name, so an earlier
getter or resolver can affect a later name. Only referenced names are visited, and constant
templates skip the values collection. Errors from proxy traps or getters propagate unchanged.

In string mode, the renderer finishes all lookups and resolver calls before converting values in
occurrence order. A later getter or resolver can stop the render before an earlier value is
converted. Conversion follows JavaScript array-join
semantics. `null` and `undefined` contribute empty text, while `0` and `false` are retained.
Absent optional properties contribute empty text by default. Objects use the string hint, and
symbols throw `TypeError`. A repeated object's conversion method can run at each output
position even though the property is read once.

In fragment mode, each call returns a fresh array containing the original supplied
or resolved values. Each recognised placeholder occurrence occupies one slot. Adjacent placeholders
have no separator slot. Nonempty spans of literal text each occupy one slot. A completed
empty marker contributes no slot and keeps the literal spans on either side separate.
Empty-string text returns `[""]`. Nullish text and templates containing only empty markers
return `[]`.

<!-- prettier-ignore -->
```javascript
const parts = template("A${ }B${item}${count}", { outputMode: "fragments" });
parts({ item: "Box", count: 0 });  // => ["A", "B", "Box", 0]
```

Literal text and a supplied string both appear as ordinary strings. With the default
resolver behaviour, an absent slot and a supplied `null` both produce `null`. Use the
[inspection methods](#returned-renderer) when you need information about placeholder names.

#### HTML safety

Output is **not HTML-escaped or sanitised**. Use `textContent` when displaying plain text.
Do not insert output containing untrusted values into `innerHTML` without appropriate
context-specific protection. Fragment mode does not provide automatic HTML safety either.

### Error behaviour

Compilation throws `TypeError` for non-string, non-nullish text, invalid options objects,
empty or non-string delimiters, unsupported output modes, invalid `requiredNames` settings,
and resolvers other than strings, functions or `undefined`. Replace the retired
`returnAsFragments` option with [`outputMode`](#compiler-parameters) when upgrading from 1.1.0.

Unfinished placeholders remain literal text. Errors thrown by option getters, referenced
value getters, proxy traps, the resolver or string conversion propagate unchanged.
Symbol values work in fragment mode and throw during string output.

<!-- prettier-ignore -->
```javascript
template(42);                                          // => throws TypeError
template("${name}", { startTag: "" });                 // => throws TypeError
template("${name}", { requiredNames: ["Name"] });      // => throws TypeError
template("${name}", { requiredNames: [42] });          // => throws TypeError
template("Plain text", { requiredNames: ["name"] });   // => throws TypeError
template("Plain text", { requiredNames: "all" })();    // => "Plain text"
template("${name}", { requiredNames: "all" })({});     // => throws MissingValueError
template("${name}")({ name: Symbol("name") });         // => throws TypeError
```

## TypeScript

Declarations are included. Literal output modes narrow the renderer's return type.

```typescript
import template = require('go-template-fn');

const text: string = template('${name}')({ name: 'Guest' });
const fragments: unknown[] = template('${name}', {
  outputMode: 'fragments'
})({ name: 'Guest' });

const options: template.Options = { outputMode: Math.random() > 0.5 ? 'fragments' : 'string' };
const result: string | unknown[] = template('${name}', options)({ name: 'Guest' });
```

CommonJS imports, default and named ES module imports, focused imports and the
browser-global [`goTemplateFn`](#templatetext-options) declaration are checked by the type fixtures. TypeScript 4.3.5
is the minimum consumer compiler. Modern Node16/NodeNext and Bundler resolution use the
package export map. Native ES module imports use an ESM declaration and work without
synthetic defaults in Bundler mode. Older compilers use legacy Node resolution, with `esModuleInterop`
for default imports. An additional configuration checks explicit default-valued
`undefined` options with `exactOptionalPropertyTypes`. See the
[compiler matrix](https://github.com/fishgoldworks/go-template-fn/blob/master/CONTRIBUTING.md#typescript-compatibility)
for the tested versions and compiler commands.

### Use a resolver with optional state

Use an explicit `this: undefined` annotation when the callback body needs that exact type.

With `strictNullChecks` enabled, a callback declared with `this: State | undefined`
can be assigned to a function type whose receiver is `undefined`. The annotation
checks that the callback can run without state and preserves the original function.

```typescript
import template = require('go-template-fn');

type State = { prefix: string };

function fill(this: State | undefined, name: string, placeholder: string): string {
  return this ? this.prefix + name : placeholder;
}

const resolveMissing: (this: undefined, name: string, placeholder: string) => string = fill;

const renderStatus = template('Status: [[status]]', {
  startTag: '[[',
  endTag: ']]',
  outputMode: 'string',
  resolveMissing
});

renderStatus({}); // "Status: [[status]]"
```

To use specific state for all calls to the renderer, pass `fill.bind(state)` as `resolveMissing`.

### TypeScript receiver limitations

When you keep a resolver's inferred function type, its `this` type can include `void`.
A function typed as returning `void` can still return an object at runtime. The inferred
resolver can accept that result as a receiver through `call`, `apply` or `bind`. To make those
helpers reject the receiver, assign the inferred callback to a variable annotated as
[`MissingResolver`](#resolve-missing-values). This check requires `strictFunctionTypes` and `strictBindCallApply`, both
enabled by `strict`.

```typescript
import template = require('go-template-fn');

function keepOptions<Options extends template.Options>(options: Options): Options {
  return options;
}

const options = keepOptions({
  startTag: '[[',
  endTag: ']]',
  outputMode: 'string',
  resolveMissing(_name, placeholder) {
    return placeholder;
  }
});

const inferredResolver = options.resolveMissing;
const getReceiver: () => void = () => ({ prefix: 'Status: ' });
// inferredResolver.call(getReceiver(), 'status', '[[status]]'); // TypeScript accepts this.

const resolver: template.MissingResolver = inferredResolver;
resolver('status', '[[status]]'); // '[[status]]'
resolver.call(undefined, 'status', '[[status]]'); // '[[status]]'
// resolver.call(getReceiver(), 'status', '[[status]]'); // TypeScript error under strict checking.
```

Even with `strict` enabled, TypeScript can accept some generic overloads as [`MissingResolver`](#resolve-missing-values)
when the function needs an object receiver for certain placeholder names.
The renderer calls every resolver without a receiver, so the function can throw
when it encounters one of those names. This limitation also applies with an explicit
[`MissingResolver`](#resolve-missing-values) annotation. Capture the receiver in a wrapper such as
`(name, placeholder) => state.resolve(name, placeholder)`. Make sure the method can handle
every placeholder name the renderer can supply.

### Optional typed values

Provide a type argument to check the shape of a renderer's inputs:

```typescript
interface ReportValues {
  name: string;
  title: string;
  url: string;
}

const renderReport = template<ReportValues>('Hi ${name}. Your report ${title} is ready: ${url}', {
  requiredNames: 'all'
});

renderReport({
  name: 'Guest',
  title: 'Weekly report',
  url: '/reports/42'
});
// Omitting url, passing the wrong field type, or calling renderReport()
// without a values argument is a TypeScript error.

renderReport.findMissingNames({ name: 'Guest' });

const preview = template<Partial<ReportValues>>('Hi ${name}: ${title}', {
  resolveMissing: (_name, placeholder) => placeholder
});
preview({ name: 'Guest' });
```

With `strictNullChecks` enabled, types that exclude `undefined` require a values argument.
Types that include `undefined` allow omission. Calls without a type argument remain
permissive, including `template(text)()` and primitive input values. Arrays, readonly
tuples and interfaces are supported. A structural type can also describe inherited
members, so supply own enumerable properties at runtime, for example by mapping
a class instance to a plain object. [`findMissingNames`](#rendererfindmissingnamesvalues)
accepts incomplete samples even for a renderer whose render call requires a full object.

#### Forward generic inspection samples

TypeScript can reject a generic sample even when a concrete object of the same shape
is accepted. The constraint `T extends readonly unknown[]`, for example, does not rule
out a type with a call signature. Assign the sample to a local with a concrete type
before passing it to [`findMissingNames`](#rendererfindmissingnamesvalues).

```typescript
const renderFirstItem = template('First item: ${0}');

function findMissingItems<T extends readonly unknown[]>(sample: T): string[] {
  const values: readonly unknown[] = sample;
  return renderFirstItem.findMissingNames(values);
}

findMissingItems([]); // => ['0']
```

For a sample whose shape is unknown, check `typeof sample === 'object' && sample !== null`
before forwarding it. The runtime checks the actual value even when its type has been widened.

#### Renderer types

`StringRenderer<Values>` returns strings, `FragmentRenderer<Values>` returns raw-fragment arrays, and `Renderer<Values>` supports either output. Their default type parameter preserves the original untyped signatures. Compilation returns a `CompiledRenderer` with read-only inspection metadata. Use the plain callable types when writing wrappers that return a new function.

Keep the original compiled function for inspection when using `bind()` or a wrapper.
The bound function has no inspection properties, even when TypeScript exposes them
in its type. A wrapper can forward the properties explicitly when needed.

<!-- prettier-ignore -->
```javascript
const status = template("Status: ${state}");
const bound = status.bind(null);
bound({ state: "Ready" });     // => "Status: Ready"
bound.findMissingNames;        // => undefined
status.findMissingNames({});   // => ["state"]
```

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
`ValueArguments<Values>` and explicitly describe the matching callable signature:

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
const decoratedGreeting = decorated({ name: 'Reader' });
```

When a generic wrapper must preserve an optional input type, supply that type argument
explicitly, for example `decorate<Row | undefined>(renderer)`. Inference may otherwise
choose `Row` and require a values argument on the returned renderer.

These assertions describe the same values and output contract; they must not be used to
claim a different input or output type. `ValueArguments` preserves the required-versus-optional
values rule. Apply the same pattern to [`FragmentRenderer<Values>`](#renderer-types) with `unknown[]`, or
[`Renderer<Values>`](#renderer-types) with `string | unknown[]`.

For a renderer whose input is the still-generic `Values | undefined`, pass `undefined`
explicitly when no collection is supplied. Calling it with no arguments requires the
matching callable assertion above. Concrete optional renderers allow omission directly.
These are declaration limitations; rendering behaviour is unchanged.

#### Forward one-shot render arguments

[`template.render`](#templaterendertext-values-options) supports the same optional generic input type:

```typescript
const result: string = template.render<{ name: string }>(
  'Hello ${name}',
  { name: 'Guest' },
  { requiredNames: ['name'] }
);
const pieces: unknown[] = template.render<{ count: number }>(
  'Count: ${count}',
  { count: 3 },
  { outputMode: 'fragments' }
);
```

String-mode one-shot wrappers can forward optional options directly, including with
`exactOptionalPropertyTypes`. `OneShotArguments<Values>` also accepts explicit `undefined`
for the options element in concrete tuples and generic tuple builders; omission of values
still depends on the input type.

`Parameters<typeof template.render>` describes only the last overload. For string-mode
argument forwarding, use `OneShotArguments<Values>` for the arguments after the text.

```typescript
function renderOnce<Values>(text: string, values: Values, options?: template.StringOptions): string {
  return template.render<Values>(text, values, options);
}
```

These declarations **do not parse template strings or validate incoming JSON at runtime**.
They check the supplied input shape, not that a database template references the same keys.
Use [`renderer.placeholderNames`](#rendererplaceholdernames) to check for supported names and validate application data
separately. [`MissingResolver`](#resolve-missing-values) describes the resolver callback.
[`DelimiterOptions`](#compiler-parameters) describes the delimiters, and [`Options`](#compiler-parameters)
includes the output mode, resolver and [required names](#require-placeholder-values).
[`MissingValueError`](#missing-value-error) describes structured errors.
