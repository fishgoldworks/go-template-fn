# go-template-fn — current review and release handoff

**9 October 2026 · R01–R09 + I01 complete · version 2.0.0 · MIT · unpublished**

The library is ready for manual release review. Both findings in this progressive cycle are fixed and verified, and all exercised release gates pass. This final integration was a same-reviewer critical pass; it is not a newly independent audit or an authorisation to publish. [REVIEW-LEDGER.md](REVIEW-LEDGER.md) owns the detailed per-area evidence. The original 8 October handoff is preserved in the immutable pre-cleanup archive linked below; its hashes, blockers and publication statements do not describe the current checkout.

## Exact candidate and scope

| Item | Current identity |
| --- | --- |
| Working library | `S:/Documents/Work/fishgold/Projects/Libs/go-template-fn` |
| Git HEAD | `3614b7e90f4dd5d6808abccd3f78927b32c9c927`; this does not identify the pre-existing uncommitted tree. |
| Final npm candidate | `artifacts/go-template-fn-2.0.0.tgz` plus its adjacent SHA-256 sidecar. |
| Candidate SHA-256 | `8be0d5e2976d2e438cc830274e82559e463b7ba4481830ba31f21d5c6889f943` |
| Reviewed 9 October non-review tree | 110 files; `a4e0d8741860fcc6044ed51d25151d4a762cda03b2b6f40469468222039899b0`. |
| Progressive input tree | 109 files; `44c87267d3af4c8537ba68bccd4851bc44c357896e8eee9ec3d4815b9ae7ba66`. |
| R09 input tree | 110 files; `a314ae2203a198685703349e05ff481cb4bf8142eaa4460d99ff8e7da6afcdb6`. |
| Previous candidate | `b5cbcf1895971d32de5b90e9bab77d001b018a800e71cde56fc6b8b00b46f07c`; retained externally in the immutable R09 input snapshot. |
| Git index | SHA-256 `42816e72e6200ed502bea1beb18112f578c5758d010bdc3cde09fe42f3d5fa77`, unchanged throughout the cycle. |

These current tree hashes sort relative paths and hash UTF-8 records `path + NUL + fileSHA256 + LF`, excluding `.git`, `node_modules`, `reviews` and `artifacts`. The historical F01 manifest uses its separately documented algorithm; do not interchange them. Version, licence, lockfile/dependency pins, runtime and declaration support floors, and pre-existing changes were preserved. Nothing was staged, committed, tagged, pushed or published.

The final tarball contains exactly 11 regular files: package metadata, root forwarding entry, source, declarations, readable/minified bundles, source map, README, API reference, changelog and MIT licence. Compared with the previous tarball, **only the changelog payload changed**. The runtime, declarations and distribution files are byte-identical. The new archive was built and tested in isolation before the live archive/sidecar pair was replaced using the tested recovery mechanism.

## Findings and changes

| ID | Result and verification |
| --- | --- |
| GTF-PR-001, P2 | Fixed Markdown example discovery in R07. Regex extraction skipped valid tilde/long/indented JS/HTML/TypeScript fences and executed literal fence lookalikes. `scripts/documentation-code-blocks.js` now shares the existing markdown-it parser between JavaScript/HTML and TypeScript checks. Fifteen rejection/valid-use regressions fail against the original extractors and pass final code. Current contributor guidance documents the owner. |
| GTF-PR-002, P3 | Corrected the changelog's claim that inspection allocates only a names list. A direct scanner probe demonstrated its separate null-prototype lookup. The wording now describes avoiding the rendering plan without promising a sole allocation. The corrected changelog is in the verified final candidate. |
| Final cleanup | Replaced R07-prefixed sentinel identifiers in the maintained documentation tests with descriptive names; kept assertions and valid-use controls. No disposable file or temporary patch comment was left in the library or npm package. |
| Prior fixes retained | TS-C01/TS-C02 optional generic one-shot options/tuple fixes and the accepted renderer-union declaration tradeoff remain intact and verified by current type and installed-consumer checks. Earlier runtime, optional-capability, build, retention, runner and packaging fixes remain unchanged. |

No additional implementation defect was confirmed in this progressive cycle. There are no open/deferred confirmed findings. R01 security, R02 compilation, R03 rendering/state, R04 optional APIs, R05 declarations, R06 compatibility, R07 verification tools, R08 build/release and R09 documentation/performance are complete, with I01 integration complete. Limits below are explicit evidence boundaries, not claims that those environments passed.

