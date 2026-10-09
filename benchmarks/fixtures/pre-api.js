/*
 * Copyright (c) 2022 Michael Ko
 * SPDX-License-Identifier: LGPL-3.0-only
 * See LICENSE.md for the license text.
 */

"use strict";

var DEFAULT_START_TAG = "${";
var DEFAULT_END_TAG = "}";
var propertyIsEnumerable = Object.prototype.propertyIsEnumerable;

/**
 * Creates a compiled template function that can interpolate values into placeholders in the template.
 * @param {string|null|undefined} strTemplate The string template to compile. Nullish inputs produce empty output.
 * @param {Object|null} [options] The compilation options.
 * @param {string} [options.startTag="${"] The nonempty literal start tag for a placeholder.
 * @param {string} [options.endTag="}"] The nonempty literal end tag for a placeholder.
 * @param {boolean} [options.returnAsFragments=false] If `true`, returns the output as an array of fragments; if `false`, joins the fragments and returns as a concatenated string.
 * @returns {Function} A renderer accepting own enumerable object/array values.
 * Reads each distinct name once in template order. Missing values render as empty text
 * (null slots in fragment mode); incomplete placeholders remain literal.
 * @throws {TypeError} If the template or compilation options have invalid types.
 * @throws {Error} Errors from option getters are propagated unchanged.
 * @example
 * const greet = template("Hello, ${name}");
 * 
 * greet({ name: "John" }); // => Hello, John
 * 
 * @example <caption>Custom tags</caption>
 * const greet = template("Hello, <%name%>", {startTag: "<%", endTag: "%>"});
 * 
 * greet({ name: "John" }); // => Hello, John
 * 
 * @example <caption>Returning the result as a fragments array</caption>
 * const greet = template("Hello, ${name}! You've turned ${age} today.", { returnAsFragments: true });
 * greet({ name: "John", age: 20 }); // => ["Hello, ", "John", "! You've turned ", 20, " today."]
 * @since 1.0.0
 */
function template(strTemplate, options) {
    if (strTemplate != null && typeof strTemplate !== "string") {
        throw new TypeError("template: strTemplate must be a string, null, or undefined");
    }
    if (options != null && (typeof options !== "object" || Array.isArray(options))) {
        throw new TypeError("template: options must be an object, null, or undefined");
    }

    var startTag = DEFAULT_START_TAG;
    var endTag = DEFAULT_END_TAG;
    var returnAsFragments = false;
    var option;

    // Snapshot each option once, including accessor-backed options.
    if (options != null) {
        option = options.startTag;
        if (option !== undefined) startTag = option;
        option = options.endTag;
        if (option !== undefined) endTag = option;
        option = options.returnAsFragments;
        if (option !== undefined) returnAsFragments = option;
    }
    if (typeof startTag !== "string" || startTag.length === 0) {
        throw new TypeError("template: startTag must be a nonempty string");
    }
    if (typeof endTag !== "string" || endTag.length === 0) {
        throw new TypeError("template: endTag must be a nonempty string");
    }
    if (typeof returnAsFragments !== "boolean") {
        throw new TypeError("template: returnAsFragments must be a boolean");
    }

    var start = strTemplate == null ? -1 : strTemplate.indexOf(startTag);
    if (start === -1) {
        if (returnAsFragments) return createConstantFragments(strTemplate == null ? [] : [strTemplate]);
        return createConstantString(strTemplate == null ? "" : strTemplate);
    }

    var parts = [];
    var entries = [];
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
            parts.push(null);
            placeholderCount++;
        }
        offset = end + endTag.length;
        start = strTemplate.indexOf(startTag, offset);
    }

    // Only the consumed-input cursor owns the tail, even after an unmatched tag.
    if (offset < strTemplate.length) {
        parts.push(strTemplate.substring(offset));
    }

    if (entries.length === 0) {
        return returnAsFragments ? createConstantFragments(parts) : createConstantString(parts.join(""));
    }

    if (!returnAsFragments) {
        if (placeholderCount === 1) {
            var entry = entries[0];
            var prefix = "";
            var suffix = "";
            for (var i = 0; i < entry.positions[0]; i++) prefix += parts[i];
            for (var j = entry.positions[0] + 1; j < parts.length; j++) suffix += parts[j];
            return createSingleString(entry.name, prefix, suffix);
        }
        if (entries.length === 1) return createRepeatedString(entries[0].name, splitLiterals(parts));
        if (placeholderCount === entries.length) {
            if (entries.length === 2) return createDoubleString(entries[0].name, entries[1].name, splitLiterals(parts));
            if (entries.length === 3) return createTripleString(entries[0].name, entries[1].name, entries[2].name, splitLiterals(parts));
        }
    }
    return createGeneralRenderer(parts, entries, returnAsFragments);
}

