# Library development

[← Back to README](README.md)

This guide owns contributor and release procedures and records repository-specific tooling choices. The
[engineering practices](../engineering-playbook/standards/core/engineering-practices.md),
[validation](../engineering-playbook/standards/testing/validation.md) and
[documentation maintenance](../engineering-playbook/standards/documentation/maintenance.md)
standards are consulted as references; the playbook is not an installed dependency.
The [package manifest](package.json) owns command composition and exact dependency pins.

Use Node.js 22.16.0 or later within 22.x, or Node.js 24 or later, for contributor commands. CI reads the primary contributor pin from [`.nvmrc`](.nvmrc) and separately checks the 22.16.0 floor. Install dependencies with `npm ci`, then run `npm run verify` for the complete non-browser gate. The package has no runtime dependencies. Source retains ES5 syntax and browser bundles retain their ES2015 Webpack wrapper.

## Native capability inventory

The runtime inventory below covers `src/template.js`, the forwarding `index.js`, and the
readable/minified UMD output. Contributor tooling has its own modern Node baseline.

| Capability                                                                                                       | Runtime use and absence contract                                                                                                                                                 |
| ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Object.prototype.propertyIsEnumerable`, `Function.prototype.call`                                               | Required. Captured property predicate at module initialisation; own enumerable lookup during rendering and missing-name inspection.                                              |
| `Object.create`                                                                                                  | Required ES5 API. Null-prototype placeholder index in the shared scanner; no `Map` or `Set` bookkeeping.                                                                         |
| `Object.defineProperty`                                                                                          | Required ES5 API. Captures stable package helper bindings and attaches read-only inspection properties to compiled renderers.                                                    |
| `Array`, `Array.isArray`, array `push`, `slice`, `join`                                                          | Required. Option validation, parser storage, inspection snapshots, fresh fragments and string conversion.                                                                        |
| String `indexOf`, `substring`, `trim`, `concat`                                                                  | Required. Literal parsing and rendering.                                                                                                                                         |
| `Error`, `TypeError`, `JSON.stringify`                                                                           | Required. Validation and structured missing-value errors; JSON quotes the missing name.                                                                                          |
| `Symbol`, `BigInt`, `Proxy` and their members                                                                    | Not accessed. Type strings and native property/coercion operations support values the caller already has; constructor absence must not change those values or fragment identity. |
| `Reflect`, `Map`, `Set`, `WeakMap`, `WeakSet`, `Promise`, `Intl`; `Array.from`, `Object.assign`, `Object.hasOwn` | Not used by any runtime path. Their absence must not change any public operation.                                                                                                |
| `module`, `exports`, AMD `define`                                                                                | Loader-specific globals. The UMD wrapper checks them before selecting a loader; its global branch uses `this`, with no `window`, `self` or `globalThis` requirement.             |
| DOM APIs, including `document.all`                                                                               | Not accessed by the library. Caller-supplied HTMLDDA values retain the separately tested browser semantics.                                                                      |

No optional native operation needs an internal fallback or a new unsupported-operation error:
the library has no native-type constructors or conditional converters. Keep ordinary JavaScript
coercion, error identity and skipped raw-fragment conversions intact if optimising these paths.
Do not reinterpret required ES5 APIs as optional, or introduce modern APIs during refactoring
without reviewing the complete runtime and generated output.

`test/helpers/native-capabilities.js` owns the shared present/absent behaviour contract.
`test/optional-capabilities.test.js` removes constructors and members independently and in
combinations before fresh source/root/function-subpath/UMD loading. It checks CommonJS, AMD, exports-only and
global/worker branches, real CommonJS processes, public helpers, error identity, getter/conversion
order and raw-value identity. Deliberate eager/deferred dependency mutations prove that
these checks can fail; the audited original runtime already passed the absence scenarios.

Normal tests and `test:artifacts` include this suite. `test:package` repeats it against the
installed candidate, selects the real CommonJS runtime through `TEMPLATE_RUNTIME_NODE`, and
evaluates an absence-setup dependency before native ESM default/named imports on
`TEMPLATE_ESM_NODE`. Setup rejects already-evaluated package modules. It follows host
linking because older Node ESM lexers themselves require `Set`; removing host-loader
capabilities before linking exercises Node's loader. The installed checks cover the focused
render entry and verify its identity with the root helper. `test:browser` runs the same
absence profiles on fresh Chromium, Firefox and WebKit pages for source and both bundles.
These checks flow through `verify`, `verify:all`, the source packing workflow and `verify:release`.

A missing `Symbol` member is simulated with a callable facade when the native descriptor
cannot be deleted. Native values are captured before removal to represent caller-owned
values from another realm or earlier in execution. This tests capability isolation, not
historical syntax, module resolution or a complete browser matrix. Run real supported-runtime
consumers separately; simulated absence alone makes no historical-browser claim.

## Tool ownership

- Webpack's JavaScript API builds the established UMD wrapper and loader behaviour. Its
  CLI is unnecessary and is not installed. The working bundler avoids a second custom
  module parser solely to match the reference library.
- Terser performs compression and mangling using the shared reference version. Comparison
  and `typeof` folding are disabled for the browser `document.all` object. Property mangling
  and pure-getter assumptions are disabled, and function names are retained. Build-failure
  fixtures and real browsers exercise the resulting artefacts.
  Consumer minifiers must also preserve the strict checks needed for `document.all`.
  Both browser bundles ship with source maps. Terser composes Webpack's map so the
  minified bundle maps back to the original source. The [artefact contract](scripts/artifact-contract.js)
  checks map references, mapping positions, embedded source, meaningful compression and complete licence notices.
- TypeScript checks strict Node16, browser-global and exact-optional configurations;
  installed-package TypeScript consumers are compiled and executed.
- markdown-it renders the optional `docs:html` output from `docs/API.md`, preserving
  the checked reference links, parameter tables and executable examples.
- Python Playwright is a separate optional developer installation, pinned in
  `test/browser/requirements.txt`; all three browser engines are required by full release checks.

The optional HTML generator renders the canonical full API reference with pinned
markdown-it. It has no watcher, server or Vue compiler dependency. HTML is generated
only from maintained local Markdown. The live release audit rejects high/critical
findings across development and runtime dependencies. It explicitly includes development,
optional and peer dependencies so production or local npm omission settings cannot narrow
that release check.

## Package layout and compatibility

The development root is private. [The package layout generator](scripts/package-layout.js)
owns consumer metadata, export and declaration routing, the publication allowlist and the
consumer Node.js requirement. The complete build regenerates the maintained documentation
and assembles a self-contained `package/`, including runtime source, declarations, root and
helper entry points, browser bundles and consumer documents. Keep consumer-only fields out
of the development manifest; generated consumer files are never edited by hand.

The root compiler remains callable in CommonJS and is the default ES module export.
Its `render` property is read-only. The `go-template-fn/template` and `go-template-fn/render`
subpaths return callable functions in CommonJS and supply default and named ES module
exports. The generated root ES module and focused entry points share the function
identities captured by the runtime.

The explicit `files` allowlist and installed-tarball inventory checks guard the generated
layout. Installed-package checks compare every non-manifest payload file byte-for-byte
with the generated consumer package before executing consumers. The npm-normalised manifest is checked
semantically across all authored fields, including module routing and lifecycle scripts. Only
known npm installation bookkeeping may be added; candidate hooks remain disabled during installation.
A digest alone does not establish checkout freshness. A candidate from a
different checkout must be checked against its matching source, not silently substituted.
The packing-safe content regressions run under `npm run test:tooling` and do not create
packages. A passing content check does not replace the normal build/release gate.
`package/` is ignored generated output. Packing explicitly targets that directory;
tests, scripts, benchmarks, maintainer docs and release artefacts are excluded from npm.

CommonJS consumers target Node.js 8.0.0 and newer; native default/named ESM imports target
Node.js 14.13.0 and newer, or Node.js 12.20.0+ within 12.x. Development tools require Node.js 22.16.0 or later within 22.x, or Node.js 24 or later. The alternate
runtime variables `TEMPLATE_RUNTIME_NODE` and `TEMPLATE_ESM_NODE` select executables for
installed-package compatibility checks. Use the declared minimum versions, including
minor/patch versions, and pass the same tarball to each check.

Run `test:package` with both variables unset for the development runtime. Repeat using
the alternate executables; for example, in PowerShell with paths adapted to your machine:

```powershell
$env:TEMPLATE_RUNTIME_NODE = 'C:\runtimes\node-v8.0.0\node.exe'
$env:TEMPLATE_ESM_NODE = 'C:\runtimes\node-v14.13.0\node.exe'
npm run test:package -- --tarball artifacts/go-template-fn-2.0.0.tgz
```

The selected runtimes also execute their emitted TypeScript consumers; compilation uses
the development runtime. The variables select replacement runtimes for installed checks,
so keep the successful default-runtime check as well. `PYTHON` selects the interpreter for
installed-package browser checks; the direct `test:browser` command uses `python` on `PATH`.
`CHROME_BIN` selects a Chromium executable for either mode. Installed browser checks set
`TEMPLATE_PACKAGE_ROOT` internally to the isolated installation.

## Commands and generated output

`pack:package` builds once and packs once into ignored `artifacts/`, recording the SHA-256
digest. `test:package -- --tarball PATH` consumes exactly that file without rebuilding or
repacking; omission uses `artifacts/go-template-fn-<version>.tgz`. A missing input fails.
The adjacent `<tarball>.sha256` file identifies the verified bytes and is checked when present.
Install the absolute tarball path in a separate project to try the prepared version locally.

`verify` creates one tarball, runs the checks that do not pack through `verify:checks`, and
checks the installed package. `verify:all` adds Chromium, Firefox, WebKit and the audit using that same file.
`verify:candidate -- --tarball PATH` repeats those installed-package release checks without
creating another package. `test:browser` remains a generated-package diagnostic.
Both `verify` and `verify:all` accept `-- --tarball PATH` to reuse an existing package. They
still run source checks and expect current build output, but do not build or pack it again.

The clean `verify:release` workflow builds and runs `verify:checks` before packing `package/`,
so validation does not recursively pack. The generated consumer manifest has no
development lifecycle hooks. Root `prepack` and `prepublishOnly` reject attempts to pack
or publish the private development root; use `npm run pack:package` for a candidate.
Run the stronger `verify:release` in a disposable checkout: `npm ci` replaces dependencies,
then the workflow builds, runs `verify:checks` and packs `package/` once. A second build
checks reproducibility before the original tarball is tested. These source gates run
explicitly without relying on consumer lifecycle hooks. No command publishes. Success retains
the original tarball and digest under `artifacts/`; temporary
consumer and packing directories are cleaned. Keep the retained files for manual review
and any later authorised release.

Both packing and clean-release retention prepare the tarball and checksum in a unique
sibling `.retain-*` directory before replacing existing files. An ordinary installation
failure restores the previous files. If rollback also fails, the error reports the
retained recovery directory and both failures; recover previous output before deleting it.
Existing candidate and sidecar destinations must be regular files, not directories or
symlinks. This is recoverable single-writer file replacement, not a concurrent-writer lock
or crash-atomic multi-file commit. Do not run candidate-writing commands concurrently at
the same destination.

Runtime tests cover source, package and bundle entries, generated parser/API comparisons, allocation checks and nontermination regressions. Independent reference models, bounded exhaustive inputs and fixed random seeds make generated cases reproducible.

Runtime tests live in `test/`; build/package/docs tooling tests live in `scripts/` with
explicit owning commands. This is a local exception to the family's `test/tooling`,
`test/docs` and `test/package` directory convention. The existing workflow fixtures copy
and execute scripts with their current relative paths. Keeping these suites beside
their owners preserves that setup and avoids a layout migration during the staged review.
Installed-consumer fixtures retain `test/consumer` for the same reason. The explicit
`test:build`, `test:docs`, `test:tooling` and `test:release` lists include every maintained
tooling suite, and `verify:checks` runs all four commands. Reassess the exception during
final integration and when changing fixture assembly or test discovery.

The build lifecycle checks in `scripts/test-build-lifecycle.js`
use compiler/minifier stand-ins to test shutdown ordering and failure propagation; they
can run with `node --test scripts/test-build-lifecycle.js` before installing dependencies.
They do not verify real compilation or replace `npm run test:build` and `npm run build`.
Release workflow and retention fault tests use controlled npm boundaries and real
filesystem operations. The additional real npm configuration probes can be run separately
with `node --test scripts/test-npm-config.js`. They use disposable projects
and a synthetic local audit server; they are not a live audit of the dependency lockfile.
They run through `test:release` in `verify:checks`. Their inner packs use disposable
fixtures and disable lifecycle scripts, so they cannot recursively invoke verification.
Independent test subprocesses discard Node's private `NODE_TEST_CONTEXT` marker from a
copied environment, including every spelling of its case-insensitive name on Windows. They retain other inherited settings and explicit environment overrides;
the parent process is not changed. This prevents a nested `node --test` invocation from
silently skipping its files. The runtime and mutation runners use the same rule, and the
shared command boundary also covers npm-launched gates and installed documentation tests.
The packing-safe `scripts/test-runner-workflow.js` regressions exercise real child tests,
assertion failures, selection flags and environment preservation. Quality workflow fixtures
reuse the maintained npm resolver and also run with `node --test scripts/test-quality-workflow.js`.
Additional installed-documentation probes run with `test:release`, or directly with
`node --test scripts/test-installed-docs.js`. They pack diagnostic fixtures with
lifecycle scripts disabled and execute the real installed documentation checks.
Coverage reuses the runtime runner and separately enforces 100%
source lines, branches and functions for maintained JavaScript modules under `src/`
and `index.js`; tests, tools and generated bundles are outside that denominator.
The coverage inventory additionally rejects an unloaded source module even when Node
reports 100% for its loaded files. It includes nested `.js`, `.cjs` and `.mjs` modules,
and excludes only `temp` and `.tmp` experiment directories inside `src/`.
Native ESM, browser-global types, generated API
comparisons, mutation and allocation checks remain library-specific requirements.

Always run the complete build; there are no public partial bundle/minify modes. A unique
sibling staging directory contains new output until validation succeeds. The build validates CommonJS, global, Worker-global, AMD and exports-only loading before replacing `package/`. Failed preparation preserves previous output; replacement failures attempt rollback and report any retained backup. Never delete a
reported recovery directory until its previous distribution is recovered. CI rebuilds and
rejects generated documentation drift and checks distribution freshness.

`docs/api/` is optional generated HTML; edit `scripts/API.template.md` and regenerate
with `npm run docs:html`.
Edit `scripts/README.template.md` for consumer prose, then run `npm run docs` for
documentation-only updates or `npm run build` to refresh the complete consumer package.
Documentation directives are interpreted only outside top-level backtick or tilde fenced
code blocks. Fenced examples keep literal tokens such as `{{NAME}}` and `{{VERSION}}`;
those tokens are template data, not generator metadata. Documentation link checks likewise
ignore link-looking strings inside fenced examples, while executable example checks still
validate their results. Keep the real `{{API_SUMMARY}}` insertion outside those blocks.
The generator compares live public exports with reference sections. The JavaScript/HTML
result checker and TypeScript snippet checker share `scripts/documentation-code-blocks.js`,
which uses the existing markdown-it parser to recognise fenced examples, including tildes,
longer markers, indentation and info text. Fence lookalikes inside a literal Markdown block
or an HTML comment remain data. The example test asserts `// => result` and `// => throws ErrorType` comments;
TypeScript snippets compile against the selected checkout or installed declarations.
Regressions in `scripts/test-docs.js` exercise both checks with invalid examples and valid
controls, and run through the existing `test:docs` and verification commands. Keep related result comments aligned;
Prettier formats maintained Markdown and templates; generated `README.md` and `docs/API.md` are excluded through [.prettierignore](.prettierignore). Scoped `<!-- prettier-ignore -->` comments protect aligned example blocks while executable documentation checks validate them.

