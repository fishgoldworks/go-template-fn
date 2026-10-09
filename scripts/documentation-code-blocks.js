'use strict';
const markdown = require('markdown-it')({ html: true });

// Use the same Markdown parser as HTML rendering so longer, indented and tilde
// fences are executable, while fence lookalikes inside literal examples stay data.
module.exports = function documentationCodeBlocks(text) {
  return markdown
    .parse(text, {})
    .filter((token) => token.type === 'fence')
    .map((token) => ({ language: token.info.trim().split(/\s+/)[0], code: token.content }));
};
