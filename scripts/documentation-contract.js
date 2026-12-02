'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const checkReadme = require('./lib/check-library-readme.cjs');

// Apply documentation operations to prose, not the template data in fenced examples.
// This shares the existing top-level backtick/tilde fence rules; it is not a general
// Markdown parser. The optional code callback lets validators omit literal examples.
function mapProse(text, transform, code = (value) => value) {
  let fence = null;
  let start = 0;
  let offset = 0;
  let output = '';
  for (const line of text.match(/[^\n]*\n|[^\n]+$/g) || []) {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line.replace(/\r?\n$/, ''));
    if (!fence && marker && (marker[1][0] !== '`' || !marker[2].includes('`'))) {
      output += transform(text.slice(start, offset));
      start = offset;
      fence = { character: marker[1][0], length: marker[1].length };
    } else if (
      fence &&
      marker &&
      marker[1][0] === fence.character &&
      marker[1].length >= fence.length &&
      !marker[2].trim()
    ) {
      output += code(text.slice(start, offset + line.length));
      start = offset + line.length;
      fence = null;
    }
    offset += line.length;
  }
  return output + (fence ? code : transform)(text.slice(start));
}
function headings(text) {
  const entries = [],
    counts = new Map();
  const prose = mapProse(
    text.replace(/\r\n/g, '\n'),
    (value) => value,
    () => '\n'
  );
  for (const line of prose.split('\n')) {
    const heading = /^(#{1,6}) (.+)$/.exec(line);
    if (!heading) continue;
    const slug = heading[2]
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s_-]/gu, '')
      .replace(/\s/g, '-');
    const count = counts.get(slug) || 0;
    counts.set(slug, count + 1);
    entries.push({ depth: heading[1].length, title: heading[2], anchor: slug + (count ? '-' + count : '') });
  }
  return entries;
}
module.exports = function checkDocumentation(readme, reference, root) {
  checkReadme(readme, 'README.md');
  const documents = {
    'README.md': mapProse(
      readme.replace(/\r\n/g, '\n'),
      (value) => value,
      () => '\n'
    ),
    'docs/API.md': mapProse(
      reference.replace(/\r\n/g, '\n'),
      (value) => value,
      () => '\n'
    )
  };
  const overviewHeadings = headings(documents['README.md']);
  assert.deepEqual(
    overviewHeadings.filter((heading) => heading.depth === 2).map((heading) => heading.title),
    [
      'Contents',
      'Installation',
      'Usage',
      'Common tasks',
      'API summary',
      'Behaviour',
      'TypeScript',
      'Performance',
      'Migration',
      'Development',
      'Further reading',
      'Licence'
    ]
  );
  const contents = documents['README.md'].split('## Contents\n')[1].split('## Installation\n')[0];
  assert.ok(contents.includes('- [API summary](#api-summary)'));
  assert.ok(
    [...contents.matchAll(/\]\(([^)]+)\)/g)].every((match) => match[1].startsWith('#')),
    'Contents lists same-document sections only.'
  );
  assert.ok(documents['README.md'].includes('**[View full API documentation](docs/API.md)**'));
  assert.ok(
    documents['README.md'].includes(
      'See the **[full API documentation](docs/API.md)** for parameters, return values, errors and examples.'
    )
  );
  assert.ok(!overviewHeadings.some((heading) => heading.depth > 2 && heading.title === 'API summary'));
  for (const heading of overviewHeadings.filter((heading) => heading.depth === 2 && heading.title !== 'Contents')) {
    assert.ok(contents.includes('[' + heading.title + '](#' + heading.anchor + ')'), 'Contents omits ' + heading.title);
  }
  const summary = documents['README.md'].split('## API summary\n')[1].split('\n## ')[0];
  assert.ok(summary.includes('| API | Description | Returns |'));
  for (const row of summary.split('\n').filter((line) => line.startsWith('| [`'))) {
    assert.match(
      row,
      /^\| \[`[^`]+`\]\(docs\/API\.md#[^)]+\) \| .+ \| .+ \|$/,
      'Summary rows link directly to API signatures.'
    );
  }
  for (const [name, text] of Object.entries(documents)) {
    const ownHeadings = headings(text),
      anchors = new Set(ownHeadings.map((heading) => heading.anchor));
    const toc = text.split('## Contents\n')[1].split('\n## ')[0];
    for (const heading of ownHeadings.filter((heading) => heading.depth === 2 && heading.title !== 'Contents')) {
      assert.ok(
        toc.includes('[' + heading.title + '](#' + heading.anchor + ')'),
        name + ' Contents omits ' + heading.title
      );
    }
    for (const [, target] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^(?:https?:|mailto:)/.test(target)) continue;
      const [file, fragment] = target.split('#');
      if (!file) {
        assert.ok(anchors.has(fragment), 'Broken ' + name + ' anchor: ' + target);
        continue;
      }
      const relative = path.posix.normalize(path.posix.join(path.posix.dirname(name), file));
      const targetText =
        documents[relative] ||
        (root && fs.existsSync(path.join(root, relative)) && fs.readFileSync(path.join(root, relative), 'utf8'));
      assert.ok(
        targetText !== undefined && targetText !== false,
        'Missing documentation link: ' + name + ' -> ' + target
      );
      if (fragment)
        assert.ok(
          headings(targetText).some((heading) => heading.anchor === fragment),
          'Broken documentation fragment: ' + name + ' -> ' + target
        );
    }
    for (const table of text.matchAll(
      /\| Parameter \| Type \|(?: Default \|)? Description \|\n\|[^\n]+\n((?:\|[^\n]+\n)+)/g
    )) {
      assert.ok(
        !table[0].includes('| Default |') ||
          table[1]
            .split('\n')
            .filter(Boolean)
            .some((row) => !row.includes(' | — | ')),
        'Omit an all-empty Default column.'
      );
    }
    assert.ok(!/README_V[23]|Comparison draft|comparison draft/.test(text));
    assert.ok(!/\{\{(?:VERSION|LICENSE|TOC|API_SUMMARY|DOCS_[A-Z_]+)\}\}/.test(text));
  }
};

module.exports.headings = headings;

module.exports.mapProse = mapProse;