The canonical `scripts/lib/check-library-readme.cjs` copy enforces shared README
structure for both generated and installed documents. `npm run test:docs` also checks
the canonical template, root contributor guide and agent links. Keep the checker byte-for-byte
aligned with `Instructions/check-library-readme.cjs` in the shared Projects workspace.
When that workspace file is available, the documentation suite uses it to reject a stale
local checker copy. Standalone checkouts use the maintained local copy.

The README coverage badge reflects `npm run coverage` executable source lines, excluding
tests, tools and generated bundles. Coverage exclusions are scoped beneath `src/`, so a
checkout located under an external `temp` or `.tmp` directory still measures its runtime
while local source experiments remain excluded. Keep its static value in sync with the enforced result.
The documentation badge is generated from checked reference sections for public functions, attached methods and exported constants. The generated `README.md` and `docs/API.md` both ship; checks validate their local files and fragments, execute source and installed examples, and compile their TypeScript snippets. Neither
measure establishes complete correctness or exhaustive behavioural/example coverage.

## Real-browser checks

Install the optional browser test tools to run the required release browser check:

```sh
python -m pip install -r test/browser/requirements.txt
python -m playwright install chromium firefox webkit
npm run verify:all
```

Alternatively, set `CHROME_BIN` to an installed Chromium/Chrome executable. `verify:all`
checks the same packed bytes in Chromium, Firefox and WebKit and runs the audit gate. To repeat only installed
package checks, including all three browser engines, without creating another package:

```sh
npm run test:package -- --tarball artifacts/go-template-fn-2.0.0.tgz --browser
```

Set `PYTHON` to the Python executable containing Playwright when installed-package checks
need a different interpreter. The direct `test:browser` command uses `python` on `PATH`.

`npm run test:browser` is a source-checkout diagnostic. Browser checks exercise the source
and both bundles, including real `document.all` rejection as text or options and its
preserved identity as a supplied value. Both bundles also exercise CommonJS, AMD and exports-only
loading in real engines. The packaged README example runs with only its exact-version CDN
URLs routed to the installed candidate. Script errors, unexpected requests and incorrect
output fail the check; negative controls prove those failures are detected. Missing browser
tooling fails the gate. Use `npm run test:browser -- --browser chromium` for a focused
diagnostic. The full installed release check always runs all three engines. These modern
engine runs do not establish historical-browser compatibility or a specific Safari/device version.

## Benchmarks

Workloads and byte-for-byte baseline implementations are under `benchmarks/`; command-line
runners are under `scripts/`. `benchmark`, `benchmark:api`, `benchmark:review` and
`benchmark:inspection` retain separate comparisons. Redirect fresh JSON and logs outside
the repository. `BENCH_REVERSE=1` reverses process order; rendering benchmarks accept
`BENCH_ROUNDS` (at least 3) and `BENCH_MS` (positive).

