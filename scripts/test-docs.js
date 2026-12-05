'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { render, generate, referenceCoverage } = require('./docs.js');
const { run } = require('./release-tools');
const pkg = { name: 'fixture', version: '2.3.4', license: 'MIT', engines: { node: '>=18' } };
test('renders metadata and heading links without changing authored examples', () => {
  const template =
    '# Fixture\n{{VERSION}} {{LICENSE}}\n{{TOC}}\n## Hello world\n```js\n## not a heading\nconsole.log(123);\n```\n## Hello world\n';
  const output = render(template, pkg);
  assert.match(output, /2\.3\.4 MIT/);
  assert.match(output, /\[Hello world\]\(#hello-world\)/);
  assert.match(output, /\[Hello world\]\(#hello-world-1\)/);
  assert.ok(output.includes('## not a heading\nconsole.log(123);'));
  assert.ok(!output.includes('[not a heading]'));
});

test('rejects unresolved template metadata', () => {
  assert.throws(() => render('{{UNKNOWN}}', pkg), /Unknown documentation token/);
});

test('generation is repeatable and check rejects drift without writing', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-command-'));
  try {
    fs.mkdirSync(path.join(root, 'scripts'));
    fs.writeFileSync(
      path.join(root, 'scripts/API.template.md'),
      '# Fixture API\n{{VERSION}}\n## Contents\n{{TOC}}\n## API summary\n| API | Description | Returns |\n| --- | --- | --- |\n| [`run()`](#run) | Execute. | A value |\n\n### `run()`\nA result.\n'
    );
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ ...pkg, private: true }));
    fs.writeFileSync(
      path.join(root, 'scripts/README.template.md'),
      '# Fixture\n{{VERSION}} {{NODE_ENGINE}} {{NODE_MIN_VERSION}}\n{{TOC}}\n## Usage\ntext\n## API summary\n{{API_SUMMARY}}\n'
    );
    generate({ root });
    const before = fs.readFileSync(path.join(root, 'README.md'));
    assert.ok(
      before.toString().includes('2.3.4 >=8.0.0 8.0.0'),
      'Consumer docs use the published runtime requirement.'
    );
    assert.ok(
      !before.toString().includes('>=18'),
      'Private contributor requirements must not leak into consumer docs.'
    );
    generate({ root, check: true });
    generate({ root });
    assert.deepEqual(fs.readFileSync(path.join(root, 'README.md')), before);
    const reference = fs.readFileSync(path.join(root, 'docs/API.md'));
    fs.appendFileSync(path.join(root, 'docs/API.md'), '\nstale');
    assert.throws(() => generate({ root, check: true }), /docs\/API.md is stale/);
    assert.equal(fs.readFileSync(path.join(root, 'docs/API.md'), 'utf8'), reference.toString() + '\nstale');
    fs.writeFileSync(path.join(root, 'docs/API.md'), reference);
    fs.appendFileSync(path.join(root, 'README.md'), '\nstale');
    const stale = fs.readFileSync(path.join(root, 'README.md'));
    assert.throws(() => generate({ root, check: true }), /README.md is stale/);
    assert.deepEqual(fs.readFileSync(path.join(root, 'README.md')), stale);
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ ...pkg, version: '9.0.0' }));
    generate({ root });
    assert.match(fs.readFileSync(path.join(root, 'README.md'), 'utf8'), /9\.0\.0/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('checks CRLF checkouts without rewriting them', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-crlf-'));
  try {
    fs.mkdirSync(path.join(root, 'scripts'));
    fs.writeFileSync(
      path.join(root, 'scripts/API.template.md'),
      '# Fixture API\n{{VERSION}}\n## Contents\n{{TOC}}\n## API summary\n| API | Description | Returns |\n| --- | --- | --- |\n| [`run()`](#run) | Execute. | A value |\n\n### `run()`\nA result.\n'
    );
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify(pkg));
    fs.writeFileSync(path.join(root, 'scripts/README.template.md'), '# Fixture\r\n{{VERSION}}\r\n{{API_SUMMARY}}\r\n');
    generate({ root });
    const reference = fs.readFileSync(path.join(root, 'docs/API.md'), 'utf8').replace(/\n/g, '\r\n');
    fs.writeFileSync(path.join(root, 'docs/API.md'), reference);
    const text = fs.readFileSync(path.join(root, 'README.md'), 'utf8').replace(/\n/g, '\r\n');
    fs.writeFileSync(path.join(root, 'README.md'), text);
    generate({ root, check: true });
    assert.equal(fs.readFileSync(path.join(root, 'README.md'), 'utf8'), text);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('summary generation keeps group navigation local and API rows linked to the reference', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-group-navigation-'));
  try {
    fs.mkdirSync(path.join(root, 'scripts'));
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify(pkg));
    const reference =
      '# Reference\n## API summary\n\n### First group\n\n| API | Description | Returns |\n| --- | --- | --- |\n| [`first()`](#first) | Execute. | A value |\n\n### Second group\n\n| API | Description | Returns |\n| --- | --- | --- |\n| [`second()`](#second) | Execute again. | A value |\n';
    fs.writeFileSync(path.join(root, 'scripts/API.template.md'), reference);
    fs.writeFileSync(path.join(root, 'scripts/README.template.md'), '# Fixture\n{{API_SUMMARY}}\n');
    const output = generate({ root })['README.md'];
    assert.ok(output.includes('[First group](#first-group) · [Second group](#second-group)'));
    assert.ok(output.includes('### First group\n\n| API | Description | Returns |'));
    assert.ok(output.includes('[`first()`](docs/API.md#first)'));
    assert.ok(output.includes('[`second()`](docs/API.md#second)'));
    assert.ok(!output.includes('[First group](docs/API.md#first-group)'));
    fs.writeFileSync(
      path.join(root, 'scripts/API.template.md'),
      reference.replace('### First group', '**First group**')
    );
    assert.throws(() => generate({ root }), /H3 group heading/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('ignores tilde and nested fences and counts anchors at every heading level', () => {
  const output = render(
    '# Shared\n{{TOC}}\n~~~~js\n## Hidden\n```\n## Hidden too\n~~~~\n## Shared\n### Shared\n## Shared\n',
    pkg
  );
  assert.ok(!output.includes('[Hidden]'));
  assert.ok(!output.includes('[Hidden too]'));
  assert.ok(output.includes('[Shared](#shared-1)'));
  assert.ok(output.includes('[Shared](#shared-3)'));
});

test('public reference coverage includes the callable, attached methods and constants', () => {
  const api = Object.assign(function () {}, { render() {}, limit: 10 });
  const references =
    '### `template(text)`\nCompile text.\n### `template.render(text)`\nRender once.\n### `template.limit`\nThe maximum count.\n';
  assert.deepEqual(referenceCoverage(api, references), { total: 3, covered: 3, missing: [], percent: '100' });
  assert.equal(
    render('{{DOCS_COUNT}} {{DOCS_PERCENT}} {{DOCS_COLOUR}}\n' + references, pkg, api).split('\n')[0],
    '3 100 brightgreen'
  );
  api.inspect = function () {};
  assert.deepEqual(referenceCoverage(api, references), {
    total: 4,
    covered: 3,
    missing: ['template.inspect'],
    percent: '75'
  });
  assert.throws(() => render(references, pkg, api), /Missing public API reference sections: template.inspect/);
});

test('an empty heading or a fenced heading does not count as a reference', () => {
  const api = Object.assign(function () {}, { render() {} });
  const references =
    '### `template(text)`\n### `Something else`\nExplanation.\n```md\n### `template.render(text)`\nExample only.\n```\n';
  assert.deepEqual(referenceCoverage(api, references).missing, ['template', 'template.render']);
});

test('all live public exports have nonempty full API reference sections', () => {
  const readme = fs.readFileSync(path.resolve(__dirname, '../docs/API.md'), 'utf8');
  const coverage = referenceCoverage(require('..'), readme);
  assert.equal(coverage.total, 5);
  assert.equal(coverage.percent, '100');
  assert.deepEqual(coverage.missing, []);
});

test('Contents includes API summary without listing every function signature', () => {
  const output = render('# Fixture\n{{TOC}}\n## API summary\n### `run(value)`\nA result.\n## Development\n', pkg);
  assert.ok(output.includes('- [API summary](#api-summary)\n- [Development](#development)'));
  assert.ok(!output.includes('[run(value)]'));
});

test('production README follows the shared schema with complete navigation and valid signature anchors', () => {
  const root = path.resolve(__dirname, '..');
  require('./documentation-contract')(
    fs.readFileSync(path.join(root, 'README.md'), 'utf8'),
    fs.readFileSync(path.join(root, 'docs/API.md'), 'utf8'),
    root
  );
});

test('README Contents stays flat while the API reference links to selected subsections', () => {
  const root = path.resolve(__dirname, '..');
  const contents = (name) => fs.readFileSync(path.join(root, name), 'utf8').split('## Contents\n')[1].split('\n## ')[0];
  assert.doesNotMatch(contents('README.md'), /^ +-/m);
  assert.match(contents('docs/API.md'), /^ {2}- \[Resolve missing values\]\(#resolve-missing-values\)$/m);
});

test('documentation checks reject shared README layout regressions', () => {
  const root = path.resolve(__dirname, '..');
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  const reference = fs.readFileSync(path.join(root, 'docs/API.md'), 'utf8');
  const check = require('./documentation-contract');
  const summary = readme.split('## API summary\n')[1].split('\n## ')[0];
  assert.match(summary, /^### /m);
  for (const [changed, error] of [
    [readme.replace(/### (Package exports|Compiled renderer)/g, '**$1**'), /H3 group heading/],
    [
      readme.replace('[Package exports](#package-exports)', '[Package exports](docs/API.md#package-exports)'),
      /API group jump links/
    ],
    [
      readme.replace('Licensed under the [MIT licence](LICENSE.md).', '[MIT](LICENSE.md) © Project author.'),
      /Licence sentence/
    ]
  ]) {
    assert.throws(() => check(changed, reference, root), error);
  }
});

test('repository docs keep the canonical checker and contributor entry points', () => {
  const root = path.resolve(__dirname, '..');
  const shared = path.resolve(root, '../../Instructions/check-library-readme.cjs');
  const checker = fs.existsSync(shared) ? shared : './lib/check-library-readme.cjs';

  require(checker).checkRepository(root);
});

test('shared README checker accepts task navigation between usage and the API summary', () => {
  const readme = fs.readFileSync(path.resolve(__dirname, '../README.md'), 'utf8');
  const tasks = readme.match(/^## Common tasks\n[\s\S]+?(?=^## )/m)[0];

  assert.doesNotThrow(() => require('./lib/check-library-readme.cjs')(readme, 'README.md'));
  const misplaced = readme.replace(tasks, '').replace('## TypeScript\n', tasks + '## TypeScript\n');

  assert.throws(() => require('./lib/check-library-readme.cjs')(misplaced, 'README.md'), /order|Common tasks/);
});

test('API summary separates package exports from the functions and properties on a compiled renderer', () => {
  const reference = fs.readFileSync(path.resolve(__dirname, '../docs/API.md'), 'utf8');
  const summary = reference.split('## API summary\n')[1].split('\n## ')[0];
  const rows = [...summary.matchAll(/^\| \[`([^`]+)`\]\(#([^)]*)\) \| (.+) \| (.+) \|$/gm)];
  const api = require('..');
  const helpers = Object.keys(api).filter((key) => api[key] !== api);
  const [exportsSummary, rendererSummary] = summary.split('### Compiled renderer\n');
  assert.match(exportsSummary, /### Package exports\n/);
  assert.match(exportsSummary, /\*\*Default and named export\.\*\*/);
  assert.match(exportsSummary, /\*\*Named export\.\*\*/);
  assert.match(rendererSummary, /a variable you assign that function to/);
  assert.deepEqual(
    rows.map((row) => row[1].split('(')[0]).sort(),
    ['template', 'renderer', 'renderer.placeholderNames', 'renderer.findMissingNames', ...helpers].sort()
  );
  for (const row of rows) {
    const name = row[1].split('(')[0];
    const signature = helpers.includes(name) ? 'template.' + row[1] : row[1];
    assert.ok(reference.includes('### `' + signature + '`\n'));
    assert.equal(
      row[2],
      signature
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s_-]/gu, '')
        .replace(/\s/g, '-')
    );
    assert.match(row[4], /^\*\*`.+?`\*\*(?: — `.+?`)?<br><br>[^*]/);
  }
});

test('returned renderer contributes to reference coverage', () => {
  const api = () =>
    Object.defineProperty(function renderer() {}, 'placeholderNames', {
      get() {
        throw Error('Coverage inventory must not invoke property getters');
      }
    });
  assert.deepEqual(referenceCoverage(api, '### `template()`\nCreates a renderer.\n').missing, [
    'renderer',
    'renderer.placeholderNames'
  ]);
  assert.equal(
    referenceCoverage(
      api,
      '### `template()`\nCreates a renderer.\n### `renderer(values?)`\nRenders text.\n### `renderer.placeholderNames`\nLists names.\n'
    ).percent,
    '100'
  );
});

test('overview Contents lists same-document sections only', () => {
  const output = render('# Fixture\n{{TOC}}\n## API summary\n## Behaviour\n', pkg);
  assert.ok(output.includes('- [API summary](#api-summary)\n- [Behaviour](#behaviour)'));
  assert.ok(!output.includes('(docs/API.md)'));
});

test('documentation checks reject broken cross-document fragments', () => {
  const root = path.resolve(__dirname, '..');
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  const reference = fs.readFileSync(path.join(root, 'docs/API.md'), 'utf8');
  assert.throws(
    () =>
      require('./documentation-contract')(
        readme.replace(/docs\/API.md#([\w-]+)/, 'docs/API.md#missing-fragment'),
        reference,
        root
      ),
    /Broken documentation fragment/
  );
});

test('metadata replacement preserves literal tokens inside fenced examples', () => {
  const example = '```javascript\nconst text = "{{NAME}} / {{VERSION}}";\n```\n';
  const output = render('{{VERSION}}\n' + example + '{{LICENSE}}\n', pkg);
  assert.equal(output, '2.3.4\n' + example + 'MIT\n');
});

test('unknown tokens stay literal inside longer tilde and backtick fences', () => {
  for (const fence of ['~~~~', '````']) {
    const example = fence + 'text\n{{USER}}\n```\n{{TOC}}\n~~~\n{{LICENSE}}\n' + fence + '\t\n';
    assert.equal(render(example + '{{VERSION}}\n', pkg), example + '2.3.4\n');
  }
});

test('an unclosed fenced example is preserved through the end of the template', () => {
  const example = '   ```text\n{{USER}}\n{{VERSION}}\n';
  assert.equal(render('{{NAME}}\n' + example, pkg), 'fixture\n' + example);
});

test('metadata validation resumes after a matching closing fence', () => {
  assert.throws(() => render('```text\nordinary code\n```\n{{UNKNOWN}}\n', pkg), /Unknown documentation token/);
  assert.ok(render('```text\nordinary code\n```\n{{VERSION}}\n', pkg).endsWith('2.3.4\n'));
});

test('complete generation ignores directive lookalikes in fenced examples', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-literal-tokens-'));
  try {
    fs.mkdirSync(path.join(root, 'scripts'));
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify(pkg));
    fs.writeFileSync(
      path.join(root, 'scripts/API.template.md'),
      '# Reference\n```md\n## API summary\n| API | Description | Returns |\n| --- | --- | --- |\n| [`example()`](#example) | Literal sample. | Nothing |\n```\n## Contents\n{{TOC}}\n## API summary\n| API | Description | Returns |\n| --- | --- | --- |\n| [`run()`](#run) | Execute. | A value |\n\n### `run()`\nExecutes.\n'
    );
    const example = '```text\n{{API_SUMMARY}}\n{{DOCS_PERCENT}}\n{{NAME}}\n```\n';
    const overview = '# Fixture {{VERSION}}\n' + example + '## API summary\n{{API_SUMMARY}}\n';
    fs.writeFileSync(path.join(root, 'scripts/README.template.md'), overview);
    generate({ root });
    const output = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
    assert.ok(output.includes(example));
    assert.ok(output.includes('# Fixture 2.3.4'));
    assert.ok(output.includes('| [`run()`](docs/API.md#run) | Execute. | A value |'));
    generate({ root, check: true });
    // Only a real prose directive satisfies the required summary slot.
    fs.writeFileSync(path.join(root, 'scripts/README.template.md'), '# Fixture\n' + example);
    assert.throws(() => generate({ root }), /exactly one API summary/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a repeated real API summary directive still fails generation', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-repeated-summary-'));
  try {
    fs.mkdirSync(path.join(root, 'scripts'));
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify(pkg));
    fs.writeFileSync(path.join(root, 'scripts/API.template.md'), '# Reference\n');
    fs.writeFileSync(path.join(root, 'scripts/README.template.md'), '{{API_SUMMARY}}\n{{API_SUMMARY}}\n');
    assert.throws(() => generate({ root }), /exactly one API summary/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('documentation link checking does not interpret fenced template data as links or directives', () => {
  const root = path.resolve(__dirname, '..');
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  const reference = fs.readFileSync(path.join(root, 'docs/API.md'), 'utf8');
  for (const fence of ['```', '~~~~']) {
    const example =
      '\n' + fence + 'text\n[${label}](${url})\n[example](#not-a-real-section)\n{{VERSION}}\n' + fence + '\n';
    require('./documentation-contract')(readme, reference + example, root);
    // A broken link immediately following the example must still be rejected.
    assert.throws(
      () => require('./documentation-contract')(readme, reference + example + '\n[bad](missing.md)\n', root),
      /Missing documentation link/
    );
  }
});

test('documentation link checking still rejects an unresolved prose directive', () => {
  const root = path.resolve(__dirname, '..');
  assert.throws(() =>
    require('./documentation-contract')(
      fs.readFileSync(path.join(root, 'README.md'), 'utf8'),
      fs.readFileSync(path.join(root, 'docs/API.md'), 'utf8') + '\n{{VERSION}}\n',
      root
    )
  );
});

test('metadata and heading discovery agree when backticks invalidate a fence opener', () => {
  const text = '# Fixture\n{{TOC}}\n```not`a-fence\n## Visible\n{{VERSION}}\n';
  const output = render(text, pkg);
  assert.ok(output.includes('[Visible](#visible)'));
  assert.ok(output.endsWith('2.3.4\n'));
  assert.ok(
    require('./documentation-contract')
      .headings(text)
      .some((entry) => entry.anchor === 'visible')
  );
  const api = function () {};
  assert.equal(referenceCoverage(api, '```not`a-fence\n### `template(text)`\nCompiles text.\n').percent, '100');
});

test('literal navigation examples cannot replace the real README Contents section', () => {
  const root = path.resolve(__dirname, '..');
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  const reference = fs.readFileSync(path.join(root, 'docs/API.md'), 'utf8');
  const example = '\n```md\n## Contents\n[Fake](missing.md)\n## Installation\n```\n';
  const withExample = readme.replace('\n## Contents\n', example + '\n## Contents\n');
  assert.notEqual(withExample, readme);
  require('./documentation-contract')(withExample, reference, root);
});

function exampleFixture(t, document, example) {
  const root = path.resolve(__dirname, '..');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'template-example-fences-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  for (const name of ['package.json', 'index.js', 'index.d.ts', 'src/template.js', 'README.md', 'docs/API.md']) {
    const target = path.join(directory, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(root, name), target);
  }
  fs.appendFileSync(path.join(directory, document), '\n' + example);
  return directory;
}

function checkExampleResults(directory) {
  return run(
    process.execPath,
    [
      '--test',
      '--test-reporter=tap',
      '--test-name-pattern=^(README\\.md|docs/API\\.md) example ',
      path.join(__dirname, '../test/readme-examples.test.js')
    ],
    { timeout: 30000, env: { ...process.env, TEMPLATE_DOCS_ROOT: directory } }
  );
}

const exampleFences = [
  ['tilde', (language, code) => '~~~' + language + '\n' + code + '\n~~~\n'],
  ['long backtick with info', (language, code) => '````' + language + ' example\n' + code + '\n`````\n'],
  ['indented CRLF', (language, code) => '   ~~~' + language + '\r\n   ' + code + '\r\n   ~~~\r\n']
];
for (const [name, fence] of exampleFences) {
  for (const document of ['README.md', 'docs/API.md']) {
    test('JavaScript example checks reject incorrect results in ' + name + ' fences in ' + document, (t) => {
      const directory = exampleFixture(
        t,
        document,
        fence('javascript', 'template("Hello")(); // => "EXPECTED_EXAMPLE_MISMATCH"')
      );
      assert.throws(
        () => checkExampleResults(directory),
        (error) => error.status === 1 && /EXPECTED_EXAMPLE_MISMATCH/.test(error.message)
      );
      const file = path.join(directory, document);
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('EXPECTED_EXAMPLE_MISMATCH', 'Hello'));
      assert.match(checkExampleResults(directory), /^# fail 0$/m);
    });
    test('TypeScript example checks reject invalid types in ' + name + ' fences in ' + document, (t) => {
      const directory = exampleFixture(t, document, fence('typescript', 'const exampleTypeCheck: string = 7;'));
      assert.throws(() => require('./documentation-types')(directory), /TS2322/);
      const file = path.join(directory, document);
      fs.writeFileSync(
        file,
        fs
          .readFileSync(file, 'utf8')
          .replace('const exampleTypeCheck: string = 7;', 'const exampleTypeCheck: string = "ok";')
      );
      require('./documentation-types')(directory);
    });
  }
}

test('HTML examples in tilde fences still assert their inline script results', (t) => {
  const directory = exampleFixture(
    t,
    'README.md',
    '~~~html\n<script>\ntemplate("Hello")(); // => "EXPECTED_EXAMPLE_MISMATCH"\n</script>\n~~~\n'
  );
  assert.throws(
    () => checkExampleResults(directory),
    (error) => error.status === 1 && /EXPECTED_EXAMPLE_MISMATCH/.test(error.message)
  );
  const file = path.join(directory, 'README.md');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('EXPECTED_EXAMPLE_MISMATCH', 'Hello'));
  assert.match(checkExampleResults(directory), /^# fail 0$/m);
});

test('example checks ignore JavaScript and TypeScript fence lookalikes inside literal Markdown', (t) => {
  const example =
    '````markdown\n```javascript\ntemplate("Hello")(); // => "LITERAL_NOT_AN_EXPECTATION"\n```\n```typescript\nconst literal: string = 7;\n```\n````\n';
  const directory = exampleFixture(t, 'README.md', example);
  assert.match(checkExampleResults(directory), /^# fail 0$/m);
  require('./documentation-types')(directory);
});

test('example checks ignore fenced text inside HTML comments', (t) => {
  const example =
    '<!--\n```javascript\ntemplate("Hello")(); // => "LITERAL_HTML_COMMENT"\n```\n```typescript\nconst literal: string = 7;\n```\n-->\n';
  const directory = exampleFixture(t, 'README.md', example);
  assert.match(checkExampleResults(directory), /^# fail 0$/m);
  require('./documentation-types')(directory);
});

test('browser URL metadata updates inside HTML while template examples remain literal', () => {
  const source =
    '```html\n<script src="{{BROWSER_BUNDLE_URL}}"></script>\n```\n```js\ntemplate("{{NAME}} {{VERSION}}");\n```';
  for (const version of ['1.0.0', '2.0.0']) {
    const output = render(source, { ...pkg, name: '@scope/template', version });
    assert.ok(
      output.includes('src="https://cdn.jsdelivr.net/npm/@scope/template@' + version + '/dist/go-template-fn.min.js"')
    );
    assert.ok(output.includes('template("{{NAME}} {{VERSION}}");'));
  }
});