The cycle changed six maintained paths: `CHANGELOG.md`, `docs/project-development.md`, `scripts/documentation-code-blocks.js`, `scripts/documentation-types.js`, `scripts/test-docs.js` and `test/readme-examples.test.js`; plus current review records and the retained candidate pair. The last R09/I01 step changed only the changelog, documentation-test labels, the two current review records and that pair. The existing root package layout remains intentional: one callable entry with attached helpers, no per-function export map. There are zero runtime dependencies and no dependency changes in this cycle.

## Verification performed

Windows x64; Node 24.20.0/npm 11.19.0, TypeScript 5.8.3, Python 3.13.3 controller and separately provisioned Python Playwright 1.57.0. Raw commands/executable paths, logs, pre-change snapshots, measurements and harness sources are in:

`C:/Users/koyot/AppData/Local/Temp/codex-gtf-final-20261009-zi7x5fay/`

- Actual `npm run verify:release` in a fresh dependency-free copy passed: `npm ci` installed 170 exact lockfile versions; lint, format, documentation, runtime coverage, types/emitted consumers, build/failure tests, artifacts, tooling and mutations passed. Normal lifecycle pack produced the candidate, a second build proved reproducibility, and installed Chromium/audit checks used those same bytes. Live audit reported **0 vulnerabilities**.
- **4,782 runtime tests passed. Coverage: 100% lines, 100% branches, 100% functions**, limited to `index.js` and `src/**/*.js`. **38/38** targeted mutations were detected. Public-reference coverage is **5/5 callable contracts**, not exhaustive example or input coverage.
- Documentation 78 tests, build/lifecycle/packaging 63, artifacts 3,782 and tooling 91 passed. Installed checks passed 31 documentation tests, 326 capability tests and 25 fresh native-ESM capability profiles. Counts overlap and must not be added into a unique grand total.
- Actual installed CommonJS consumers passed Node **8.0.0, 12.20.0, 14.13.0, 16.0.0, 22.16.0 and 24.20.0**. The native default/named ESM floor was tested on 12.20.0/14.13.0 and later; the Node 8 matrix row used Node 14.13.0 for ESM. Node 22.16.0 also passed the full `npm run verify -- --tarball <same candidate>` development-floor gate.
- Installed Chromium **143.0.7499.4**, Firefox **144.0.2** and WebKit **26.0** passed 33 loader pages, 13,950 contract checks, 897 additional assertions and six real worker scenarios. Three deliberately broken worker-global controls failed as intended. Tests covered source/readable/minified formats, supported UMD loaders, restrictive CSP, real foreign/adopted DOM values and identity after realm detachment. The release Chromium run separately passed 4,650 contract checks and 75 fresh optional-capability pages.
- After the final test-label cleanup, documentation checks passed 78/78 on both Node 24 and Node 22 and lint passed. All 15 final regressions again failed on original regex extractors. Prettier initially flagged a new long line; formatting was corrected, AST equality confirmed no semantic change, and final format checking passed. Those test-only edits do not enter the tarball and did not require repacking it.
- All maintained files match the verified copy. Candidate member bytes, modes, inventory and checksum are checked. The delivery manifest records complete archive member hashes and successful cumulative/delta patch checks and reconstruction. Git index and unrelated work remain unchanged.

Key evidence: `final-clean-release.json/.log`, `final-node-results.json`, `final-browsers-summary.json`, `browser-results.json`, `final-cleanup-checks.json`, `final-format-fixed.log`, `final-regressions-original.log`, `candidate-comparison.json`, `retained-final-candidate.json` and `pre-delivery-integrity.json`. R05's deeper type matrix, R04's additional absence cases and R08's 25 retention fault cases/real npm configuration/source-map location checks are reused with their original provenance because those implementations did not change.

## Performance, compatibility and release limits

R09 compared 30 rendering and eight inspection workloads against historical fixtures in both process orders, with identical-source controls and pre-timing output equivalence checks. Rendering ratios were mixed and order-sensitive; no broad speed improvement is claimed. Large repeated-name inspection benefited from avoiding the rendering plan, while some small cases were neutral or slower. Raw samples are external, not permanent performance promises.

