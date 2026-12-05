'use strict';
// Authored overview and reference templates share one maintained API inventory.
const fs = require('node:fs');
const path = require('node:path');
const { mapProse } = require('./documentation-contract');
const { consumerManifest } = require('./package-layout');
const checkReadme = require('./lib/check-library-readme.cjs');
function referenceCoverage(api, text) {
  if (typeof api !== 'function') throw new TypeError('The public template export must be callable.');
  const helpers = Object.keys(api).filter((name) => api[name] !== api);
  const names = ['template', ...helpers.map((name) => 'template.' + name)];
  // An empty compilation safely exposes the public returned renderer.
  const renderer = api();
  if (typeof renderer === 'function') {
    names.push('renderer');
    const intrinsicNames = Object.getOwnPropertyNames(function () {});
    for (const name of Object.getOwnPropertyNames(renderer)) {
      if (!intrinsicNames.includes(name)) names.push('renderer.' + name);
    }
  }
  const sections = new Map();
  let section = null;
  const prose = mapProse(
    text.replace(/\r\n/g, '\n'),
    (value) => value,
    () => '\n'
  );
  for (const line of prose.split('\n')) {
    const heading = /^(#{1,4})\s+(.+)$/.exec(line);
    if (heading) {
      section = null;
      const reference = /^(?:template|renderer)(?:\.[A-Za-z_$][\w$]*)?(?=\(|$)/.exec(heading[2].replace(/^`|`$/g, ''));
      if (heading[1].length === 3 && /^`[^`]+`$/.test(heading[2]) && reference) {
        section = reference[0];
        sections.set(section, false);
      }
    } else if (section && /[A-Za-z]/.test(line) && !line.startsWith('<!--')) sections.set(section, true);
  }
  const missing = names.filter((name) => !sections.get(name));
  const covered = names.length - missing.length;
  return { total: names.length, covered, missing, percent: String(Math.round((100 * covered) / names.length)) };
}
function render(template, pkg, api, { reference, tocSubsections = [] } = {}) {
  // This explicit URL marker also expands in HTML; template-language examples stay literal.
  const text = template
    .replace(/\r\n/g, '\n')
    .replaceAll(
      '{{BROWSER_BUNDLE_URL}}',
      'https://cdn.jsdelivr.net/npm/' + pkg.name + '@' + pkg.version + '/dist/go-template-fn.min.js'
    );
  const prose = mapProse(
    text,
    (value) => value,
    () => '\n'
  );
  const seen = new Map();
  const headings = [];
  for (const line of prose.split('\n')) {
    const match = /^ {0,3}(#{1,6})\s+(.+?)(?:\s+#+)?\s*$/.exec(line);
    if (!match) continue;
    const title = match[2];
    const slug = title
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s_-]/gu, '')
      .replace(/\s/g, '-');
    const count = seen.get(slug) || 0;
    seen.set(slug, count + 1);
    if (match[1].length === 2 && title !== 'Contents') {
      headings.push(`- [${title}](#${slug}${count ? '-' + count : ''})`);
    }
    if (match[1].length === 3 && tocSubsections.includes(title))
      headings.push(`  - [${title}](#${slug}${count ? '-' + count : ''})`);
  }
  const coverage = api ? referenceCoverage(api, reference || text) : null;
  if (coverage && coverage.missing.length)
    throw Error('Missing public API reference sections: ' + coverage.missing.join(', '));
  const values = {
    VERSION: pkg.version,
    LICENSE: pkg.license,
    NAME: pkg.name,
    TOC: headings.join('\n'),
    NODE_ENGINE: (pkg.engines && pkg.engines.node) || 'not specified',
    NODE_MIN_VERSION: /^>=(\d+(?:\.\d+){0,2})$/
      .exec(pkg.engines?.node)?.[1]
      .split('.')
      .concat(['0', '0'])
      .slice(0, 3)
      .join('.'),
    DOCS_COUNT: coverage ? String(coverage.total) : '0',
    DOCS_PERCENT: coverage ? coverage.percent : 'n/a',
    DOCS_COLOUR: coverage ? (coverage.percent === '100' ? 'brightgreen' : 'yellow') : 'lightgrey'
  };
  return mapProse(text, (prose) =>
    prose.replace(/\{\{([A-Z_]+)\}\}/g, (token, key) => {
      if (!Object.prototype.hasOwnProperty.call(values, key) || typeof values[key] !== 'string')
        throw Error('Unknown documentation token: ' + token);
      return values[key];
    })
  );
}
function summaryTables(reference) {
  const prose = mapProse(
    reference,
    (value) => value,
    () => '\n'
  );
  const section = prose.split('## API summary\n')[1]?.split('\n## ')[0];
  const tables = section && [
    ...section.matchAll(/(?:### ([^\n]+)\n\n)?\| API \| Description \| Returns \|\n(?:\|[^\n]+\n)+/g)
  ];
  if (!tables || !tables.length) throw Error('The API reference must contain an API summary table.');
  const navigation =
    tables.length > 1
      ? tables
          .map((table) => {
            if (!table[1]) throw Error('Each API summary table needs an H3 group heading.');
            const anchor = table[1]
              .toLowerCase()
              .replace(/[^\p{L}\p{N}\s_-]/gu, '')
              .replace(/\s/g, '-');
            return '[' + table[1] + '](#' + anchor + ')';
          })
          .join(' · ') + '\n\n'
      : '';
  return navigation + tables.map((table) => table[0].trimEnd().replace(/\]\(#/g, '](docs/API.md#')).join('\n\n');
}
function generate({ root = path.resolve(__dirname, '..'), check = false } = {}) {
  const pkg = consumerManifest(root);
  const referenceTemplate = fs.readFileSync(path.join(root, 'scripts/API.template.md'), 'utf8');
  const template = fs.readFileSync(path.join(root, 'scripts/README.template.md'), 'utf8');
  const prose = mapProse(
    template,
    (value) => value,
    () => '\n'
  );
  const referenceProse = mapProse(
    referenceTemplate,
    (value) => value,
    () => '\n'
  );
  const api = /\{\{DOCS_/.test(prose + referenceProse) ? require(path.join(root, 'index.js')) : undefined;
  const reference = render(referenceTemplate, pkg, api, {
    tocSubsections: ['Resolve missing values', 'Renderer behaviour', 'Optional typed values']
  });
  if (prose.split('{{API_SUMMARY}}').length !== 2) throw Error('The README needs exactly one API summary field.');
  const overview = mapProse(template, (part) => part.replace('{{API_SUMMARY}}', () => summaryTables(reference)));
  const documents = { 'README.md': render(overview, pkg, api, { reference }), 'docs/API.md': reference };
  for (const [name, output] of Object.entries(documents)) {
    const target = path.join(root, name);
    if (check) {
      if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8').replace(/\r\n/g, '\n') !== output)
        throw Error(name + ' is stale. Run npm run docs.');
    } else {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, output);
    }
  }
  return documents;
}
module.exports = { render, generate, referenceCoverage };
if (require.main === module) {
  if (process.argv.slice(2).some((arg) => arg !== '--check') || process.argv.length > 3)
    throw Error('Usage: node scripts/docs.js [--check]');
  generate({ check: process.argv.includes('--check') });
  if (process.argv.includes('--check')) checkReadme.checkRepository(path.resolve(__dirname, '..'));
  console.log(
    process.argv.includes('--check') ? 'README.md and docs/API.md are current.' : 'Generated README.md and docs/API.md.'
  );
}
