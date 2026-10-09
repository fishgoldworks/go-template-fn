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

    var parts = [];
    var entries = [];
    // A null prototype makes every string, including __proto__, a data key.
    var positionsByName = Object.create(null);
    var offset = 0;
    var start, end, name, positions;

    if (strTemplate != null) {
        while ((start = strTemplate.indexOf(startTag, offset)) !== -1) {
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
            }
            offset = end + endTag.length;
        }

        // Only the consumed-input cursor owns the tail, even after an unmatched tag.
        // Preserve the established [""] fragment result for an empty string template.
        if (offset < strTemplate.length || strTemplate.length === 0) {
            parts.push(strTemplate.substring(offset));
        }
    }

    if (entries.length === 0) {
        if (returnAsFragments) {
            return function () { return parts.slice(); };
        }
        var constant = parts.join("");
        return function () { return constant; };
    }

    return function (values) {
        var fragments = parts.slice();
        if (values != null && typeof values === "object") {
            // Visit only referenced names. Never enumerate the caller's entire object.
            for (var i = 0; i < entries.length; i++) {
                var entry = entries[i];
                if (propertyIsEnumerable.call(values, entry.name)) {
                    var value = values[entry.name];
                    // Repeated placeholders share one lookup, but keep raw references.
                    for (var j = 0; j < entry.positions.length; j++) {
                        fragments[entry.positions[j]] = value;
                    }
                }
            }
        }
        return returnAsFragments ? fragments : fragments.join("");
    };
}

module.exports = template;