Baseline fixtures preserve their historical licence notices and the accompanying full
LGPL text in `benchmarks/fixtures/LICENSE.md`. They are inputs
to reproducible comparisons, not published runtime code. Rendering fast paths trade extra
compilation work and code size for less repeated work. The historical inspection benchmark
compares standalone queries with compiling and inspecting once through the current API.
Timings vary with runtime and workload and are not CI thresholds. Allocation regressions
protect selected paths without claiming zero allocation.

Benchmark equivalence checks must reject different output before either timing worker starts;
`scripts/test-benchmark.js` exercises that boundary for rendering and both compiled inspection operations.
The retained fixtures describe historical implementations, not the current review checkpoint.
An identical-input/output check covers those benchmark workloads only, not the complete API.
Report raw samples and process order, keep neutral/slower cases, and use an identical-source
comparison to assess host noise before drawing conclusions from small timing differences.

Explicit array-copy/growth checks do not measure total allocation or retained heap. Compiled
renderers retain their template-derived strings and plan until the renderer is released;
raw-fragment arrays also retain supplied objects while the caller holds those arrays.
On engines using substring views, a small retained name/literal can keep a much larger input
string alive, including ignored marker text. This is a workload-dependent memory consideration,
not a reason to introduce an implicit cache or copy every string. Bound application-owned
renderer caches and template sizes when accepting large, externally supplied templates.
The optional `scripts/diagnose-retained-state.js` diagnostic records observed lifetimes
and post-GC heap deltas; run it with `node --expose-gc`. It is outside CI because collection
timing, backing-string storage and heap measurements are engine-dependent, not deterministic
allocation budgets. Add a library-file argument followed by `--snapshot` to inspect the
stress case's V8 string-parent edge; temporary heap snapshots are removed automatically.

