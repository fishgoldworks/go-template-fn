# Go Template Function

**Render text templates with named placeholders, returning a string or an array of text and raw values.**

[![Source line coverage](https://img.shields.io/badge/coverage-100%25-brightgreen.svg)](#development)
[![Documentation](https://img.shields.io/badge/docs-100%25-brightgreen.svg)](docs/API.md)

- **Version:** [2.0.1](CHANGELOG.md)
- **Licence:** [MIT](LICENSE.md)

Use [`render()`](docs/API.md#templaterendertext-values-options) for a single result, or [`template()`](docs/API.md#templatetext-options) to compile once and [render with different values](docs/API.md#renderervalues). Placeholder names match property names literally.

Read [`renderer.placeholderNames`](docs/API.md#rendererplaceholdernames) to list the compiled names and call [`renderer.findMissingNames(values)`](docs/API.md#rendererfindmissingnamesvalues) to find which names are absent from a sample values object.

No runtime dependencies. TypeScript declarations included.

**[View full API documentation](docs/API.md)**

## Contents

- [Installation](#installation)
- [Usage](#usage)
- [Common tasks](#common-tasks)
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
| CommonJS | Node.js 8.0.0 or later, including the package root and function subpaths. |
| ES modules | Native default and named imports work on Node.js 14.13.0 or later, or Node.js 12.x from 12.20.0. |
| Browser | Bundles use a webpack wrapper that requires ES2015 syntax support. |

- **Native APIs.** Source uses ES5 syntax and built-ins, including `Object.create`, `Array.isArray`, `String.prototype.trim` and `JSON.stringify`. It runs without polyfills or network access.
- **Optional features.** The API works without `Symbol`, `BigInt`, `Proxy`, `Reflect`, collections, promises or `Intl`. When a host supplies symbols, bigints or proxies, their native conversion and error behaviour still applies. Raw fragments preserve supplied values without conversion. See [optional native capabilities](docs/API.md#optional-native-capabilities).
- **Browser checks.** Release checks exercise Chromium, Firefox and WebKit. Fresh-load tests verify capability requirements within the supported runtime range.

See [Development](#development) for contributor requirements.

## Usage

### ES modules

Import the [`template`](docs/API.md#templatetext-options) compiler and store its returned renderer in a variable such as `greet`.

<!-- prettier-ignore -->
```javascript
import { template } from "go-template-fn";

const greet = template("Hello, ${name}!");
greet({ name: "Guest" });                      // => "Hello, Guest!"
```

The default import, such as `import compileTemplate from "go-template-fn"`, gives you the same compiler.

### CommonJS

<!-- prettier-ignore -->
```javascript
const { template } = require("go-template-fn");

const greet = template("Hello, ${name}!");
greet({ name: "Guest" });                      // => "Hello, Guest!"
```

`require("go-template-fn")` also returns the callable compiler directly.

### Function subpaths

Import the [`template()`](docs/API.md#templatetext-options) compiler from its subpath.

<!-- prettier-ignore -->
```javascript
import template from "go-template-fn/template";

const greet = template("Hello, ${name}!");
greet({ name: "Guest" });                      // => "Hello, Guest!"
```

The `go-template-fn/template` and `go-template-fn/render` subpaths support default
and named ES module imports. CommonJS `require` returns the callable function
directly. Each subpath shares function identity with the root export.

### Browser

- [Minified bundle](https://cdn.jsdelivr.net/npm/go-template-fn@2.0.1/dist/go-template-fn.min.js)
- [Readable bundle](https://cdn.jsdelivr.net/npm/go-template-fn@2.0.1/dist/go-template-fn.js)

Both bundles expose the callable compiler [`goTemplateFn`](docs/API.md#templatetext-options) when loaded with a script tag.

```html
<p id="greeting"></p>
<script src="https://cdn.jsdelivr.net/npm/go-template-fn@2.0.1/dist/go-template-fn.min.js"></script>
<script>
  {
    const template = goTemplateFn;

    const greet = template('Hello, ${name}!');
    const greeting = greet({ name: 'Guest' }); // => "Hello, Guest!"
    document.querySelector('#greeting').textContent = greeting;
  }
</script>
```

Both bundles support CommonJS and AMD loaders and include source maps and licence notices.

The compiler also provides the [`render()`](docs/API.md#templaterendertext-values-options) helper. An exports-only UMD host receives the compiler as `exports.goTemplateFn`.

## Common tasks

<!-- prettier-ignore -->
| Task | API |
| --- | --- |
| [Render a template once](#render-a-template-once) | [`render()`](docs/API.md#templaterendertext-values-options) |
| [Compile once and render several records](#compile-once-and-render-several-records) | [`template()`](docs/API.md#templatetext-options), [`renderer(values?)`](docs/API.md#renderervalues) |
| [Require a value for every placeholder](#require-a-value-for-every-placeholder) | [`render()`](docs/API.md#templaterendertext-values-options), [`requiredNames`](docs/API.md#require-placeholder-values) |
| [Keep missing placeholders visible in a preview](#keep-missing-placeholders-visible-in-a-preview) | [`render()`](docs/API.md#templaterendertext-values-options), [`resolveMissing`](docs/API.md#resolve-missing-values) |

### Render a template once

Pass the template and its values to [`render`](docs/API.md#templaterendertext-values-options). Pass compilation options as the third argument when needed.

<!-- prettier-ignore -->
```javascript
import { render } from "go-template-fn";

render("Hello ${name}", { name: "Visitor" });  // => "Hello Visitor"
```

The compiler's read-only [`.render`](docs/API.md#templaterendertext-values-options) property gives you the same function as the named [`render`](docs/API.md#templaterendertext-values-options) export.

### Compile once and render several records

Call [`template()`](docs/API.md#templatetext-options) once for a shared format. Pass each record to the returned [renderer](docs/API.md#renderervalues).

<!-- prettier-ignore -->
```javascript
import { template } from "go-template-fn";

const renderStatus = template("Status: ${state}");
const jobs = [{ state: "Ready" }, { state: "Paused" }, { state: "Running" }];

jobs.map(job => renderStatus(job));  // => ["Status: Ready", "Status: Paused", "Status: Running"]
```

### Require a value for every placeholder

Set `requiredNames: "all"` to stop at the first absent placeholder. Pass an array
of names to require only those placeholders.

<!-- prettier-ignore -->
```javascript
import { render } from "go-template-fn";

render("Status: ${state}", {}, { requiredNames: "all" });  // => throws MissingValueError
```

### Keep missing placeholders visible in a preview

Return the original marker from the resolver. Use the original template again when more values arrive.

<!-- prettier-ignore -->
```javascript
import { render } from "go-template-fn";

const text = "${product} / ${price}";
render(text, { product: "Desk" }, { resolveMissing: (_name, marker) => marker });  // => "Desk / ${price}"
```

See [resolver examples](docs/API.md#resolve-missing-values) for fixed replacements and per-placeholder defaults.

## API summary

See the **[full API documentation](docs/API.md)** for parameters, return values, errors and examples.

[Package exports](#package-exports) · [Compiled renderer](#compiled-renderer)

### Package exports

| API | Description | Returns |
| --- | --- | --- |
| [`template(text?, options?)`](docs/API.md#templatetext-options) | **Default and named export.** Compiles a template into a reusable renderer. | **`Function`** — `(values?) => string \| unknown[]`<br><br>A reusable [`renderer`](docs/API.md#renderervalues). The result is a string by default or a fresh raw-fragment array with [`outputMode: "fragments"`](docs/API.md#compiler-parameters). |
| [`render(text?, values?, options?)`](docs/API.md#templaterendertext-values-options) | **Named export.** Renders a template once. The read-only [`.render`](docs/API.md#templaterendertext-values-options) property of the default export exposes the same helper, for example `template.render(...)`. | **`string \| unknown[]`**<br><br>The rendered string, or a fresh raw-fragment array with [`outputMode: "fragments"`](docs/API.md#compiler-parameters). |

### Compiled renderer

| API | Description | Returns |
| --- | --- | --- |
| [`renderer(values?)`](docs/API.md#renderervalues) | Calls a function returned by the compiler. `renderer` stands for a variable you assign that function to, such as `greet`. | **`string \| unknown[]`**<br><br>The rendered string, or a fresh raw-fragment array with `outputMode: "fragments"`. |
| [`renderer.placeholderNames`](docs/API.md#rendererplaceholdernames) | Lists the unique placeholder names in the compiled template. | **`readonly string[]`**<br><br>A snapshot in first-occurrence order. |
| [`renderer.findMissingNames(values)`](docs/API.md#rendererfindmissingnamesvalues) | Lists the compiled placeholder names absent from a supplied values object. | **`string[]`**<br><br>A fresh array of missing names in first-occurrence order. |

## Behaviour

### Supply values

Only own enumerable string-named properties supply values. Each distinct name is
read once per render; repeated object values can still be converted more than once.
Names are literal and case-sensitive. There is no expression evaluation, dotted-path
lookup, recursive substitution or global template cache.

### Resolve missing values

Absent optional values become empty text in string mode or `null` in fragment mode by
default. Set `resolveMissing` to a string for a fixed replacement or to a function
that receives the placeholder name and exact marker. Return the marker to preserve it
in a preview. An absent required placeholder throws [`MissingValueError`](docs/API.md#missing-value-error) when reached.
Own enumerable properties containing `null` or `undefined` count as supplied values.
Re-render the original template with current values for every preview. See the
[required names](docs/API.md#require-placeholder-values) and
[resolver examples](docs/API.md#resolve-missing-values).

### Render text safely

Output is **not HTML-escaped or sanitised**. Use `textContent` for plain text;
untrusted values need context-specific protection before use in `innerHTML`.
Fragment mode preserves raw values and provides no automatic HTML safety.

See [Behaviour](docs/API.md#behaviour) for missing-value resolution,
renderer semantics and error contracts.

## TypeScript

TypeScript declarations are included; no separate `@types` package is required.

Literal output modes narrow the renderer's return type. Optional generic input types check the values passed to the renderer. Template-string parsing and validation of incoming data happen at runtime.

Consumer declarations require TypeScript 4.3.5 or later and cover CommonJS, default and named ES module imports, focused imports and browser globals. Use Node16, NodeNext or Bundler resolution on compilers that support those modes. With legacy Node resolution, use `esModuleInterop` for default imports.

```typescript
import template = require('go-template-fn');

const text: string = template('${name}')({ name: 'Guest' });
const fragments: unknown[] = template('${name}', {
  outputMode: 'fragments'
})({ name: 'Guest' });

const options: template.Options = { outputMode: Math.random() > 0.5 ? 'fragments' : 'string' };
const result: string | unknown[] = template('${name}', options)({ name: 'Guest' });
```

See the [typing contracts and examples](docs/API.md#typescript) for typed values, output modes and declaration limits, and the [tested compiler versions](https://github.com/fishgoldworks/go-template-fn/blob/master/CONTRIBUTING.md#typescript-compatibility).

## Performance

For repeated rendering, [compile once and render several records](#compile-once-and-render-several-records).

With the default resolver behaviour, the compiler selects specialised string renderers
for common short messages and repeated single-name placeholders. It selects the rendering
path during compilation. During rendering, it checks referenced names and writes output
fragments. A function supplied as `resolveMissing` runs once per absent optional occurrence.

Fast rendering can cost more compilation work and larger
bundles; measure the operations your application uses. Inspection reuses the compiled names. Reading them creates a snapshot, and each missing-name check examines the supplied values. One-shot rendering compiles on every call without retaining inspection metadata.

The benchmark suite keeps its workloads and baseline implementations in `benchmarks/`. The [benchmark guide](https://github.com/fishgoldworks/go-template-fn/blob/master/CONTRIBUTING.md#benchmarks) covers measurement and interpretation. Separate allocation tests check selected string and inspection paths.

## Migration

These steps apply when upgrading from 1.1.0 to 2.0.0 or later.

- For [script-tag usage](#browser), call the [`goTemplateFn`](docs/API.md#templatetext-options) global directly or alias it locally with `const template = goTemplateFn`.
- Replace `exports.template` with `exports.goTemplateFn` in [exports-only UMD hosts](#browser).
- Replace `returnAsFragments: true` with [`outputMode: "fragments"`](docs/API.md#compiler-parameters). For `false`, use `outputMode: "string"` or omit the option.
- Convert text inputs to strings where needed. Use an options object and nonempty string delimiters. See [compiler validation](docs/API.md#templatetext-options).
- Remove any unrelated data stored under [`resolveMissing`](docs/API.md#resolve-missing-values) or [`requiredNames`](docs/API.md#require-placeholder-values). The compiler now recognises both options.
- If getters depend on key enumeration order, prepare a plain values object before rendering. The renderer now reads each referenced property once in first-occurrence order. See [renderer behaviour](docs/API.md#renderer-behaviour).
- Upgrade older Node.js environments to the [supported minimum](#runtime-support). CommonJS requires Node.js 8.0.0 or later. Native ESM requires Node.js 14.13.0 or later, or Node.js 12.20.0 and later within 12.x.

See the [2.0.0 breaking changes](CHANGELOG.md#breaking-changes) for details.

## Development

Use npm for development. Contributor tools require Node.js 22.16.0 or later within 22.x, or Node.js 24 or later. Contributor checks use TypeScript 5.8.3. See [Runtime support](#runtime-support) for consumer requirements.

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

Run the standard verification gate.

```sh
npm run verify
```

`npm run verify` builds and packs one candidate, then checks lint, formatting,
generated documentation, source coverage, declarations, emitted TypeScript consumers,
build recovery, artefacts, tooling, mutations, package contents and installed consumers.
`npm run verify:all` adds Chromium, Firefox, WebKit and the release audit against
the same archive, including the browser bundles and README example. Install the pinned browsers before running the full gate.

The coverage badge measures executable source-line coverage. The documentation badge measures public API reference coverage. Neither badge guarantees correctness for every input.

See the [development guide](https://github.com/fishgoldworks/go-template-fn/blob/master/CONTRIBUTING.md) for browser setup, exact-runtime selection, build recovery, release verification and benchmark commands.

## Further reading

- [Full API documentation](docs/API.md) covers signatures, parameters, return values, errors and examples.
- [Changelog](CHANGELOG.md) records release changes and migration notes.
- [Development guide](https://github.com/fishgoldworks/go-template-fn/blob/master/CONTRIBUTING.md) covers contributor setup, verification, releases and benchmarks.

## Licence

Licensed under the [MIT licence](LICENSE.md).
