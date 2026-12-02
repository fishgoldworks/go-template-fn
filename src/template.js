/*
 * Copyright (c) 2022 Michael Ko
 * SPDX-License-Identifier: MIT
 * See LICENSE.md for the licence text.
 */

'use strict';

var DEFAULT_START_TAG = '${';
var DEFAULT_END_TAG = '}';
var propertyIsEnumerable = Object.prototype.propertyIsEnumerable;
var MISSING_VALUE = {};
// Private, read-only by convention; never passed to user code or returned publicly.
var DEFAULT_OPTIONS = {
  startTag: DEFAULT_START_TAG,
  endTag: DEFAULT_END_TAG,
  outputMode: 'string',
  requiredNames: undefined,
  resolveMissing: undefined
};

/**
 * Creates a reusable renderer that replaces literal placeholders with supplied values.
 * Compile once, then call the returned renderer with different values. Names are literal
 * property names; no expressions are evaluated and output is not HTML-escaped.
 * @param {string|null|undefined} [strTemplate] Template text. Nullish text produces empty output; other non-string inputs are rejected without conversion.
 * @param {Object|null} [options] Non-array compilation options. Recognised properties are read once, including inherited properties; unknown properties are ignored.
 * @param {string} [options.startTag="${"] Nonempty literal opening delimiter.
 * @param {string} [options.endTag="}"] Nonempty literal closing delimiter.
 * @param {"string"|"fragments"} [options.outputMode="string"] Output format selected at compilation.
 * @param {string|string[]} [options.requiredNames] Use `"all"` or a list of exact compiled names to require supplied properties. Unknown names are rejected at compilation.
 * @param {string|function} [options.resolveMissing] Literal replacement or synchronous resolver for absent optional names. Supplied `null` and `undefined` properties are present.
 * @returns {Function} A reusable `renderer(values?)` that returns a string or a fresh raw-fragment array. Compilation does not read any values.
 * @throws {TypeError} If text, options or recognised option values are invalid.
 * Errors from option getters and proxy traps propagate unchanged. Missing-value and value-conversion errors occur when the renderer is called.
 * Inspect the compiled names through `renderer.placeholderNames` and `renderer.findMissingNames(values)`.
 * @see Renderer
 * @example
 * const greet = template("Hello, ${name}");
 * greet({ name: "Guest" });           // => "Hello, Guest"
 * @example <caption>Custom tags</caption>
 * const greet = template("Hello, <%name%>", {
 *   startTag: "<%", endTag: "%>"
 * });
 * greet({ name: "Guest" });           // => "Hello, Guest"
 * @example <caption>Raw fragments</caption>
 * const greet = template("Hello, ${name}! You've turned ${age} today.", {
 *   outputMode: "fragments"
 * });
 * greet({ name: "Guest", age: 20 });  // => ["Hello, ", "Guest", "! You've turned ", 20, " today."]
 * @example <caption>List the distinct names in template order</caption>
 * const greet = template("Hello, ${name}. Order ${id} belongs to ${name}.");
 * greet.placeholderNames;         // => ["name", "id"]
 * @example <caption>Check incomplete values before rendering</caption>
 * const greet = template("Hello, ${name}. Order ${id}.");
 * greet.findMissingNames({ name: "Visitor" }); // => ["id"]
 * @since 1.0.0
 * @see https://github.com/fishgoldworks/go-template-fn/blob/master/docs/API.md#templatetext-options
 */
function template(strTemplate, options) {
  return compileTemplate(strTemplate, options, true);
}

function compileTemplate(strTemplate, options, withInspection) {
  var config = readOptions(strTemplate, options);
  var start = strTemplate == null ? -1 : strTemplate.indexOf(config.startTag);
  var parsed, renderer;

  if (start === -1) {
    checkRequiredNames(config.requiredNames);
    renderer =
      config.outputMode === 'fragments'
        ? createConstantFragments(strTemplate == null ? [] : [strTemplate])
        : createConstantString(strTemplate == null ? '' : strTemplate);
  } else {
    parsed = parseTemplate(strTemplate, start, config);
    renderer = selectRenderer(parsed, config);
  }

  return withInspection ? attachInspection(renderer, parsed && parsed.entries) : renderer;
}

