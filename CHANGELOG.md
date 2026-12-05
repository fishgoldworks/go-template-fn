# Changelog

## 2.0.1

- TypeScript now rejects `Function` and structurally compatible inputs to `findMissingNames`. If
  your data has those members, pass a separate object containing the placeholder values.

## 2.0.0

Changes below are relative to the published 1.1.0 release.

### Breaking changes

- The [browser global](README.md#browser) is now `goTemplateFn`. Call `goTemplateFn(...)` from a
  script tag, or declare `const template = goTemplateFn` inside a block or function to keep using
  `template(...)` locally. In an exports-only UMD host, replace `exports.template` with
  `exports.goTemplateFn`.
- Compilation rejects non-string text other than `null` and `undefined`, array or non-object
  options, and empty/non-string delimiters with `TypeError`.
  Convert intended text explicitly, pass an options object and use nonempty string delimiters.
  An explicit `undefined` option uses its default; `null` does not substitute for a default.
- Replace `returnAsFragments: true` with [`outputMode: "fragments"`](docs/API.md#compiler-parameters)
  and `returnAsFragments: false` with `outputMode: "string"` or omit the output mode.
  Passing the old option raises a `TypeError` that names its replacement.
- [`resolveMissing`](docs/API.md#resolve-missing-values) is now a recognised option.
  Remove unrelated values previously stored under that name. The default produces empty
  text in string mode and a `null` slot in fragment mode.
- [`requiredNames`](docs/API.md#require-placeholder-values) is now a recognised option.
  Remove unrelated values previously stored under that name. By default every placeholder is optional.
- Each distinct referenced property is read once in its first appearance order in the
  template, rather than input-object key order.
  Version 1.1.0 collected enumerable keys before reading values. Version 2.0.0 checks
  ownership and enumerability when each placeholder name is first resolved, so a getter
  that changes a later property can change whether it supplies a value.
  Remove dependencies on getter side effects, or prepare a plain values object before rendering.
- CommonJS consumers require Node.js 8.0.0 or newer. Native default and named ESM imports
  require Node.js 14.13.0 or newer, or Node.js 12.20.0+ within 12.x. Upgrade older runtimes
  before adopting this release. Contributor tools have a separate modern Node requirement.

### Added

- [`template.render(text, values, options)`](docs/API.md#templaterendertext-values-options) compiles and renders once without an implicit cache.
- Compiled renderers expose [`placeholderNames`](docs/API.md#rendererplaceholdernames) to list all
  compiled names and [`findMissingNames(values)`](docs/API.md#rendererfindmissingnamesvalues) to find
  missing names in a supplied values object.
- [`resolveMissing`](docs/API.md#resolve-missing-values) accepts a literal replacement
  string or a synchronous callback that receives the name and original marker of each
  absent optional occurrence.
- [`requiredNames`](docs/API.md#require-placeholder-values) accepts `"all"` or an array
  of exact compiled names. A missing required placeholder stops rendering when reached
  in template order and throws a fresh [`MissingValueError`](docs/API.md#missing-value-error)
  with `ERR_TEMPLATE_MISSING_VALUE` and `placeholderName`. Own enumerable `null` and
  `undefined` properties count as present.
- TypeScript declarations cover renderer inputs, output modes, callbacks, unions and
  one-shot forwarding. TypeScript 4.3.5 is the supported minimum. Unresolved generic wrappers
  use [`ValueArguments<Values>`](docs/API.md#forward-generic-renderer-arguments) and matching callable assertions where necessary.
  Types do not parse templates or validate runtime data.
- The `template` and `render` named exports share function identity with their subpaths.
  Each subpath supports callable CommonJS and default or named ES module imports.
  The `template` export also remains the callable package default.

### Changed

- Standardised the owned package licence and notices on MIT. Michael Ko's copyright and
  independent historical fixture notices are preserved.
- Limited the package to runtime entries, declarations, browser bundles and their source maps,
  the licence and consumer documentation. Development tests, coverage output and maintainer
  tooling are excluded.

### Fixed

- Filled every repeated placeholder, including numeric and special names, and preserved
  unfinished template tails without duplicating consumed text.
- Rejected invalid delimiters before scanning can hang; isolated placeholder bookkeeping
  from inherited properties and prototype names.
- Rejected browser `document.all` as template text or options while preserving its identity
  when supplied as a raw-fragment value.

### Performance

- Reduced allocation in common string renderers and constant templates while preserving
  per-occurrence object conversion, getter order, errors and fresh raw-fragment arrays.
  Inspection reuses the names captured during compilation. Workload-specific
  benchmarks remain available; these changes do not promise a universal speed improvement.

### Documentation

- Added a full API reference, executable examples, optional-native capability requirements,
  versioned browser bundle links and guidance for upgrading from 1.1.0.

## 1.1.0 — 2025-01-28

Added the `returnAsFragments` option to return an array of raw fragments.

## 1.0.0 — 2022-10-23

Initial release.
