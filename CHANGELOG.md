# Changelog

## Unreleased

Planned version: 2.0.0. These changes are prepared for manual review and have not been published by this update.
This entry consolidates the previously unreleased correctness fixes, API additions and
tooling work. Historical release entries below remain unchanged.

### Breaking changes

- TypeScript renderers use a single conditional unary signature to preserve concrete
  argument forwarding, contextual input types and callable renderer unions. Wrappers with
  an unresolved generic `Values` type should use `ValueArguments<Values>` and explicit
  output types instead of `Parameters`/`ReturnType`. Generic tuple forwarding, decorators
  and wrappers returning bound renderers require matching callable or renderer-type
  assertions. Generic optional-input renderers accept explicit `undefined`; omitting the
  argument requires the callable assertion. See the TypeScript examples in `docs/API.md`.
- Compilation now rejects non-string text other than `null` and `undefined`, array or
  non-object options, empty/non-string delimiters and non-boolean fragment flags with
  `TypeError`. Convert intended text explicitly before compiling, pass an options object
  and use nonempty string delimiters. An explicit `undefined` option uses its default;
  `null` does not substitute for a delimiter or fragment flag.
- `missing` is now a recognised option. Remove any unrelated value previously stored under
  that name, or choose `"empty"`, `"preserve"` or `"throw"`. The default remains `"empty"`;
  supplied own enumerable `null` and `undefined` values are still present.
- Each distinct referenced property is now read once, in its first appearance order in
  the template, instead of input-object key order. Unrelated getters are no longer read.
  Enumerability is checked at each lookup. Remove dependencies on getter side effects or
  create a plain values object before rendering when a fixed snapshot is required.
- CommonJS consumers require Node.js 8.0.0 or newer. Native default and named ESM imports
  require Node.js 14.13.0 or newer, or Node.js 12.20.0+ within 12.x. Development commands
  require Node.js 22.16 or newer.
  Upgrade older runtimes before using this version.
- Owned code is now MIT-licensed, with Michael Ko's existing copyright preserved.
  Independent notices and historical benchmark fixture licences remain intact.

### Added

- `template.render(text, values, options)` compiles and renders once without an implicit cache.
- `template.getPlaceholderNames(text, options)` returns unique names in first-use order.
- `template.getMissingPlaceholderNames(text, values, options)` checks own enumerable
  presence without invoking value getters. Proxy descriptor errors still propagate.
- `missing: "preserve"` retains each original marker; `missing: "throw"` reports the first
  absent name with `ERR_TEMPLATE_MISSING_VALUE` and `placeholderName`.
- Optional generic renderer and one-shot input types preserve output-mode overloads and
  permissive untyped calls. Explicit `undefined` defaults work with
  `exactOptionalPropertyTypes`. Types do not parse templates or validate runtime data.
- Statically detectable named helper exports support native Node ESM while preserving
  the callable CommonJS/default export and attached helper identities.

### Fixed

- Preserved string output when generic one-shot wrappers forward optional string-mode
  options with `exactOptionalPropertyTypes`. Allowed explicit `undefined` options in
  concrete and generic `OneShotArguments` tuples while retaining required-input and
  fragment-output checks.
- Preserved explicitly declared optional-input unions and unions with distinct generic
  renderer inputs, alongside generic callback support.
- Restored contextual parameter typing for optional/default custom renderers and concrete
  `Parameters` tuple forwarding across all renderer modes.
- Rejected package candidates whose authored metadata differs from the checkout, including
  browser routing, module/declaration mappings, dependency metadata and lifecycle scripts.
  Installation hooks remain disabled during verification.
- Removed inherited Node test-runner markers case-insensitively on Windows so nested
  validation executes tests instead of reporting success without running them.
- Restored the required lint and formatting gates while preserving archived review evidence.
- Populated all repeated placeholders, including numeric keys, and preserved unfinished
  template tails without duplicating consumed text.
- Rejected invalid delimiters before scanning can hang. Used a null-prototype index so
  special names and inherited properties cannot corrupt output.
- Rejected browser `document.all` as template text or options while preserving it as a
  supplied placeholder value.
- Shared one literal scanner between compilation and inspection. Inspection skips
  the rendering plan while keeping a names list and deduplication lookup; compiled renderers
  retain no inspection-only metadata.
- Reduced allocation in common string renderers, repeated primitive substitutions and
  constant templates. Preserved per-occurrence object conversion, own-enumerable lookup,
  exception propagation, raw identities and fresh fragment arrays.
- Added declarations, realistic usage examples, generated parser/API comparisons, mutation
  checks, allocation regressions and real-browser checks for the public contract.

### Development and release preparation

- Added fresh-load optional-native capability checks to runtime, artifact, installed-package
  and browser verification. Covered missing constructors and members, combinations, native
  coercion, skipped fragment conversions and error identity without raising runtime requirements.
- Documented required ES5 built-ins and optional-value behaviour. The existing runtime passed
  the new absence audit; no runtime fallback or semantic change was needed.

- Refreshed development dependencies, replaced UglifyJS with Terser and removed the unused
  Webpack CLI. Kept the optional HTML documentation generator. This development snapshot recorded two moderate development
  dependency findings through `documentation` and `vue-template-compiler`; no
  runtime dependencies were added.
- Built the complete distribution sequentially in a temporary staging directory. Preserved
  previous files on preparation failure and attempted rollback on replacement failure.
- Verified readable/minified bundles, compression, source maps, MIT notices and exact packed
  inventory. Tested the same identified tarball in isolated CommonJS, ESM, TypeScript and
  browser consumers; retained stronger clean-install and reproducibility checks.
- Generated README metadata, navigation and public API reference coverage. Executed result
  and exception examples and enforced line, branch and function coverage separately.
- Moved workloads to `benchmarks/` and command-line tooling to `scripts/`. Kept byte-for-byte
  baseline implementations; removed superseded review reports, completed plans, disposable
  verification logs and benchmark samples. Current commands and trade-offs live in the
  README and `docs/project-development.md`.

## 1.1.0

Existing uploaded version. Historical release notes were not supplied in the archive.

## 1.0.0

Initial release.