function selectRenderer(parsed, config) {
  var parts = parsed.parts;
  var entries = parsed.entries;
  var placeholderCount = parsed.placeholderCount;
  var returnAsFragments = config.outputMode === 'fragments';

  if (entries.length === 0) {
    return returnAsFragments ? createConstantFragments(parts) : createConstantString(parts.join(''));
  }

  if (parsed.occurrences) {
    var resolver = typeof config.resolveMissing === 'function' ? config.resolveMissing : undefined;
    return createResolvingRenderer(parts, parsed.occurrences, config.requiredNames, resolver, returnAsFragments);
  }
  // The string fast paths expect nulls in the placeholder slots rather than fixed replacements.
  if (config.resolveMissing !== undefined) return createGeneralRenderer(parts, entries, returnAsFragments);

  if (!returnAsFragments) {
    if (placeholderCount === 1) {
      var entry = entries[0];
      var prefix = '';
      var suffix = '';
      for (var i = 0; i < entry.positions[0]; i++) prefix += parts[i];
      for (var j = entry.positions[0] + 1; j < parts.length; j++) suffix += parts[j];
      return createSingleString(entry.name, prefix, suffix);
    }
    if (entries.length === 1) return createRepeatedString(entries[0].name, splitLiterals(parts));
    if (placeholderCount === entries.length) {
      if (entries.length === 2) return createDoubleString(entries[0].name, entries[1].name, splitLiterals(parts));
      if (entries.length === 3)
        return createTripleString(entries[0].name, entries[1].name, entries[2].name, splitLiterals(parts));
    }
  }
  return createGeneralRenderer(parts, entries, returnAsFragments);
}

// One literal scanner defines both rendering and inspection semantics.
/**
 * Renders the compiled template using supplied values.
 * Uses the options selected during compilation. Each distinct name is read once per
 * call, in template order; repeated objects may be converted at each output position.
 * Only own enumerable string-named properties supply values. Constant templates never
 * inspect the collection. Output is not HTML-escaped or sanitised.
 * @callback Renderer
 * @param {*} [values] An object or array supplying values. Nullish inputs, primitives and functions used as the collection count as absent.
 * @returns {string|Array} The rendered string or a fresh raw-fragment array, as selected at compilation. String mode converts resolved values; `null` and `undefined` contribute empty text. Fragments preserve values and object identities.
 * @throws {Error} A `MissingValueError` for the first absent required name, with `code: "ERR_TEMPLATE_MISSING_VALUE"` and `placeholderName`.
 * @throws {TypeError} If a symbol is converted to string output. Resolver, referenced getter, proxy-trap and conversion errors propagate unchanged.
 * @example
 * const greet = template("Hello ${name}!");
 * greet({ name: "Guest" });    // => "Hello Guest!"
 * greet();                       // => "Hello !"
 * @see https://github.com/fishgoldworks/go-template-fn/blob/master/docs/API.md#renderervalues
 */

function parseTemplate(strTemplate, start, config) {
  var startTag = config.startTag;
  var endTag = config.endTag;
  var resolveMissing = config.resolveMissing;
  var hasResolver = typeof resolveMissing === 'function';
  var parts = [];
  var entries = [];
  var occurrences = hasResolver || config.requiredNames !== undefined ? [] : null;
  var replacement = resolveMissing === undefined ? null : resolveMissing;
  // A null prototype makes every string, including __proto__, a data key.
  var positionsByName = Object.create(null);
  var offset = 0;
  var end, name, positions;
  var placeholderCount = 0;

  while (start !== -1) {
    end = strTemplate.indexOf(endTag, start + startTag.length);
    if (end === -1) break;

    if (start > offset) parts.push(strTemplate.substring(offset, start));
    name = strTemplate.substring(start + startTag.length, end).trim();
    if (name.length > 0) {
      positions = positionsByName[name];
      if (positions === undefined) {
        positions = positionsByName[name] = [];
        entries.push({ name: name, positions: positions });
      }
      positions.push(parts.length);
      if (occurrences) {
        occurrences.push({ name: name, position: parts.length });
      }
      if (hasResolver) {
        parts.push(strTemplate.substring(start, end + endTag.length));
      } else {
        parts.push(replacement);
      }
      placeholderCount++;
    }
    offset = end + endTag.length;
    start = strTemplate.indexOf(startTag, offset);
  }

  // Only the consumed-input cursor owns the tail, even after an unmatched tag.
  if (offset < strTemplate.length) {
    parts.push(strTemplate.substring(offset));
  }

  checkRequiredNames(config.requiredNames, positionsByName);
  return { parts: parts, entries: entries, placeholderCount: placeholderCount, occurrences: occurrences };
}