`verify:candidate` consumes an already-built archive for installed browser and audit checks; it is a focused consumer check. Use `verify`, `verify:all`, or the stronger clean-install `verify:release` for complete verification. Their common lint and formatting baseline is owned by the packing-safe `verify:checks` route.

## Executable code quality

Run `npm run lint` and `npm run format:check`; `npm run format` applies the owned formatter configuration. Verification and CI run the read-only checks before the release gate. The [development manifest](package.json) and [lockfile](package-lock.json) own the ESLint, TypeScript ESLint, globals and Prettier versions; [ESLint configuration](eslint.config.mjs) and [Prettier configuration](.prettierrc.json) own their rules. The pinned tools support the documented contributor runtime; they do not change consumer compatibility.

The baseline checks maintained JavaScript, tooling and tests, with explicit module/host environments, and parses TypeScript declarations and consumer fixtures. Compiler checks remain responsible for declaration semantics. Intentional public `any` types, import-equals declarations, structural empty-object types and unused compiler-only bindings retain narrow TypeScript-scope exceptions: changing those contracts solely for lint would alter supported consumers or remove negative cases. JavaScript still checks undefined and unused bindings; caught error bindings remain allowed for old-runtime syntax compatibility. Review these scopes when the related contracts change.

Release status and useful review evidence are recorded in the [shared library tracker](../library-status.md).
Keep transient logs outside the library. Maintained diagnostics live under `scripts/` and
are linted and formatted; completed in-library review records are removed after their
useful summary has been recorded in the tracker.

