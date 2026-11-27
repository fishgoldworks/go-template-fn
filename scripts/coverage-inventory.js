'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { stripVTControlCharacters } = require('node:util');

// Native percentages cover loaded files. Check the maintained inventory separately.
module.exports = function assertCoverageInventory(root, report) {
  const text = stripVTControlCharacters(report).replace(/^ℹ/gm, '#');
  const start = text.lastIndexOf('# start of coverage report');
  const end = start < 0 ? -1 : text.indexOf('# end of coverage report', start);

  if (start < 0 || end < 0) throw Error('Missing or malformed coverage report');

  const covered = new Set();
  const directories = [];

  for (const line of text.slice(start, end).split(/\r?\n/)) {
    const match = /^#( +)([^|]+?)\s+\|/.exec(line);

    if (!match) continue;
    const [, spaces, rawName] = match;
    const name = rawName.trim();

    if (name === 'file' || name === 'all files') continue;

    while (directories.length && directories[directories.length - 1].depth >= spaces.length) directories.pop();
    const filename = [...directories.map((directory) => directory.name), name].join('/');

    if (/\.(?:js|cjs|mjs)$/.test(name)) covered.add(filename);
    else directories.push({ depth: spaces.length, name });
  }

  function inspect(relative) {
    for (const entry of fs.readdirSync(path.join(root, relative), { withFileTypes: true })) {
      const filename = path.posix.join(relative, entry.name);

      if (entry.isDirectory()) {
        if (entry.name !== 'temp' && entry.name !== '.tmp') inspect(filename);
      } else if (entry.isFile() && /\.(?:js|cjs|mjs)$/.test(entry.name) && !covered.has(filename)) {
        throw Error('Missing source coverage entry: ' + filename);
      }
    }
  }

  if (fs.existsSync(path.join(root, 'index.js')) && !covered.has('index.js'))
    throw Error('Missing source coverage entry: index.js');
  inspect('src');
};
