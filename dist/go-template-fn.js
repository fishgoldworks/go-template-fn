/*! go-template-fn v2.0.0

MIT License

Copyright (c) 2022 Michael Ko

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
(function webpackUniversalModuleDefinition(root, factory) {
	if(typeof exports === 'object' && typeof module === 'object')
		module.exports = factory();
	else if(typeof define === 'function' && define.amd)
		define([], factory);
	else if(typeof exports === 'object')
		exports["template"] = factory();
	else
		root["template"] = factory();
})(this, () => {
return /******/ (() => { // webpackBootstrap
/******/ 	var __webpack_modules__ = ([
/* 0 */
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

module.exports = __webpack_require__(1);


/***/ }),
/* 1 */
/***/ ((module) => {

"use strict";
/*
 * Copyright (c) 2022 Michael Ko
 * SPDX-License-Identifier: MIT
 * See LICENSE.md for the licence text.
 */



var DEFAULT_START_TAG = '${';
var DEFAULT_END_TAG = '}';
var propertyIsEnumerable = Object.prototype.propertyIsEnumerable;
// Private, read-only by convention; never passed to user code or returned publicly.
var DEFAULT_OPTIONS = {
  startTag: DEFAULT_START_TAG,
  endTag: DEFAULT_END_TAG,
  returnAsFragments: false,
  missing: 'empty'
};

/**
 * Creates a reusable renderer that replaces literal placeholders with supplied values.
 * Compile once, then call the returned renderer with different values. Names are literal
 * property names; no expressions are evaluated and output is not HTML-escaped.
 * @param {string|null|undefined} [strTemplate] Template text. Nullish text produces empty output; other non-string inputs are rejected without conversion.
 * @param {Object|null} [options] Non-array compilation options. Recognised properties are read once, including inherited properties; unknown properties are ignored.
 * @param {string} [options.startTag="${"] Nonempty literal opening delimiter.
 * @param {string} [options.endTag="}"] Nonempty literal closing delimiter.
 * @param {boolean} [options.returnAsFragments=false] If `true`, the renderer returns a fresh array of raw values instead of a string.
 * @param {"empty"|"preserve"|"throw"} [options.missing="empty"] Policy for absent own enumerable properties. Supplied `null` and `undefined` properties are present.
 * @returns {Function} A reusable `renderer(values?)` that returns a string by default or a fresh raw-fragment array when `returnAsFragments` is `true`. Compilation does not read any values.
 * @throws {TypeError} If text, options or recognised option values are invalid.
 * Errors from option getters and proxy traps propagate unchanged. Missing-value and value-conversion errors occur when the renderer is called.
 * @see Renderer
 * @example
 * const greet = template("Hello, ${name}");
 * greet({ name: "John" });           // => "Hello, John"
 * @example <caption>Custom tags</caption>
 * const greet = template("Hello, <%name%>", {
 *   startTag: "<%", endTag: "%>"
 * });
 * greet({ name: "John" });           // => "Hello, John"
 * @example <caption>Raw fragments</caption>
 * const greet = template("Hello, ${name}! You've turned ${age} today.", {
 *   returnAsFragments: true
 * });
 * greet({ name: "John", age: 20 });  // => ["Hello, ", "John", "! You've turned ", 20, " today."]
 * @since 1.0.0
 * @see https://github.com/koyote130708/go-template-fn/blob/master/docs/API.md#templatetext-options
 */
function template(strTemplate, options) {
  var config = readOptions(strTemplate, options, true);
  var startTag = config.startTag;
  var endTag = config.endTag;
  var returnAsFragments = config.returnAsFragments;
  var missing = config.missing;
  var start = strTemplate == null ? -1 : strTemplate.indexOf(startTag);
  if (start === -1) {
    if (returnAsFragments) return createConstantFragments(strTemplate == null ? [] : [strTemplate]);
    return createConstantString(strTemplate == null ? '' : strTemplate);
  }

  var parsed = parseTemplate(strTemplate, startTag, endTag, start, missing === 'preserve');
  var parts = parsed.parts;
  var entries = parsed.entries;
  var placeholderCount = parsed.placeholderCount;

  if (entries.length === 0) {
    return returnAsFragments ? createConstantFragments(parts) : createConstantString(parts.join(''));
  }

  // Select non-default policies at compile time; the default hot paths are unchanged.
  if (missing === 'throw') return createThrowingRenderer(parts, entries, returnAsFragments);
  if (missing === 'preserve') return createGeneralRenderer(parts, entries, returnAsFragments);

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
 * @returns {string|Array} The rendered string by default, or a fresh raw-fragment array when compiled with `returnAsFragments: true`. String mode converts supplied values; `null` and `undefined` contribute empty text. Fragments preserve values and object identities.
 * @throws {Error} A `MissingValueError` for the first absent name under `missing: "throw"`, with `code: "ERR_TEMPLATE_MISSING_VALUE"` and `placeholderName`.
 * @throws {TypeError} If a symbol is converted to string output. Referenced getter, proxy-trap and conversion errors propagate unchanged.
 * @example
 * const greet = template("Hello ${name}!");
 * greet({ name: "Michael" });    // => "Hello Michael!"
 * greet();                       // => "Hello !"
 * @see https://github.com/koyote130708/go-template-fn/blob/master/docs/API.md#renderervalues
 */

function parseTemplate(strTemplate, startTag, endTag, start, preserveMarkers, namesOnly) {
  // Inspection collects unique names without retaining literals or occurrence positions.
  // The delimiter search, trimming and consumed-input cursor stay shared with rendering.
  var parts = namesOnly ? null : [];
  var entries = [];
  // A null prototype makes every string, including __proto__, a data key.
  var positionsByName = Object.create(null);
  var offset = 0;
  var end, name, positions;
  var placeholderCount = 0;

  while (start !== -1) {
    end = strTemplate.indexOf(endTag, start + startTag.length);
    if (end === -1) break;

    if (!namesOnly && start > offset) parts.push(strTemplate.substring(offset, start));
    name = strTemplate.substring(start + startTag.length, end).trim();
    if (name.length > 0) {
      if (namesOnly) {
        if (positionsByName[name] === undefined) {
          positionsByName[name] = true;
          entries.push(name);
        }
      } else {
        positions = positionsByName[name];
        if (positions === undefined) {
          positions = positionsByName[name] = [];
          entries.push({ name: name, positions: positions });
        }
        positions.push(parts.length);
        parts.push(preserveMarkers ? strTemplate.substring(start, end + endTag.length) : null);
        placeholderCount++;
      }
    }
    offset = end + endTag.length;
    start = strTemplate.indexOf(startTag, offset);
  }

  // Only the consumed-input cursor owns the tail, even after an unmatched tag.
  if (!namesOnly && offset < strTemplate.length) {
    parts.push(strTemplate.substring(offset));
  }

  return namesOnly ? entries : { parts: parts, entries: entries, placeholderCount: placeholderCount };
}

// Inspectors read delimiters only; output-option getters are deliberately untouched.
function readOptions(strTemplate, options, rendering) {
  if (strTemplate !== null && strTemplate !== undefined && typeof strTemplate !== 'string') {
    throw new TypeError('template: strTemplate must be a string, null, or undefined');
  }
  if (options !== null && options !== undefined && (typeof options !== 'object' || Array.isArray(options))) {
    throw new TypeError('template: options must be an object, null, or undefined');
  }

  if (options == null) return DEFAULT_OPTIONS;

  var startTag = DEFAULT_START_TAG;
  var endTag = DEFAULT_END_TAG;
  var returnAsFragments = false;
  var missing = 'empty';
  var option;

  // Snapshot each option once, including accessor-backed options.
  option = options.startTag;
  if (option !== undefined) startTag = option;
  option = options.endTag;
  if (option !== undefined) endTag = option;
  if (rendering) {
    option = options.returnAsFragments;
    if (option !== undefined) returnAsFragments = option;
    option = options.missing;
    if (option !== undefined) missing = option;
  }
  if (typeof startTag !== 'string' || startTag.length === 0) {
    throw new TypeError('template: startTag must be a nonempty string');
  }
  if (typeof endTag !== 'string' || endTag.length === 0) {
    throw new TypeError('template: endTag must be a nonempty string');
  }
  if (typeof returnAsFragments !== 'boolean') {
    throw new TypeError('template: returnAsFragments must be a boolean');
  }

  if (missing !== 'empty' && missing !== 'preserve' && missing !== 'throw') {
    throw new TypeError('template: missing must be "empty", "preserve", or "throw"');
  }
  return { startTag: startTag, endTag: endTag, returnAsFragments: returnAsFragments, missing: missing };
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

// Strict rendering resolves distinct names sequentially, stopping at the first absent
// property. Like the default path, it never converts values until resolution completes.
function createThrowingRenderer(parts, entries, returnAsFragments) {
  return function (values) {
    if (values == null || typeof values !== 'object') throw missingValueError(entries[0].name);
    var fragments = parts.slice();
    for (var i = 0; i < entries.length; i++) {
      var entry = entries[i];
      if (!propertyIsEnumerable.call(values, entry.name)) throw missingValueError(entry.name);
      var value = values[entry.name];
      for (var j = 0; j < entry.positions.length; j++) {
        fragments[entry.positions[j]] = value;
      }
    }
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
 * Performs `template(strTemplate, options)(values)`. Each call compiles the text again;
 * there is no implicit cache. The named import `render` is the same function.
 * @param {string|null|undefined} [strTemplate] Template text. Nullish text produces empty output; other non-string inputs are rejected.
 * @param {*} [values] Own enumerable values. Nullish inputs, primitives and functions used as the collection count as absent; referenced getters can run.
 * @param {Object|null} [options] The compilation options accepted by `template()`, including delimiters, `missing` and `returnAsFragments`.
 * @returns {string|Array} The rendered string, or a fresh raw-fragment array when `returnAsFragments` is `true`. Fragments preserve values and object identities.
 * @throws {TypeError} If compilation inputs are invalid or a symbol is converted to string output.
 * @throws {Error} A `MissingValueError` for the first absent name under `missing: "throw"`. Option, getter, proxy-trap and conversion errors propagate unchanged.
 * @example
 * const text = "Hello ${name}";
 * const values = { name: "Michael" };
 * template.render(text, values);   // => "Hello Michael"
 * @see https://github.com/koyote130708/go-template-fn/blob/master/docs/API.md#templaterendertext-values-options
 */
function render(strTemplate, values, options) {
  return template(strTemplate, options)(values);
}

/**
 * Returns the unique placeholder names used by a template.
 * Names are trimmed and listed once in first-occurrence order, without rendering values.
 * Empty markers are ignored and unfinished markers remain literal.
 * Only delimiter options are read; rendering-only options and their getters are ignored.
 * @param {string|null|undefined} [strTemplate] Template text. Nullish text has no placeholders; other non-string inputs are rejected.
 * @param {Object|null} [options] Non-array delimiter options. `startTag` defaults to `"${"` and `endTag` to `"}"`; both must be nonempty strings.
 * @returns {string[]} A fresh array of unique, trimmed names in first-occurrence order, or `[]` when there are no complete, nonempty placeholders.
 * @throws {TypeError} If text or delimiter options are invalid. Errors from option getters and proxy traps propagate unchanged.
 * @example
 * const text = "${ name } / ${name} / ${orderId}";
 * template.getPlaceholderNames(text);  // => ["name", "orderId"]
 * @see https://github.com/koyote130708/go-template-fn/blob/master/docs/API.md#templategetplaceholdernamestext-options
 */
function getPlaceholderNames(strTemplate, options) {
  var config = readOptions(strTemplate, options, false);
  var start = strTemplate == null ? -1 : strTemplate.indexOf(config.startTag);
  if (start === -1) return [];
  return parseTemplate(strTemplate, config.startTag, config.endTag, start, false, true);
}

/**
 * Returns the placeholder names missing from the supplied values.
 * A name is present only for an own enumerable property, even when its value is `null`
 * or `undefined`. Inspects descriptors without invoking ordinary value getters or
 * converting values; proxy descriptor traps can run. Presence at inspection time does
 * not guarantee that a later render succeeds. No inputs are mutated.
 * @param {string|null|undefined} [strTemplate] Template text. Nullish text has no placeholders; other non-string inputs are rejected.
 * @param {*} [values] Values to inspect. Nullish inputs, primitives and functions used as the collection count as entirely absent.
 * @param {Object|null} [options] Non-array delimiter options. `startTag` defaults to `"${"` and `endTag` to `"}"`. Rendering-only options and their getters are ignored.
 * @returns {string[]} A fresh array of unique missing names in first-occurrence order, or `[]` when every referenced name is present or there are no placeholders.
 * @throws {TypeError} If text or delimiter options are invalid. Errors from option getters, option proxy traps and value descriptor traps propagate unchanged.
 * @example
 * const text = "${name} / ${orderId}";
 * const values = { name: "Michael" };
 * template.getMissingPlaceholderNames(text, values);   // => ["orderId"]
 * @see https://github.com/koyote130708/go-template-fn/blob/master/docs/API.md#templategetmissingplaceholdernamestext-values-options
 */
function getMissingPlaceholderNames(strTemplate, values, options) {
  var names = getPlaceholderNames(strTemplate, options);
  if (values == null || typeof values !== 'object') return names;
  var missing = [];
  for (var i = 0; i < names.length; i++) {
    if (!propertyIsEnumerable.call(values, names[i])) missing.push(names[i]);
  }
  return missing;
}

// Explicit CommonJS assignments also expose statically detectable named Node ESM exports.
// Keep the callable default export and helper identities unchanged.
module.exports = template;
module.exports.render = render;
module.exports.getPlaceholderNames = getPlaceholderNames;
module.exports.getMissingPlaceholderNames = getMissingPlaceholderNames;


/***/ })
/******/ 	]);
/************************************************************************/
/******/ 	// The module cache
/******/ 	const __webpack_module_cache__ = {};
/******/ 	
/******/ 	// The require function
/******/ 	function __webpack_require__(moduleId) {
/******/ 		// Check if module is in cache
/******/ 		const cachedModule = __webpack_module_cache__[moduleId];
/******/ 		if (cachedModule !== undefined) {
/******/ 			return cachedModule.exports;
/******/ 		}
/******/ 		// Create a new module (and put it into the cache)
/******/ 		const module = __webpack_module_cache__[moduleId] = {
/******/ 			// no module.id needed
/******/ 			// no module.loaded needed
/******/ 			exports: {}
/******/ 		};
/******/ 	
/******/ 		// Execute the module function
/******/ 		__webpack_modules__[moduleId](module, module.exports, __webpack_require__);
/******/ 	
/******/ 		// Return the exports of the module
/******/ 		return module.exports;
/******/ 	}
/******/ 	
/************************************************************************/
/******/ 	
/******/ 	// startup
/******/ 	// Load entry module and return exports
/******/ 	// This entry module used 'module' so it can't be inlined
/******/ 	let __webpack_exports__ = __webpack_require__(0);
/******/ 	
/******/ 	return __webpack_exports__;
/******/ })()
;
});