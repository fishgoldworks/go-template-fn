# Go Template

**Compile literal placeholders into reusable string or raw-fragment renderers.**

[![Source line coverage](https://img.shields.io/badge/coverage-100%25-brightgreen.svg)](#development)
[![Documentation](https://img.shields.io/badge/docs-100%25-brightgreen.svg)](docs/API.md)
[![Donate](https://img.shields.io/badge/donate-blue.svg)](https://www.paypal.com/donate/?business=T7Q29NNMZVW98&no_recurring=0&item_name=Support+Go+Template&currency_code=USD)

- **Version:** [2.0.0](CHANGELOG.md)
- **Licence:** [MIT](LICENSE.md)

Compile a template once, then render it repeatedly with different values. Placeholders are literal property names, and output can be a string or a fresh array of raw fragments.

No runtime dependencies. TypeScript declarations included.

**[View full API documentation](docs/API.md)**

## Contents

- [Installation](#installation)
- [Usage](#usage)
- [API summary](#api-summary)
- [Behaviour](#behaviour)
- [TypeScript](#typescript)
- [Performance](#performance)
- [Migration](#migration)
- [Development](#development)
- [Further reading](#further-reading)
- [Licence](#licence)

## Installation

Using npm:

```sh
npm install go-template-fn
```

Using Yarn:

```sh
yarn add go-template-fn
```

### Runtime support

<!-- prettier-ignore -->
| Environment | Requirement |
| --- | --- |
| CommonJS | Node.js >=8.0.0 through the package root. |
| ES modules | Native default and named imports work on Node.js 14.13.0 or later, or Node.js 12.20.0+ within 12.x, through CommonJS interoperability. |
| Browser | Bundles use a webpack ES2015 wrapper and require a compatible host. |

Some earlier Node.js versions support default imports only. Access helper functions through the default export on those versions.

Source uses ES5 syntax and built-ins, including `Object.create`, `Array.isArray`,
`String.prototype.trim` and `JSON.stringify`. No polyfills or runtime network access are required.
The library does not require `Symbol`, `BigInt`, `Proxy`, `Reflect`, collections, promises or `Intl`.
When the host supplies symbols, bigints or proxies, their native conversion and error behaviour
still applies; raw fragments preserve supplied values without conversion. See
[optional native capabilities](docs/API.md#optional-native-capabilities).

Fresh-load absence tests protect these API requirements; they do not establish historical-browser
compatibility. Browser bundles still require ES2015 syntax support, and Chromium is the tested browser.

## Usage

### ES modules

<!-- prettier-ignore -->
```javascript
import template from "go-template-fn";

const greet = template("Hello, ${name}!");
greet({ name: "Michael" });                  // => "Hello, Michael!"
```

The package remains CommonJS. On the versions listed under [Runtime support](#runtime-support),
Node supports the callable default export and named helper imports from the package entry:

<!-- prettier-ignore -->
```javascript
import {
  render, getPlaceholderNames, getMissingPlaceholderNames
} from "go-template-fn";

const greeting = "Hello ${name}";
const order = "${name}/${orderId}";
const values = { name: "Michael" };

render(greeting, values);                    // => "Hello Michael"
getPlaceholderNames(order + "/${name}");     // => ["name", "orderId"]
getMissingPlaceholderNames(order, values);   // => ["orderId"]
```

Each named helper is the same function as its property on the default export. Browser
UMD files support default-import interop, CommonJS, AMD and browser globals; prefer the
package entry for native named imports. Helpers can also be destructured from the default
export without binding `this`. These CommonJS named imports are not live bindings to later
manual reassignment of helper properties.

### CommonJS

<!-- prettier-ignore -->
```javascript
const template = require("go-template-fn");

const greet = template("Hello, ${name}!");
greet({ name: "Michael" });                  // => "Hello, Michael!"
greet({ name: "Jane" });                     // => "Hello, Jane!"
```

### Browser

```html
<p id="greeting"></p>
<script src="dist/go-template-fn.min.js"></script>
<script>
  const greet = template('Hello, ${name}!');
  const output = document.querySelector('#greeting');
  output.textContent = greet({ name: 'Michael' });
  output.textContent; // => "Hello, Michael!"
</script>
```

The UMD bundle exposes `template` as a browser global. Both distribution files also
support CommonJS and AMD hosts. The browser bundles retain webpack's existing ES2015
wrapper syntax. Source and bundles require no network access at runtime.

## API summary

See the **[full API documentation](docs/API.md)** for parameters, return values, errors and examples.

**Compiler and helpers**

| API | Description | Returns |
| --- | --- | --- |
| [`template(text?, options?)`](docs/API.md#templatetext-options) | Creates a reusable renderer that replaces literal placeholders with supplied values. | **`Function`** — `(values?) => string \| unknown[]`<br><br>A reusable renderer. When called, it returns a string by default or a fresh raw-fragment array when `returnAsFragments` is `true`. |
| [`template.render(text?, values?, options?)`](docs/API.md#templaterendertext-values-options) | Renders a template once using supplied values. | **`string \| unknown[]`**<br><br>The rendered string, or a fresh raw-fragment array when `returnAsFragments` is `true`. |
| [`template.getPlaceholderNames(text?, options?)`](docs/API.md#templategetplaceholdernamestext-options) | Returns the unique placeholder names used by a template. | **`string[]`**<br><br>A fresh array of unique, trimmed placeholder names in first-occurrence order. |
| [`template.getMissingPlaceholderNames(text?, values?, options?)`](docs/API.md#templategetmissingplaceholdernamestext-values-options) | Returns the placeholder names missing from the supplied values. | **`string[]`**<br><br>A fresh array of unique placeholder names absent from the supplied own enumerable properties, in first-occurrence order. |

**Named helper aliases**

| API | Description | Returns |
| --- | --- | --- |
| [`render(text?, values?, options?)`](docs/API.md#templaterendertext-values-options) | Renders a template once using supplied values. Alias of `template.render`. | **`string \| unknown[]`**<br><br>The rendered string, or a fresh raw-fragment array when `returnAsFragments` is `true`. |
| [`getPlaceholderNames(text?, options?)`](docs/API.md#templategetplaceholdernamestext-options) | Returns the unique placeholder names used by a template. Alias of `template.getPlaceholderNames`. | **`string[]`**<br><br>A fresh array of unique, trimmed placeholder names in first-occurrence order. |
| [`getMissingPlaceholderNames(text?, values?, options?)`](docs/API.md#templategetmissingplaceholdernamestext-values-options) | Returns the placeholder names missing from the supplied values. Alias of `template.getMissingPlaceholderNames`. | **`string[]`**<br><br>A fresh array of unique placeholder names absent from the supplied own enumerable properties, in first-occurrence order. |

**Returned renderer**

| API | Description | Returns |
| --- | --- | --- |
| [`renderer(values?)`](docs/API.md#renderervalues) | Renders the compiled template using supplied values. | **`string \| unknown[]`**<br><br>The rendered string, or a fresh raw-fragment array when compiled with `returnAsFragments: true`. |

## Behaviour

Only own enumerable string-named properties supply values. Each distinct name is
read once per render; repeated object values can still be converted more than once.
Names are literal and case-sensitive. There is no expression evaluation, dotted-path
lookup, recursive substitution or global template cache.

Missing values become empty text by default. Use `missing: "preserve"` for previews
or `missing: "throw"` to reject incomplete data. Re-render the original template
with current values for every preview. Explicit `null` and `undefined` properties
count as supplied values. Getters, proxy traps and conversion errors propagate.

Output is **not HTML-escaped or sanitised**. Use `textContent` for plain text;
untrusted values need context-specific protection before use in `innerHTML`.
Fragment mode preserves raw values and provides no automatic HTML safety.

See [Behaviour](docs/API.md#behaviour) for missing-value policies,
renderer semantics and error contracts.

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

Optional generic input types check renderer values, but do not parse template strings
or validate incoming data at runtime. CommonJS, default imports with `esModuleInterop`
and browser globals are supported. See [TypeScript](docs/API.md#typescript)
for typed values, fragment flags and declaration limits.

## Performance

Compile a template once and reuse its renderer:

<!-- prettier-ignore -->
```javascript
const greet = template("Hello ${name}!");
const first = greet({ name: "Michael" });  // => "Hello Michael!"
const second = greet({ name: "Ko" });      // => "Hello Ko!"
```

Under the default `missing: "empty"` policy, the compiler selects specialised string
renderers for common short messages and repeated single-name placeholders. Preserve and
throw policies select separate paths at compilation; default render loops do not dispatch
on the policy at each substitution. Own-enumerable lookup, one read per distinct name, getter order,
per-occurrence object conversion, errors, and fresh raw-fragment arrays retain the same
contract. General rendering remains linear in the referenced names and output fragments,
not in the number of unrelated properties supplied by the caller.

Workloads and byte-for-byte baseline implementations remain under `benchmarks/` for
repeatable local comparisons. Fast rendering can cost more compilation work and larger
bundles; measure the operations your application uses. Inspection returns a fresh names
array and skips the rendering plan, but still scans the complete input. One-shot rendering
and inspection deliberately do not cache templates.

See the [development guide](https://github.com/koyote130708/go-template-fn/blob/master/docs/project-development.md#benchmarks) for benchmark commands and output handling. Benchmark timings are not CI thresholds. Deterministic allocation tests protect selected
string fast paths and names-only inspection without claiming zero total allocation.
Raw fragment rendering always returns fresh arrays.

## Migration

Version 2.0.0 includes breaking validation and getter-order changes. Follow the
migration notes in [CHANGELOG.md](CHANGELOG.md) before upgrading from 1.x.

## Development

Use Node.js 22.16 or later for contributor commands. This is separate from
[consumer runtime support](#runtime-support).

```sh
npm ci
npm run docs
npm run build
npm test
```

Edit `scripts/README.template.md` for the overview and `scripts/API.template.md`
for the shared API summary and full reference, then run `npm run docs`.
`npm run test:docs` checks both generated files, links, public API coverage,
executable examples and TypeScript snippets. Both documents ship with the package.

Run `npm run verify` for the standard gate. It builds and packs one candidate,
then checks documentation, coverage, declarations, emitted TypeScript consumers,
build failures, artefacts, tooling, mutations and an isolated installation.
`verify:all` adds Chromium and the release audit against the same tarball. The
complete package uses the root layout; the build generates both UMD bundles and
their source map under `dist/`.

The coverage badge measures executable source-line coverage; the docs badge
measures checked public API reference coverage. Neither guarantees correctness
for every input. See the [development guide](https://github.com/koyote130708/go-template-fn/blob/master/docs/project-development.md)
for coverage scope, exact-runtime checks, build recovery, local package use,
browser setup, release procedures and benchmark commands.

## Further reading

- [Full API documentation](docs/API.md): parameters, return values, errors and examples for every public callable.
- [Development guide](https://github.com/koyote130708/go-template-fn/blob/master/docs/project-development.md): contributor setup, verification, build, release and benchmark procedures.
- [Changelog](CHANGELOG.md): release and migration notes.

## Licence

[MIT](LICENSE.md) © Michael Ko.