function readOptions(strTemplate, options) {
  if (strTemplate !== null && strTemplate !== undefined && typeof strTemplate !== 'string') {
    throw new TypeError('template: strTemplate must be a string, null, or undefined');
  }
  if (options !== null && options !== undefined && (typeof options !== 'object' || Array.isArray(options))) {
    throw new TypeError('template: options must be an object, null, or undefined');
  }

  if (options == null) return DEFAULT_OPTIONS;

  var startTag = DEFAULT_START_TAG;
  var endTag = DEFAULT_END_TAG;
  var option;

  // Snapshot each option once, including accessor-backed options.
  option = options.startTag;
  if (option !== undefined) startTag = option;
  option = options.endTag;
  if (option !== undefined) endTag = option;
  var outputMode = options.outputMode;
  if (outputMode === undefined) outputMode = 'string';
  var requiredNames = options.requiredNames;
  var resolveMissing = options.resolveMissing;
  if ('returnAsFragments' in options) {
    throw new TypeError('template: returnAsFragments was replaced by outputMode ("string" or "fragments")');
  }
  if (typeof startTag !== 'string' || startTag.length === 0) {
    throw new TypeError('template: startTag must be a nonempty string');
  }
  if (typeof endTag !== 'string' || endTag.length === 0) {
    throw new TypeError('template: endTag must be a nonempty string');
  }
  if (outputMode !== 'string' && outputMode !== 'fragments') {
    throw new TypeError('template: outputMode must be "string" or "fragments"');
  }

  if (resolveMissing !== undefined && typeof resolveMissing !== 'string' && typeof resolveMissing !== 'function') {
    throw new TypeError('template: resolveMissing must be a string or a function');
  }
  return {
    startTag: startTag,
    endTag: endTag,
    outputMode: outputMode,
    requiredNames: snapshotRequiredNames(requiredNames),
    resolveMissing: resolveMissing
  };
}

function snapshotRequiredNames(names) {
  if (names === undefined || names === 'all') return names;
  if (!Array.isArray(names)) throw new TypeError('template: requiredNames must be "all" or an array of names');
  var length = names.length;
  if (length === 0) return undefined;
  var required = Object.create(null);
  for (var i = 0; i < length; i++) {
    var name = names[i];
    if (typeof name !== 'string') throw new TypeError('template: requiredNames entries must be strings');
    required[name] = true;
  }
  return required;
}

function checkRequiredNames(requiredNames, positionsByName) {
  if (requiredNames === undefined || requiredNames === 'all') return;
  for (var name in requiredNames) {
    if (positionsByName === undefined || positionsByName[name] === undefined) {
      throw new TypeError('template: requiredNames contains an unknown placeholder ' + JSON.stringify(name));
    }
  }
}

// Keep renderer closures separate from the compiler so fast paths retain only their
// own immutable data, rather than the parser's other arrays and bookkeeping.
function createConstantString(text) {
  return function () {
    return text;
  };
}

function createConstantFragments(parts) {
  return function () {
    return parts.slice();
  };
}

