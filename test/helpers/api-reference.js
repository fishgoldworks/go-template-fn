'use strict';
// Independent character-by-character specification model. This does not import
// production scanning, rendering, dictionaries or error construction.
function scan(text, open, close) {
  const tokens = [],
    names = [],
    seen = new Set();
  if (text == null) return { tokens, names };
  if (text === '') return { tokens: [{ text: '' }], names };
  let cursor = 0,
    literal = '';
  while (cursor < text.length) {
    if (!text.startsWith(open, cursor)) {
      literal += text[cursor++];
      continue;
    }
    let end = cursor + open.length;
    while (end < text.length && !text.startsWith(close, end)) end++;
    if (end === text.length) {
      literal += text.slice(cursor);
      break;
    }
    if (literal !== '') {
      tokens.push({ text: literal });
      literal = '';
    }
    const name = text.slice(cursor + open.length, end).trim();
    if (name !== '') {
      tokens.push({ name, raw: text.slice(cursor, end + close.length) });
      if (!seen.has(name)) {
        names.push(name);
        seen.add(name);
      }
    }
    cursor = end + close.length;
  }
  if (literal !== '') tokens.push({ text: literal });
  return { tokens, names };
}
const present = (values, name) =>
  values !== null && typeof values === 'object' && Object.prototype.propertyIsEnumerable.call(values, name);
function expected(plan, values, policy) {
  const resolved = new Map();
  for (const name of plan.names) {
    const found = present(values, name);
    if (!found && policy === 'throw') return { error: name };
    resolved.set(name, { found, value: found ? values[name] : null });
  }
  return {
    fragments: plan.tokens.map((token) => {
      if (Object.hasOwn(token, 'text')) return token.text;
      const entry = resolved.get(token.name);
      return !entry.found && policy === 'preserve' ? token.raw : entry.value;
    })
  };
}
module.exports = { scan, expected, present };
