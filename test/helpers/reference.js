'use strict';

// Deliberately independent, character-by-character specification interpreter.
// No compiled positions or shared parser logic from the production implementation.
module.exports = function reference(text, values, startTag, endTag) {
  if (text == null) return [];
  const result = [];
  const resolved = new Map();
  let literal = '';
  let cursor = 0;
  let matched = false;
  while (cursor < text.length) {
    if (!text.startsWith(startTag, cursor)) {
      literal += text[cursor++];
      continue;
    }
    let close = cursor + startTag.length;
    while (close < text.length && !text.startsWith(endTag, close)) close++;
    if (close === text.length) {
      literal += text.slice(cursor);
      break;
    }
    matched = true;
    if (literal) {
      result.push(literal);
      literal = '';
    }
    const name = text.slice(cursor + startTag.length, close).trim();
    if (name) {
      if (!resolved.has(name)) {
        resolved.set(
          name,
          values != null && typeof values === 'object' && Object.prototype.propertyIsEnumerable.call(values, name)
            ? values[name]
            : null
        );
      }
      result.push(resolved.get(name));
    }
    cursor = close + endTag.length;
  }
  if (literal || (!matched && text.length === 0)) result.push(literal);
  return result;
};
