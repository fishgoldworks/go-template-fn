# Go Template

**Compile literal placeholders into reusable string or raw-fragment renderers.**

[![Source line coverage](https://img.shields.io/badge/coverage-100%25-brightgreen.svg)](#development)
[![Documentation](https://img.shields.io/badge/docs-100%25-brightgreen.svg)](docs/API.md)

- **Version:** [2.0.0](CHANGELOG.md)
- **Licence:** [MIT](LICENSE.md)

Compile a template once with the [default export](docs/API.md#templatetext-options), then call the [returned renderer](docs/API.md#renderervalues) with different values. Placeholders are literal property names, and output can be a string or a fresh array of raw fragments.

Use [`render`](docs/API.md#templaterendertext-values-options) for a single render. Read [`renderer.placeholderNames`](docs/API.md#rendererplaceholdernames) to list the compiled names and call [`renderer.missingNames(values?)`](docs/API.md#renderermissingnamesvalues) to find the names absent from your values.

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
| CommonJS | Node.js >=8.0.0 through the package root and helper subpaths. |
| ES modules | Native default and named imports work on Node.js 14.13.0 or later, or Node.js 12.20.0+ within 12.x. |
| Browser | Bundles use a webpack ES2015 wrapper and require a compatible host. |

Source uses ES5 syntax and built-ins, including `Object.create`, `Array.isArray`,
`String.prototype.trim` and `JSON.stringify`. No polyfills or runtime network access are required.
The library does not require `Symbol`, `BigInt`, `Proxy`, `Reflect`, collections, promises or `Intl`.
When the host supplies symbols, bigints or proxies, their native conversion and error behaviour
still applies; raw fragments preserve supplied values without conversion. See
[optional native capabilities](docs/API.md#optional-native-capabilities).

Fresh-load absence tests protect these API requirements; they do not establish historical-browser
compatibility. Browser bundles still require ES2015 syntax support, and the release checks exercise Chromium, Firefox and WebKit.

## Usage

### ES modules

Choose a local name for the default import. Here, `compileTemplate` is the imported
compiler and `greet` holds the renderer it returns.

<!-- prettier-ignore -->
```javascript
import compileTemplate from "go-template-fn";

const greet = compileTemplate("Hello, ${name}!");
greet({ name: "Guest" });                      // => "Hello, Guest!"
```

For a single render, import [`render`](docs/API.md#templaterendertext-values-options).

<!-- prettier-ignore -->
```javascript
import { render } from "go-template-fn";

render("Hello ${name}", { name: "Visitor" });  // => "Hello Visitor"
```

The package also supplies `.render` on the compiler function. If you import the compiler
as `compileTemplate`, call that helper as `compileTemplate.render(...)`.
Reassigning the property leaves the named and subpath imports bound to the original helper.

### CommonJS

<!-- prettier-ignore -->
```javascript
const template = require("go-template-fn");

const greet = template("Hello, ${name}!");
greet({ name: "Guest" });                      // => "Hello, Guest!"
greet({ name: "Reader" });                     // => "Hello, Reader!"

const values = { name: "Visitor" };
template.render("Hello, ${name}!", values);    // => "Hello, Visitor!"
```

### Function subpaths

Import [`render`](docs/API.md#templaterendertext-values-options) directly when you only need one-shot rendering.

<!-- prettier-ignore -->
```javascript
import render from "go-template-fn/render";

render("Hello ${name}", { name: "Visitor" });  // => "Hello Visitor"
```

The subpath also supports a named ES module import and returns the callable function
through CommonJS `require`.

### Browser

Load the versioned browser bundle from jsDelivr:

- [Minified bundle](https://cdn.jsdelivr.net/npm/go-template-fn@2.0.0/dist/go-template-fn.min.js)
- [Readable bundle](https://cdn.jsdelivr.net/npm/go-template-fn@2.0.0/dist/go-template-fn.js)

```html
<p id="greeting"></p>
<script src="https://cdn.jsdelivr.net/npm/go-template-fn@2.0.0/dist/go-template-fn.min.js"></script>
<script>
  const greet = template('Hello, ${name}!');
  const output = document.querySelector('#greeting');
  output.textContent = greet({ name: 'Guest' });
  output.textContent; // => "Hello, Guest!"
</script>
```

The UMD bundle exposes [`template`](docs/API.md#templatetext-options) as a browser global. Both distribution files also
support CommonJS and AMD hosts. The browser bundles retain webpack's existing ES2015
wrapper syntax. Source and bundles require no network access at runtime.

## API summary

See the **[full API documentation](docs/API.md)** for parameters, return values, errors and examples.

[Package exports](#package-exports) · [Compiled renderer](#compiled-renderer)

### Package exports

| API | Description | Returns |
| --- | --- | --- |
| [`template(text?, options?)`](docs/API.md#templatetext-options) | **Default export.** Compiles a template into a reusable renderer. `template` is the local name used here for the imported function. | **`Function`** — `(values?) => string \| unknown[]`<br><br>A reusable [`renderer`](docs/API.md#renderervalues). When called, it returns a string by default or a fresh raw-fragment array when compiled with [`returnAsFragments`](docs/API.md#compiler-parameters) set to `true`. |
| [`render(text?, values?, options?)`](docs/API.md#templaterendertext-values-options) | **Named export.** Renders a template once. The package also makes it available as the `.render` property of the default export, for example `template.render(...)`. | **`string \| unknown[]`**<br><br>The rendered string, or a fresh raw-fragment array when compiled with [`returnAsFragments`](docs/API.md#compiler-parameters) set to `true`. |

### Compiled renderer

| API | Description | Returns |
| --- | --- | --- |
| [`renderer(values?)`](docs/API.md#renderervalues) | Calls a function returned by the compiler. `renderer` stands for a variable you assign that function to, such as `greet`. | **`string \| unknown[]`**<br><br>The rendered string, or a fresh raw-fragment array when compiled with `returnAsFragments: true`. |
| [`renderer.placeholderNames`](docs/API.md#rendererplaceholdernames) | Lists the unique placeholder names in the compiled template. | **`readonly string[]`**<br><br>A snapshot in first-occurrence order. |
| [`renderer.missingNames(values?)`](docs/API.md#renderermissingnamesvalues) | Lists the compiled placeholder names absent from the supplied values. | **`string[]`**<br><br>A fresh array of missing names in first-occurrence order. |

## Behaviour

### Supply values

Only own enumerable string-named properties supply values. Each distinct name is
read once per render; repeated object values can still be converted more than once.
Names are literal and case-sensitive. There is no expression evaluation, dotted-path
lookup, recursive substitution or global template cache.

### Choose a missing-value policy

Missing values become empty text by default. Use `missing: "preserve"` for previews
or `missing: "throw"` to reject incomplete data. Re-render the original template
with current values for every preview. Explicit `null` and `undefined` properties
count as supplied values. Getters, proxy traps and conversion errors propagate.

### Render text safely

Output is **not HTML-escaped or sanitised**. Use `textContent` for plain text;
untrusted values need context-specific protection before use in `innerHTML`.
Fragment mode preserves raw values and provides no automatic HTML safety.

See [Behaviour](docs/API.md#behaviour) for missing-value policies,
renderer semantics and error contracts.

## TypeScript

TypeScript declarations are included; no separate `@types` package is required.
Literal fragment flags narrow the renderer's return type:

```typescript
import template = require('go-template-fn');

const text: string = template('${name}')({ name: 'Guest' });
const fragments: unknown[] = template('${name}', {
  returnAsFragments: true
})({ name: 'Guest' });

const options: template.Options = { returnAsFragments: Math.random() > 0.5 };
const result: string | unknown[] = template('${name}', options)({ name: 'Guest' });
```

Optional generic input types check renderer values, but do not parse template strings
or validate incoming data at runtime. CommonJS, default and named ES module imports,
helper subpaths and browser globals are supported. TypeScript 4.3.5 or later is required;
use Node16/NodeNext or Bundler resolution on compilers that support those modes, or legacy
Node resolution with `esModuleInterop` for default imports. See [TypeScript](docs/API.md#typescript)
for typed values, fragment flags and declaration limits, and the
[compiler matrix](https://github.com/fishgoldworks/go-template-fn/blob/master/CONTRIBUTING.md#typescript-compatibility)
for tested versions.

## Performance

Compile a template once and reuse its renderer:

<!-- prettier-ignore -->
```javascript
const status = template("Status: ${state}");
const first = status({ state: "Ready" });    // => "Status: Ready"
const second = status({ state: "Paused" });  // => "Status: Paused"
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
bundles; measure the operations your application uses. Inspection reuses the compiled names. Reading them creates a snapshot, and each missing-name check examines the supplied values. One-shot rendering compiles on every call without retaining inspection metadata.

See the [development guide](https://github.com/fishgoldworks/go-template-fn/blob/master/CONTRIBUTING.md#benchmarks) for benchmark commands and output handling. Benchmark timings are not CI thresholds. Deterministic allocation tests protect selected string paths and inspection without claiming zero total allocation.

## Migration

Version 2.0.0 includes breaking validation and getter-order changes. Follow the
migration notes in [CHANGELOG.md](CHANGELOG.md) before upgrading from 1.x.

## Development

Development uses npm and Node.js 22.16 or later, with TypeScript 5.8.3 pinned for contributor commands. This is separate from
[consumer runtime support](#runtime-support).

```sh
npm ci
npm run build
npm test
```

Edit `scripts/README.template.md` and `scripts/API.template.md`. `npm run build`
regenerates `README.md` and `docs/API.md`, then assembles the consumer package under
`package/`, including the browser bundles in `package/dist/`. Use `npm run docs`
for documentation-only updates.
`npm run test:docs` checks both generated files, links, public API coverage,
executable examples and TypeScript snippets. Both documents ship with the package.

`npm run verify` builds and packs one candidate, then checks lint, formatting,
generated documentation, source coverage, declarations, emitted TypeScript consumers,
build recovery, artefacts, tooling, mutations, package contents and installed consumers.
`npm run verify:all` adds Chromium, Firefox, WebKit and the release audit against
the same archive, including the browser bundles and README example.

The coverage badge measures executable source-line coverage. The documentation badge
measures public API reference coverage. Neither badge guarantees correctness
for every input. See the [development guide](https://github.com/fishgoldworks/go-template-fn/blob/master/CONTRIBUTING.md)
for coverage scope, exact-runtime checks, build recovery, local package use,
browser setup, release procedures and benchmark commands.

## Further reading

- [Full API documentation](docs/API.md): parameters, return values, errors and examples for every public callable.
- [Development guide](https://github.com/fishgoldworks/go-template-fn/blob/master/CONTRIBUTING.md): contributor setup, verification, build, release and benchmark procedures.
- [Changelog](CHANGELOG.md): release and migration notes.

## Licence

Licensed under the [MIT licence](LICENSE.md).