function createSingleString(name, prefix, suffix) {
  var empty = prefix + suffix;
  return function (values) {
    var value;
    if (values != null && typeof values === 'object' && propertyIsEnumerable.call(values, name)) {
      value = values[name];
    }
    // concat, unlike + or String(value), preserves join's string hint and symbol errors.
    return value === null || value === undefined ? empty : prefix.concat(value, suffix);
  };
}

// Literal segments are merged only for string output; raw fragment boundaries remain intact.
function splitLiterals(parts) {
  var literals = [];
  var text = '';
  for (var i = 0; i < parts.length; i++) {
    if (parts[i] === null) {
      literals.push(text);
      text = '';
    } else {
      text += parts[i];
    }
  }
  literals.push(text);
  return literals;
}

function createRepeatedString(name, literals) {
  var empty;
  return function (values) {
    var value;
    if (values != null && typeof values === 'object' && propertyIsEnumerable.call(values, name)) {
      value = values[name];
    }
    if (value === null || value === undefined) {
      if (empty === undefined) empty = literals.join('');
      return empty;
    }
    // Only known primitive types use the separator shortcut. Strict nullish
    // checks also avoid treating HTMLDDA browser objects as missing values.
    // Primitive values have no observable per-occurrence coercion.
    var type = typeof value;
    if (type === 'string' || type === 'number' || type === 'boolean' || type === 'bigint' || type === 'symbol') {
      return literals.join(value);
    }
    // Objects/functions must still be converted independently at each output position.
    var fragments = new Array(literals.length * 2 - 1);
    fragments[0] = literals[0];
    for (var i = 1; i < literals.length; i++) {
      fragments[i * 2 - 1] = value;
      fragments[i * 2] = literals[i];
    }
    return fragments.join('');
  };
}

function createDoubleString(name0, name1, literals) {
  return function (values) {
    var a, b;
    if (values != null && typeof values === 'object') {
      if (propertyIsEnumerable.call(values, name0)) a = values[name0];
      if (propertyIsEnumerable.call(values, name1)) b = values[name1];
    }
    // Resolve all properties before conversion, including when an earlier value is a symbol.
    return literals[0].concat(
      a === null || a === undefined ? '' : a,
      literals[1],
      b === null || b === undefined ? '' : b,
      literals[2]
    );
  };
}

function createTripleString(name0, name1, name2, literals) {
  return function (values) {
    var a, b, c;
    if (values != null && typeof values === 'object') {
      if (propertyIsEnumerable.call(values, name0)) a = values[name0];
      if (propertyIsEnumerable.call(values, name1)) b = values[name1];
      if (propertyIsEnumerable.call(values, name2)) c = values[name2];
    }
    return literals[0].concat(
      a === null || a === undefined ? '' : a,
      literals[1],
      b === null || b === undefined ? '' : b,
      literals[2],
      c === null || c === undefined ? '' : c,
      literals[3]
    );
  };
}

function createGeneralRenderer(parts, entries, returnAsFragments) {
  var empty;
  return function (values) {
    if (values == null || typeof values !== 'object') {
      if (returnAsFragments) return parts.slice();
      if (empty === undefined) empty = parts.join('');
      return empty;
    }
    var fragments = parts.slice();
    // Visit only referenced names. Never enumerate the caller's entire object.
    for (var i = 0; i < entries.length; i++) {
      var entry = entries[i];
      if (propertyIsEnumerable.call(values, entry.name)) {
        var value = values[entry.name];
        for (var j = 0; j < entry.positions.length; j++) {
          fragments[entry.positions[j]] = value;
        }
      }
    }
    return returnAsFragments ? fragments : fragments.join('');
  };
}

