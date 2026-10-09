'use strict';

const fs = require('node:fs');
const path = require('node:path');

module.exports = function loadBenchmarkLibrary(file) {
  const resolved = path.resolve(file);
  const entry = fs.statSync(resolved, { throwIfNoEntry: false });
  // A forward slash marks a directory even on Windows, where a trailing
  // backslash still permits an adjacent package.json to win file resolution.
  // Node still owns declared main entries and index fallbacks.
  return require(entry && entry.isDirectory() ? resolved + '/' : resolved);
};
