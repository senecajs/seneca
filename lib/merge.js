"use strict";
/* Copyright © 2026 Richard Rodger and other contributors, MIT License. */
Object.defineProperty(exports, "__esModule", { value: true });
exports.merge_in_place = merge_in_place;
// Merge `src` into `base`, and into the objects inside it, so that every
// reference to one of them sees the change. A value of `src` replaces that
// of `base`, a property that `src` does not have is kept, and an array
// takes the length of that of `src`.
//
// The data of a plugin holds the plugin options, which may have anything
// in them. A Seneca instance is taken as it is, and is not merged into.
// Two objects are merged once, however often they refer to each other.
function merge_in_place(base, src) {
    const merged = new WeakMap();
    if (is_object(base) && is_object(src)) {
        walk(base, src);
    }
    function walk(base, src) {
        // Also an end to a cycle: an object merged with itself is unchanged.
        if (base === src || merged.get(base)?.has(src)) {
            return;
        }
        if (!merged.has(base)) {
            merged.set(base, new WeakSet());
        }
        merged.get(base)?.add(src);
        if (Array.isArray(base) && Array.isArray(src)) {
            for (let i = 0; i < src.length; i++) {
                // An item that is an object, or null, is not replaced by one that
                // is not an object.
                if ('object' !== typeof base[i] || is_object(src[i])) {
                    base[i] = null === base[i] ? null : merge_value(base[i], src[i]);
                }
            }
            base.length = src.length;
            return;
        }
        for (const key of Object.keys(base)) {
            if (void 0 !== src[key]) {
                base[key] = merge_value(base[key], src[key]);
            }
        }
        for (const key of Object.keys(src)) {
            if (void 0 === base[key]) {
                base[key] = src[key];
            }
        }
    }
    function merge_value(baseval, srcval) {
        if (!is_object(baseval) ||
            !is_object(srcval) ||
            baseval.isSeneca ||
            srcval.isSeneca) {
            return srcval;
        }
        walk(baseval, srcval);
        return baseval;
    }
}
function is_object(val) {
    return null != val && 'object' === typeof val;
}
//# sourceMappingURL=merge.js.map