function createResolvingRenderer(parts, occurrences, requiredNames, resolveMissing, returnAsFragments) {
  return function (values) {
    var hasValues = values != null && typeof values === 'object';
    var fragments = parts.slice();
    var resolved = Object.create(null);
    for (var i = 0; i < occurrences.length; i++) {
      var occurrence = occurrences[i];
      var name = occurrence.name;
      var position = occurrence.position;
      // Remember the value or absence observed at the first occurrence, even after callbacks mutate values.
      if (!propertyIsEnumerable.call(resolved, name)) {
        resolved[name] = hasValues && propertyIsEnumerable.call(values, name) ? values[name] : MISSING_VALUE;
      }
      var value = resolved[name];
      if (value !== MISSING_VALUE) {
        fragments[position] = value;
      } else if (requiredNames === 'all' || (requiredNames && requiredNames[name])) {
        throw missingValueError(name);
      } else if (resolveMissing) {
        fragments[position] = resolveMissing(name, parts[position]);
      }
    }
    // As with supplied values, conversion follows all property reads and resolver calls.
    return returnAsFragments ? fragments : fragments.join('');
  };
}

function missingValueError(name) {
  var error = new Error('template: missing value for placeholder ' + JSON.stringify(name));
  error.name = 'MissingValueError';
  error.code = 'ERR_TEMPLATE_MISSING_VALUE';
  error.placeholderName = name;
  return error;
}

/**
 * Renders a template once using supplied values.
 * Compiles and renders on each call. There is no implicit cache.
 * The named import `render` is the same function.
 * @param {string|null|undefined} [strTemplate] Template text. Nullish text produces empty output; other non-string inputs are rejected.
 * @param {*} [values] Own enumerable values. Nullish inputs, primitives and functions used as the collection count as absent; referenced getters can run.
 * @param {Object|null} [options] The compilation options accepted by `template()`, including delimiters, `outputMode`, `requiredNames` and `resolveMissing`.
 * @returns {string|Array} The rendered string or a fresh raw-fragment array, as selected by `outputMode`. Fragments preserve values and object identities.
 * @throws {TypeError} If compilation inputs are invalid or a symbol is converted to string output.
 * @throws {Error} A `MissingValueError` for the first absent required name. Option, getter, resolver, proxy-trap and conversion errors propagate unchanged.
 * @example
 * const text = "Hello ${name}";
 * const values = { name: "Guest" };
 * template.render(text, values);   // => "Hello Guest"
 * @see https://github.com/fishgoldworks/go-template-fn/blob/master/docs/API.md#templaterendertext-values-options
 */
function render(strTemplate, values, options) {
  return compileTemplate(strTemplate, options, false)(values);
}

// Keep only the names so a specialised renderer does not retain parser position arrays.
function attachInspection(renderer, entries) {
  var names = [];
  if (entries) {
    for (var i = 0; i < entries.length; i++) names.push(entries[i].name);
  }

  var namesDescriptor = Object.create(null);
  namesDescriptor.get = function () {
    return names.slice();
  };
  Object.defineProperty(renderer, 'placeholderNames', namesDescriptor);

  var missingDescriptor = Object.create(null);
  missingDescriptor.value = function findMissingNames(values) {
    if (values === null || typeof values !== 'object') {
      throw new TypeError('template: findMissingNames values must be an object');
    }

    var missing = [];
    for (var i = 0; i < names.length; i++) {
      if (!propertyIsEnumerable.call(values, names[i])) missing.push(names[i]);
    }
    return missing;
  };
  Object.defineProperty(renderer, 'findMissingNames', missingDescriptor);

  return renderer;
}

// Install an own property before the explicit assignment used by Node's CommonJS named-import detection.
var renderDescriptor = Object.create(null);
renderDescriptor.value = render;
renderDescriptor.enumerable = true;
renderDescriptor.writable = true;
Object.defineProperty(template, 'render', renderDescriptor);
module.exports = template;
module.exports.render = render;
renderDescriptor.writable = false;
Object.defineProperty(template, 'render', renderDescriptor);

// Callable CommonJS subpaths also support named imports emitted by older compilers.
Object.defineProperty(render, 'render', renderDescriptor);

var compilerDescriptor = Object.create(null);
compilerDescriptor.value = template;
compilerDescriptor.enumerable = true;
compilerDescriptor.writable = true;
Object.defineProperty(template, 'template', compilerDescriptor);
module.exports.template = template;
compilerDescriptor.writable = false;
Object.defineProperty(template, 'template', compilerDescriptor);
