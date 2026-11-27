# Changelog

## Unreleased

Planned version: 2.0.0. Changes below are relative to the published 1.1.0 release.

### Breaking changes

- Compilation rejects non-string text other than `null` and `undefined`, array or non-object
  options, empty/non-string delimiters and non-boolean fragment flags with `TypeError`.
  Convert intended text explicitly, pass an options object and use nonempty string delimiters.
  An explicit `undefined` option uses its default; `null` does not substitute for a default.
- [`missing`](docs/API.md#missing-value-policies) is now a recognised option. Remove unrelated values previously stored under
  that name, or choose `"empty"`, `"preserve"` or `"throw"`. The default remains `"empty"`.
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
- Compiled renderers expose [`placeholderNames`](docs/API.md#rendererplaceholdernames) and
  [`missingNames(values?)`](docs/API.md#renderermissingnamesvalues) using the names captured during compilation.
- `missing: "preserve"` retains each original marker; `missing: "throw"` reports the first
  absent name with [`ERR_TEMPLATE_MISSING_VALUE`](docs/API.md#missing-value-error) and [`placeholderName`](docs/API.md#missing-value-error). Supplied own enumerable
  `null` and `undefined` properties still count as present.
- TypeScript declarations cover renderer inputs, output modes, callbacks, unions and
  one-shot forwarding. TypeScript 4.3.5 is the supported minimum. Unresolved generic wrappers
  use [`ValueArguments<Values>`](docs/API.md#forward-generic-renderer-arguments) and matching callable assertions where necessary.
  Types do not parse templates or validate runtime data.
- The native named `render` import preserves the callable default export and attached function identity.
- The `go-template-fn/render` subpath supports callable CommonJS and default or named ES module imports.

### Changed

- Standardised the owned package licence and notices on MIT. Michael Ko's copyright and
  independent historical fixture notices are preserved.
- Published only runtime entries, declarations, browser bundles, their source map and consumer
  documentation. Development tests, coverage output and maintainer tooling are excluded.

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
  versioned browser bundle links and guidance for upgrading from 1.x.

### Earlier 2.0.0 candidates

Compile once with [`template`](docs/API.md#templatetext-options) to replace draft calls to
`getPlaceholderNames(text, options)` and `getMissingPlaceholderNames(text, values, options)`.
Read [`renderer.placeholderNames`](docs/API.md#rendererplaceholdernames) for the names and
call [`renderer.missingNames(values?)`](docs/API.md#renderermissingnamesvalues) for each set of sample values.
Pass delimiter settings when compiling. Update any imports from the removed draft helper subpaths.

## 1.1.0 — 2025-01-28

Added the [`returnAsFragments`](docs/API.md#compiler-parameters) option to return an array of raw fragments.

## 1.0.0 — 2022-10-23

Initial release.