// Keep renderer closures separate from the compiler so fast paths retain only their
// own immutable data, rather than the parser's other arrays and bookkeeping.
function createConstantString(text) {
    return function () { return text; };
}

function createConstantFragments(parts) {
    return function () { return parts.slice(); };
}

function createSingleString(name, prefix, suffix) {
    var empty = prefix + suffix;
    return function (values) {
        var value;
        if (values != null && typeof values === "object" && propertyIsEnumerable.call(values, name)) {
            value = values[name];
        }
        // concat, unlike + or String(value), preserves join's string hint and symbol errors.
        return (value === null || value === undefined) ? empty : prefix.concat(value, suffix);
    };
}

// Literal segments are merged only for string output; raw fragment boundaries remain intact.
function splitLiterals(parts) {
    var literals = [];
    var text = "";
    for (var i = 0; i < parts.length; i++) {
        if (parts[i] === null) {
            literals.push(text);
            text = "";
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
        if (values != null && typeof values === "object" && propertyIsEnumerable.call(values, name)) {
            value = values[name];
        }
        if ((value === null || value === undefined)) {
            if (empty === undefined) empty = literals.join("");
            return empty;
        }
        // Only known primitive types use the separator shortcut. Strict nullish
        // checks also avoid treating HTMLDDA browser objects as missing values.
        // Primitive values have no observable per-occurrence coercion.
        var type = typeof value;
        if (type === "string" || type === "number" || type === "boolean" || type === "bigint" || type === "symbol") {
            return literals.join(value);
        }
        // Objects/functions must still be converted independently at each output position.
        var fragments = new Array(literals.length * 2 - 1);
        fragments[0] = literals[0];
        for (var i = 1; i < literals.length; i++) {
            fragments[i * 2 - 1] = value;
            fragments[i * 2] = literals[i];
        }
        return fragments.join("");
    };
}

function createDoubleString(name0, name1, literals) {
    return function (values) {
        var a, b;
        if (values != null && typeof values === "object") {
            if (propertyIsEnumerable.call(values, name0)) a = values[name0];
            if (propertyIsEnumerable.call(values, name1)) b = values[name1];
        }
        // Resolve all properties before conversion, including when an earlier value is a symbol.
        return literals[0].concat((a === null || a === undefined) ? "" : a, literals[1], (b === null || b === undefined) ? "" : b, literals[2]);
    };
}

function createTripleString(name0, name1, name2, literals) {
    return function (values) {
        var a, b, c;
        if (values != null && typeof values === "object") {
            if (propertyIsEnumerable.call(values, name0)) a = values[name0];
            if (propertyIsEnumerable.call(values, name1)) b = values[name1];
            if (propertyIsEnumerable.call(values, name2)) c = values[name2];
        }
        return literals[0].concat((a === null || a === undefined) ? "" : a, literals[1], (b === null || b === undefined) ? "" : b, literals[2], (c === null || c === undefined) ? "" : c, literals[3]);
    };
}

function createGeneralRenderer(parts, entries, returnAsFragments) {
    var empty;
    return function (values) {
        if (values == null || typeof values !== "object") {
            if (returnAsFragments) return parts.slice();
            if (empty === undefined) empty = parts.join("");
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
        return returnAsFragments ? fragments : fragments.join("");
    };
}

module.exports = template;