Local experiments may use directories named `temp` or `.tmp` at any depth. Git, formatting,
linting, declaration-package copies and coverage exclude those directories. Runtime tests
use the explicit top-level `test/*.test.js` suite; the build uses explicit entries and npm
uses the consumer file allowlist. Keep maintained source and fixtures outside these reserved
directories, and do not import experiments into production. Cleanup preserves their contents.

Prettier formats maintained JavaScript/TypeScript, configuration, Markdown and documentation templates. [Formatter exclusions](.prettierignore) cover generated distributions and documents, dependency/coverage output, locked or vendored data and historical evidence. Scoped `<!-- prettier-ignore -->` comments preserve aligned result examples; canonical documentation generation and executable-example checks still validate their results. Generated files must still pass their artefact freshness checks. No playbook modules or configuration dependency are imported.

## TypeScript compatibility

TypeScript 4.3.5 preserves generic renderer arguments, optional values and one-shot forwarding. TypeScript 4.2 rejects valid generic forwarding and loses string-only return inference.

Run `npm run test:types -- --compiler /path/to/typescript/lib/tsc.js --package /path/to/installed/go-template-fn` to check an external compiler against a built or installed package. The default uses the pinned development compiler. The same inference and rejection fixtures are reused for the supported minimum (4.3.5), the pinned 5.8.3 compiler and TypeScript 6.0.3; CI checks the exact candidate tarball with all three. TypeScript 6 retains explicit `undefined` in optional parameter tuples, so fixtures describe that accepted input explicitly. Its deprecated global/legacy resolution modes remain intentional compatibility checks; only their deprecation diagnostic is acknowledged in that compiler. Legacy checks adapt fixture extensions and import syntax only where needed. Node16/NodeNext, Bundler and exact optional properties remain enabled in the configurations that support them.

The default type target is the generated `package/`; `--package` selects an exact installed
consumer package. Subpath fixtures check `template` and `render` with callable CommonJS imports,
default and named ES module imports, identity, overloads and invalid-input rejection. They
use ES5 without DOM declarations, strict indexed access and isolated modules; modern
compilers also use verbatim module syntax and Bundler resolution. Emitted consumers run
on `TEMPLATE_RUNTIME_NODE` and `TEMPLATE_ESM_NODE` when supplied. TypeScript 4.3 emits the
ES import syntax as CommonJS and tests both interop settings where supported.
The resolver fixtures exercise direct forwarding and check rejection of explicit object
receivers with `strictNullChecks` disabled.
`npm run test:types:runtime` repeats the executable portion with the same package and
compiler options, including the root import regressions.
