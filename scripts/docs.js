'use strict';
// Authored overview and reference templates share one maintained API inventory.
const fs = require('node:fs');
const path = require('node:path');
const { mapProse } = require('./documentation-contract');
function referenceCoverage(api, text) {
  if (typeof api !== 'function') throw new TypeError('The public template export must be callable.');
  const names = ['template', ...Object.keys(api).map((name) => 'template.' + name)];
  // An empty compilation safely exposes the public returned renderer.
  if (typeof api() === 'function') names.push('renderer');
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
      const reference = /^(?:template(?:\.[A-Za-z_$][\w$]*)?|renderer)(?=\(|$)/.exec(heading[2].replace(/^`|`$/g, ''));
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
function render(template, pkg, api, reference) {
  const text = template.replace(/\r\n/g, '\n');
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
    if (
      match[1].length === 3 &&
      ['Missing-value policies', 'Renderer behaviour', 'Optional typed values'].includes(title)
    )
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
  const tables =
    section &&
    [...section.matchAll(/(?:\*\*[^*\n]+\*\*\n\n)?\| API \| Description \| Returns \|\n(?:\|[^\n]+\n)+/g)].map(
      (match) => match[0].trimEnd()
    );
  if (!tables || !tables.length) throw Error('The API reference must contain an API summary table.');
  return tables.join('\n\n');
}
function generate({ root = path.resolve(__dirname, '..'), check = false } = {}) {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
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
  const api = /\{\{DOCS_/.test(prose + referenceProse) ? require(path.join(root, pkg.main || 'index.js')) : undefined;
  const reference = render(referenceTemplate, pkg, api);
  if (prose.split('{{API_SUMMARY}}').length !== 2) throw Error('The README needs exactly one API summary field.');
  const overview = mapProse(template, (part) =>
    part.replace('{{API_SUMMARY}}', () => summaryTables(reference).replace(/\]\(#/g, '](docs/API.md#'))
  );
  const documents = { 'README.md': render(overview, pkg, api, reference), 'docs/API.md': reference };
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
  console.log(
    process.argv.includes('--check') ? 'README.md and docs/API.md are current.' : 'Generated README.md and docs/API.md.'
  );
}