Eleven lifetime scenarios and six retained-renderer footprint workloads completed. Raw arrays kept supplied objects while held. A V8 stress case confirmed that a small retained substring can keep roughly 16 MiB of ignored template text alive until its renderer is released. Existing guidance to bound application caches and template sizes remains applicable. GC timing and heap observations are not portable allocation budgets.

- Historical browser versions, actual Safari/iOS devices, other operating systems, hosted Ubuntu CI and cross-OS build reproducibility were not executed. Modern engine/API-absence checks do not prove historical-browser compatibility.
- TypeScript 5.8.3 is the verified compiler. Unresolved generic renderer wrappers retain the documented `ValueArguments`/matching-signature restriction accepted by the user; assertions must not change the values/output contract.
- Optional APIs remain optional. Required ES5 APIs, Node CommonJS 8.0.0, the documented native-ESM boundaries, ES2015 UMD wrapper syntax and development Node 22.16 floors are unchanged.
- Four remote documentation links were inventoried but not fetched. The local generated/reference links and installed examples were checked.
- The audit is a current advisory result, not proof of security. Output remains unsanitised and unescaped by design; callback/getter/proxy/coercion effects and workload-dependent memory costs remain documented.

There is no unresolved blocker in the verified release contract. The next action is the user's manual review and, separately, any publication authorisation. Publish only the exact verified tarball if authorised; no publication was performed here.

## Integration, cleanup and delivery — 10 October 2026

The fixes are already applied in the `master` working tree and exactly matched all 156 files in the verified delivery before cleanup. No separate branch or worktree needs merging. The existing uncommitted state and index are preserved; nothing has been pushed or published.

Removed 40 superseded checkpoint reports, old manifests/patch, log summaries and one-off probes, plus the embedded historical F01 bodies in the two current review records. Their exact bytes remain available in the existing [9 October archive](C:/Users/koyot/AppData/Local/Temp/codex-gtf-final-20261009-zi7x5fay/delivery/go-template-fn-2.0.0-final-reviewed.zip). Its SHA-256 is `4ded3960fdb24dba3facfae5fbd0eafaf5396cf5ca96ac464000eb4a3d7db741`; its accompanying cumulative/delta patches and integrity manifest remain valid for that pre-cleanup snapshot.

The current review directory retains this handoff, the ledger and two still-documented diagnostics: `evidence/A07-package-context.test.cjs` and `evidence/A09-retained-state.cjs`. The contributor guide now describes that scope. Consumer files and the verified tarball are unchanged. The 11-file tarball's SHA-256 remains `8be0d5e2976d2e438cc830274e82559e463b7ba4481830ba31f21d5c6889f943`.

Current cleanup evidence and the cleaned library delivery are under `C:/Users/koyot/AppData/Local/Temp/codex-gtf-cleanup-20261010-ola_molq/`. The cleanup integrity manifest owns the new archive hash, inventory, removed-file list and preservation checks. The preceding verification results describe 9 October; fresh cleanup validation is recorded separately.

**Fresh cleanup verification:** `npm run verify -- --tarball artifacts/go-template-fn-2.0.0.tgz` passed on 10 October 2026 (Node 24.20.0/npm 11.19.0): lint/format, 78 documentation tests, 4,782 runtime tests, 100% lines/branches/functions, strict types/emitted consumers, 63 build checks, 3,782 artifact checks, 91 tooling checks, 38/38 mutation detections, and installed candidate consumers. All reported suites have zero failures/skips. The separate local-documentation check passed 78 links/fragments. Browser and audit evidence is the dated 9 October result for unchanged candidate bytes; these were not rerun for review-file cleanup.

Post-cleanup maintained non-review tree: 110 files, SHA-256 `0573aebd83dccd708bbee5840fd68c2535714fb4a3df8e19586b050d216fe099`. The cleaned library has 116 nondependency files; its archive and integrity manifest are in the cleanup evidence directory. Removed files are preserved in the existing pre-cleanup delivery, not in the working library. The Git index, runtime/declaration bytes and retained candidate remain unchanged.

## Local commit authorisation — 10 October 2026

The user authorised committing the reviewed changes locally. The working files matched the cleaned, verified snapshot before this review-record update. Earlier statements about an unchanged index and uncommitted work describe the review and cleanup checkpoints; this authorisation supersedes that restriction. Git history owns the resulting commit identity. The retained package remains unpublished, and no push was authorised.
