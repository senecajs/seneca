/* Copyright © 2010-2022 Richard Rodger and other contributors, MIT License. */
'use strict';
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.OWN_ERROR = exports.TRACE_ACTION = exports.TRACE_SYNC = exports.TRACE_END = exports.TRACE_START = exports.TRACE_VERSION = exports.TRACE_TAG = exports.TRACE_INSTANCE = exports.TRACE_ID = exports.TRACE_PATTERN = exports.error = exports.tagnid = exports.print = void 0;
exports.pins = pins;
exports.find_gubu_shape = find_gubu_shape;
exports.message_props_shape = message_props_shape;
exports.promiser = promiser;
exports.stringify = stringify;
exports.wrap_error = wrap_error;
exports.make_plugin_key = make_plugin_key;
exports.parse_jsonic = parse_jsonic;
exports.pattern = pattern;
exports.pincanon = pincanon;
exports.has_glob = has_glob;
exports.find_pattern = find_pattern;
exports.hold_pattern = hold_pattern;
exports.holds_pattern = holds_pattern;
exports.noop = noop;
exports.clean = clean;
exports.deep = deep;
exports.each = each;
exports.makedie = makedie;
exports.make_standard_act_log_entry = make_standard_act_log_entry;
exports.make_standard_err_log_entry = make_standard_err_log_entry;
exports.resolve_option = resolve_option;
exports.autoincr = autoincr;
exports.make_callpoint = make_callpoint;
exports.make_trace_desc = make_trace_desc;
exports.history = history;
exports.idnid = idnid;
exports.inspect = inspect;
exports.msgstr = msgstr;
exports.jsonic_stringify = jsonic_stringify;
const util_1 = __importDefault(require("util"));
const eraro_1 = __importDefault(require("eraro"));
const fast_safe_stringify_1 = __importDefault(require("fast-safe-stringify"));
const jsonic_1 = __importDefault(require("jsonic"));
const nid_1 = __importDefault(require("nid"));
const shape_1 = require("shape");
const errors_1 = require("./errors");
const print_1 = require("./print");
// Untyped modules.
const DefaultsDeep = require('lodash.defaultsdeep');
// eraro does not export the type of its error makers.
const error = (0, eraro_1.default)({
    package: 'seneca',
    msgmap: errors_1.messages,
    override: true,
});
exports.error = error;
function pins(inpin) {
    return (Array.isArray(inpin) ? inpin : [inpin])
        .reduce((a, p) => (a.push('string' === typeof p ? p.split(';').map(pp => (0, jsonic_1.default)(pp)) : p), a), [])
        .filter((n) => null != n)
        .flat();
}
function promiser(context, callback) {
    if ('function' === typeof context && null == callback) {
        callback = context;
    }
    else {
        callback = callback.bind(context);
    }
    return new Promise((resolve, reject) => {
        callback((err, out) => {
            return err ? reject(err) : resolve(out);
        });
    });
}
function stringify(...args) {
    return fast_safe_stringify_1.default(...args);
}
function wrap_error(err, code, details) {
    if (err.seneca) {
        throw err;
    }
    else {
        throw error(err, code, details);
    }
}
function make_plugin_key(plugin, origtag) {
    if (null == plugin) {
        throw error('missing_plugin_name');
    }
    let name = null == plugin.name ? plugin : plugin.name;
    let tag = null == plugin.tag ? (null == origtag ? '' : origtag) : plugin.tag;
    if ('number' === typeof name) {
        name = '' + name;
    }
    if ('number' === typeof tag) {
        tag = '' + tag;
    }
    if ('' == name || 'string' !== typeof name) {
        throw error('bad_plugin_name', { name: name });
    }
    let m = name.match(/^([a-zA-Z@][a-zA-Z0-9.~_\-/]*)\$([a-zA-Z0-9.~_-]+)$/);
    if (m) {
        name = m[1];
        tag = m[2];
    }
    // Allow file paths, but ...
    if (!name.match(/^(\.|\/|\\|\w:)/)) {
        // ... anything else should be well-formed
        if (!name.match(/^[a-zA-Z@][a-zA-Z0-9.~_\-/]*$/) || 1024 < name.length) {
            throw error('bad_plugin_name', { name: name });
        }
    }
    if ('' != tag && (!tag.match(/^[a-zA-Z0-9.~_-]+$/) || 1024 < tag.length)) {
        throw error('bad_plugin_tag', { tag: tag });
    }
    let key = name + (tag ? '$' + tag : '');
    return key;
}
const tagnid = (0, nid_1.default)({ length: 3, alphabet: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' });
exports.tagnid = tagnid;
// Wraps Nid so the generated id never starts with a digit. These ids
// are often embedded directly (unquoted) into jsonic pattern strings,
// e.g. seneca.post('foo:bar,id:'+id) - if the id happens to look like
// a number (e.g. '1e2'), jsonic parses it as a number (100) instead of
// a string, silently corrupting the id. See
// https://github.com/senecajs/seneca/issues/935
function idnid(opts) {
    const gen = (0, nid_1.default)(opts);
    const alphabet = (opts && opts.alphabet) || '0123456789abcdefghijklmnopqrstuvwxyz';
    const letters = alphabet.split('').filter((c) => !/[0-9]/.test(c));
    // Nothing sensible to do if the alphabet has no letters at all -
    // fall back to the raw generator rather than looping forever.
    if (0 === letters.length) {
        return gen;
    }
    return function () {
        let id = gen();
        if (/^[0-9]/.test(id)) {
            const letter = letters[Math.floor(Math.random() * letters.length)];
            id = letter + id.slice(1);
        }
        return id;
    };
}
function parse_jsonic(str, code) {
    code = code || 'bad_jsonic';
    try {
        return null == str ? null : (0, jsonic_1.default)(str);
    }
    catch (e) {
        throw error(code, {
            argstr: str,
            syntax: e.message,
            line: e.lineNumber,
            col: e.columnNumber,
        });
    }
}
// Convert pattern object into a normalized jsonic String.
function pattern(patobj) {
    if ('string' === typeof patobj) {
        return patobj;
    }
    patobj = patobj || {};
    let sb = [];
    Object.keys(patobj).forEach((k) => {
        let v = patobj[k];
        if (!~k.indexOf('$') && 'function' != typeof v && 'object' != typeof v) {
            sb.push(k + ':' + v);
        }
    });
    sb.sort();
    return sb.join(',');
}
function pincanon(inpin) {
    if ('string' == typeof inpin) {
        return pattern((0, jsonic_1.default)(inpin));
    }
    else if (Array.isArray(inpin)) {
        let pin = inpin.map(pincanon);
        pin.sort();
        return pin.join(';');
    }
    else {
        return pattern(inpin);
    }
}
// A pattern value with one of these characters is a glob, or is the `*`
// that takes any value.
const GLOB = /[*?]/;
// In a glob, `**` is a star itself and `*?` a question mark itself. A
// glob that has either may not match its own text.
const ESCAPE = /\*[*?]/;
// The key of the pattern that Seneca added each piece of router data
// for: the definition of an action, or the list of the subscriptions of
// a pattern.
const KEYS = new WeakMap();
// True if a pattern has a glob, or the `*`, among its values.
function has_glob(patobj) {
    for (const key of Object.keys(patobj || {})) {
        const val = patobj[key];
        if ('string' === typeof val && GLOB.test(val)) {
            return true;
        }
    }
    return false;
}
// The properties of an object that are those of a pattern: the ones that
// are set to a string, a number or a boolean.
//
// With `rules`, the object and function values of `patobj` are the
// validation rules of an action pattern, and are passed over. Without,
// no pattern has such a value, and the answer is undefined.
function pattern_pairs(patobj, rules) {
    const pairs = {};
    for (const key of Object.keys(patobj || {})) {
        const val = patobj[key];
        const kind = typeof val;
        // A property that is not set is not part of a pattern.
        if (null == val) {
            continue;
        }
        if ('string' === kind || 'number' === kind || 'boolean' === kind) {
            // Defined, as an assignment to `__proto__` would not make one.
            Object.defineProperty(pairs, key, {
                value: val,
                enumerable: true,
                writable: true,
                configurable: true,
            });
        }
        else if (!(rules && ('object' === kind || 'function' === kind))) {
            return undefined;
        }
    }
    return pairs;
}
// What tells a pattern from every other: its property names, in order,
// each with the text of its value, as a router compares them.
function pattern_key(pairs) {
    const names = Object.keys(pairs).sort();
    const parts = [];
    for (let nI = 0; nI < names.length; nI++) {
        parts.push(names[nI], String(pairs[names[nI]]));
    }
    return JSON.stringify(parts);
}
// Note the pattern that a router now holds this data for. Call it after
// each `router.add`.
function hold_pattern(patobj, data) {
    const pairs = pattern_pairs(patobj);
    if (pairs && null != data && 'object' === typeof data) {
        KEYS.set(data, pattern_key(pairs));
    }
}
// True if this data is held for exactly this pattern, false if it is
// held for another, and undefined if Seneca did not add it.
function holds_pattern(data, patobj, rules) {
    const key = KEYS.get(data);
    const pairs = pattern_pairs(patobj, rules);
    return void 0 === key ? undefined : !!pairs && key === pattern_key(pairs);
}
// The data that a router holds for the pattern with exactly these
// properties. The answer is undefined when the router does not hold that
// pattern, and null when that cannot be told: the caller then looks the
// pattern up as it was before, by matching it as a message. `rules` is
// as for `pattern_pairs`.
//
// A router's `find` takes a message, and a pattern is not always found
// by matching it as one. The glob of a pattern is then text like any
// other, which a different glob may match, and a pattern that the router
// does not hold may be matched by a glob, or a `*`, of one that it does.
// So the router is asked for every pattern with these property names
// that takes these values, and the one that was added for this very
// pattern is picked out. The router itself is asked each time, as it may
// be shared between instances, or changed by its owner.
function find_pattern(router, patobj, rules) {
    const pairs = pattern_pairs(patobj, rules);
    if (!pairs) {
        return undefined;
    }
    const key = pattern_key(pairs);
    const found = router.find(pairs, true, true);
    let known = true;
    for (let fI = 0; fI < found.length; fI++) {
        const foundkey = KEYS.get(found[fI]);
        if (key === foundkey) {
            return found[fI];
        }
        known = known && void 0 !== foundkey;
    }
    // Data that Seneca did not add, in a router that was supplied with it:
    // the pattern that it is for is not known.
    if (!known) {
        return null;
    }
    // A pattern takes its own values, so it would have been among those
    // found, unless one of its globs has an escape. Only then is the router
    // asked to list its patterns, which takes time in proportion to them.
    const escape = Object.keys(pairs).some((name) => 'string' === typeof pairs[name] && ESCAPE.test(pairs[name]));
    return escape ? list_pattern(router, pairs) : undefined;
}
// As find_pattern, by a listing of the router.
function list_pattern(router, pairs) {
    const names = Object.keys(pairs);
    let entries;
    // A router cannot list more than some thousands of property names, nor
    // ask for a glob of some hundred thousand characters.
    try {
        // The patterns with these property names and no others. A `*` asks
        // for any value, so the values are compared as well.
        entries = router.list(pairs, true);
    }
    catch (err) {
        return null;
    }
    for (let eI = 0; eI < entries.length; eI++) {
        const match = entries[eI].match;
        if (Object.keys(match).length === names.length &&
            names.every((name) => String(pairs[name]) === String(match[name]))) {
            return entries[eI].data;
        }
    }
    return undefined;
}
function noop() { }
// remove any props containing $
function clean(obj, opts) {
    if (null == obj)
        return obj;
    let out = Array.isArray(obj) ? [] : {};
    let pn = Object.getOwnPropertyNames(obj);
    for (let i = 0; i < pn.length; i++) {
        let p = pn[i];
        if ('$' != p[p.length - 1]) {
            out[p] = obj[p];
        }
    }
    return out;
}
// rightmost wins
function deep(...argsarr) {
    // Lodash uses the reverse order to apply defaults than the deep API.
    argsarr = argsarr.reverse();
    // Add an empty object to the front of the args.  Defaults will be written
    // to this empty object.
    argsarr.unshift({});
    return DefaultsDeep.apply(null, argsarr);
}
// Print action result
const print = print_1.Print.print;
exports.print = print;
// Iterate over arrays or objects
function each(collect, func) {
    if (null == collect || null == func) {
        return null;
    }
    if (Array.isArray(collect)) {
        return collect.forEach(func);
    }
    else {
        Object.keys(collect).forEach((k) => func(collect[k], k));
    }
}
function makedie(instance, ctxt) {
    ctxt = Object.assign(ctxt, instance.die ? instance.die.context : {});
    let diecount = 0;
    let die = function (err) {
        let so = instance.options();
        let test = so.test;
        // undead is only for testing, do not use in production
        let undead = (so.debug && so.debug.undead) || (err && err.undead);
        let full = (so.debug && so.debug.print && 'full' === so.debug.print.fatal) || false;
        let print_env = (so.debug && so.debug.print.env) || false;
        // A fatal error, reported by the die of this or another instance
        // (such as a plugin delegate), is already closing the instance. An
        // error raised while it closes, such as an action of a plugin still
        // loading, is a consequence of it and is not reported again. This is
        // checked first, as the second failure can come through this same die
        // (two plugins used by one instance), which is not a death loop.
        const dying_private = (instance.root || instance).private$;
        if (dying_private && dying_private.dying) {
            instance.log.debug({
                kind: 'fatal',
                case: 'dying',
                code: err && err.code,
                notice: err && err.message,
            });
            return;
        }
        if (0 < diecount) {
            if (!undead) {
                throw error(err, '[DEATH LOOP] die count: ' + diecount);
            }
            return;
        }
        else {
            diecount++;
        }
        try {
            if (!err) {
                err = new Error('unknown');
            }
            else if (!so.error.identify(err)) {
                err = new Error('string' === typeof err ? err : inspect(err));
            }
            err.fatal$ = true;
            // The report printed in test mode is redacted like log entries.
            const redactor = instance.private$ && instance.private$.redact;
            const redact = redactor || ((val) => val);
            const redact_argv = (redactor && redactor.argv) || ((val) => val);
            let logdesc = {
                kind: ctxt.txt || 'fatal',
                level: ctxt.level || 'fatal',
                plugin: ctxt.plugin,
                tag: ctxt.tag,
                id: ctxt.id,
                code: err.code || 'fatal',
                notice: err.message,
                err: err,
                callpoint: ctxt.callpoint && ctxt.callpoint(),
            };
            instance.log.fatal(logdesc);
            // Credentials in URLs inside the message or stack are replaced too.
            const report_err = redact(err);
            let stack = report_err.stack || '';
            stack = stack
                .substring(stack.indexOf('\n') + 5)
                .replace(/\n\s+/g, '\n               ');
            let procdesc = 'pid=' +
                process.pid +
                ', arch=' +
                process.arch +
                ', platform=' +
                process.platform +
                (!full ? '' : ', path=' + process.execPath) +
                ', argv=' +
                inspect(redact_argv(process.argv)).replace(/\n/g, '') +
                (!full
                    ? ''
                    : !print_env
                        ? ''
                        : ', env=' +
                            inspect(redact(Object.assign({}, process.env))).replace(/\n/g, ''));
            let when = new Date();
            let clean_details = null;
            let stderrmsg = '\n\n' +
                '=== SENECA FATAL ERROR ===' +
                '\nMESSAGE   :::  ' +
                report_err.message +
                '\nCODE      :::  ' +
                err.code +
                '\nINSTANCE  :::  ' +
                instance.toString() +
                '\nDETAILS   :::  ' +
                inspect(redact(full
                    ? err.details
                    : ((clean_details = clean(err.details) || {}),
                        delete clean_details.instance,
                        clean_details)), { depth: so.debug.print.depth }).replace(/\n/g, '\n               ') +
                '\nSTACK     :::  ' +
                stack +
                '\nWHEN      :::  ' +
                when.toISOString() +
                ', ' +
                when.getTime() +
                '\nLOG       :::  ' +
                jsonic_stringify(redact(logdesc)) +
                '\nNODE      :::  ' +
                process.version +
                ', ' +
                process.title +
                (!full
                    ? ''
                    : ', ' +
                        inspect(process.versions).replace(/\s+/g, ' ') +
                        ', ' +
                        inspect(process.features).replace(/\s+/g, ' ') +
                        ', ' +
                        inspect(process.moduleLoadList).replace(/\s+/g, ' ')) +
                '\nPROCESS   :::  ' +
                procdesc +
                '\nFOLDER    :::  ' +
                process.env.PWD;
            if (so.errhandler) {
                so.errhandler.call(instance, err);
            }
            if (instance.flags.closed) {
                return;
            }
            if (!undead) {
                // The instance will not become ready: pending ready calls are
                // dropped (close still waits for pending actions).
                const root_private = (instance.root || instance).private$;
                if (root_private) {
                    root_private.dying = true;
                    if (root_private.ready_list) {
                        root_private.ready_list.length = 0;
                    }
                }
                instance.act('sys:seneca,info:fatal,closing$:true', { err: err });
                instance.close(
                // terminate process, err (if defined) is from seneca.close
                function (close_err) {
                    if (!undead) {
                        process.nextTick(function () {
                            if (close_err) {
                                instance.log.fatal({
                                    kind: 'close',
                                    err: inspect(close_err),
                                });
                            }
                            if (test) {
                                if (close_err) {
                                    print_1.Print.internal_err(close_err);
                                }
                                print_1.Print.internal_err(stderrmsg);
                                print_1.Print.internal_err('\nSENECA TERMINATED at ' +
                                    new Date().toISOString() +
                                    '. See above for error report.\n');
                            }
                            so.system.exit(1);
                        });
                    }
                });
            }
            // make sure we close down within options.death_delay seconds
            if (!undead) {
                let killtimer = setTimeout(function () {
                    instance.log.fatal({ kind: 'close', timeout: true });
                    if (so.test) {
                        print_1.Print.internal_err(stderrmsg);
                        print_1.Print.internal_err('\n\nSENECA TERMINATED (on timeout) at ' +
                            new Date().toISOString() +
                            '.\n\n');
                    }
                    so.system.exit(2);
                }, so.death_delay);
                if (killtimer.unref) {
                    killtimer.unref();
                }
            }
        }
        catch (panic) {
            this.log.fatal({
                kind: 'panic',
                panic: inspect(panic),
                orig: arguments[0],
            });
            if (so.test) {
                let msg = '\n\n' +
                    'Seneca Panic\n' +
                    '============\n\n' +
                    panic.stack +
                    '\n\nOriginal Error:\n' +
                    (arguments[0] && arguments[0].stack
                        ? arguments[0].stack
                        : arguments[0]);
                print_1.Print.internal_err(msg);
            }
        }
    };
    die.context = ctxt;
    return die;
}
function make_standard_act_log_entry(actdef, msg, meta, origmsg, ctxt) {
    let transport = origmsg.transport$ || {};
    let callmeta = meta || msg.meta$ || {};
    let prior = callmeta.prior || {};
    actdef = actdef || {};
    return Object.assign({
        actid: callmeta.id,
        msg: msg,
        meta: meta,
        entry: prior.entry,
        prior: prior.chain,
        gate: origmsg.gate$,
        caller: origmsg.caller$,
        actdef: actdef,
        // these are transitional as need to be updated
        // to standard transport metadata
        client: actdef.client,
        listen: !!transport.origin,
        transport: transport,
    }, ctxt);
}
function make_standard_err_log_entry(err, ctxt) {
    if (!err)
        return ctxt;
    if (err.details && ctxt && ctxt.caller) {
        err.details.caller = ctxt.caller;
    }
    let entry = Object.assign({
        notice: err.message,
        code: err.code,
        err: err,
    }, ctxt);
    return entry;
}
function resolve_option(value, options) {
    return 'function' === typeof value ? value(options) : value;
}
function autoincr() {
    let counter = 0;
    return function () {
        return counter++;
    };
}
function inspect(val, opts) {
    return util_1.default.inspect(val, opts);
}
// Callpoint resolver. Indicates location in calling code.
function make_callpoint(active) {
    return function callpoint(override) {
        if (active || override) {
            return error.callpoint(new Error(), [
                '/ordu.js',
                '/seneca/seneca.js',
                '/seneca/lib/',
                '/lodash.js',
            ]);
        }
        else {
            return void 0;
        }
    };
}
function make_trace_desc(meta) {
    return [
        meta.pattern,
        meta.id,
        meta.instance,
        meta.tag,
        meta.version,
        meta.start,
        meta.end,
        meta.sync,
        meta.action,
    ];
}
// Stringify message for logs, debugging and errors. 
function msgstr(msg, len = 111) {
    let str = inspect(clean(msg))
        .replace(/\n/g, '');
    str = str.substring(0, len) +
        (len < str.length ? '...' : '');
    return str;
}
function jsonic_strify(val, opts, depth) {
    depth++;
    if (null == val)
        return 'null';
    var type = Object.prototype.toString.call(val).charAt(8);
    if ('F' === type && !opts.showfunc)
        return null;
    // WARNING: output may not be jsonically parsable!
    if (opts.custom) {
        if (Object.prototype.hasOwnProperty.call(val, 'toString')) {
            return val.toString();
        }
        else if (Object.prototype.hasOwnProperty.call(val, 'inspect')) {
            return val.inspect();
        }
    }
    var out, i = 0, j, k;
    if ('N' === type) {
        return isNaN(val) ? 'null' : val.toString();
    }
    else if ('O' === type) {
        out = [];
        if (depth <= opts.depth) {
            j = 0;
            for (let i in val) {
                if (j >= opts.maxitems)
                    break;
                var pass = true;
                for (k = 0; k < opts.exclude.length && pass; k++) {
                    pass = !~i.indexOf(opts.exclude[k]);
                }
                pass = pass && !opts.omit[i];
                let str = jsonic_strify(val[i], opts, depth);
                if (null != str && pass) {
                    var n = i.match(/^[a-zA-Z0-9_$]+$/) ? i : JSON.stringify(i);
                    out.push(n + ':' + str);
                    j++;
                }
            }
        }
        return '{' + out.join(',') + '}';
    }
    else if ('A' === type) {
        out = [];
        if (depth <= opts.depth) {
            for (; i < val.length && i < opts.maxitems; i++) {
                let str = jsonic_strify(val[i], opts, depth);
                if (null != str) {
                    out.push(str);
                }
            }
        }
        return '[' + out.join(',') + ']';
    }
    else {
        var valstr = val.toString();
        if (~" \"'\r\n\t,}]".indexOf(valstr[0]) ||
            !~valstr.match(/,}]/) ||
            ~" \r\n\t".indexOf(valstr[valstr.length - 1])) {
            valstr = "'" + valstr.replace(/'/g, "\\'") + "'";
        }
        return valstr;
    }
}
// Legacy Jsonic stringify
function jsonic_stringify(val, callopts) {
    try {
        callopts = callopts || {};
        var opts = {};
        opts.showfunc = callopts.showfunc || callopts.f || false;
        opts.custom = callopts.custom || callopts.c || false;
        opts.depth = callopts.depth || callopts.d || 3;
        opts.maxitems = callopts.maxitems || callopts.mi || 11;
        opts.maxchars = callopts.maxchars || callopts.mc || 111;
        opts.exclude = callopts.exclude || callopts.x || ['$'];
        var omit = callopts.omit || callopts.o || [];
        opts.omit = {};
        for (var i = 0; i < omit.length; i++) {
            opts.omit[omit[i]] = true;
        }
        var str = jsonic_strify(val, opts, 0);
        str = null == str ? '' : str.substring(0, opts.maxchars);
        return str;
    }
    catch (e) {
        return 'ERROR: jsonic_stringify: ' + e + ' input was: ' + JSON.stringify(val);
    }
}
const TRACE_PATTERN = 0;
exports.TRACE_PATTERN = TRACE_PATTERN;
const TRACE_ID = 1;
exports.TRACE_ID = TRACE_ID;
const TRACE_INSTANCE = 2;
exports.TRACE_INSTANCE = TRACE_INSTANCE;
const TRACE_TAG = 3;
exports.TRACE_TAG = TRACE_TAG;
const TRACE_VERSION = 4;
exports.TRACE_VERSION = TRACE_VERSION;
const TRACE_START = 5;
exports.TRACE_START = TRACE_START;
const TRACE_END = 6;
exports.TRACE_END = TRACE_END;
const TRACE_SYNC = 7;
exports.TRACE_SYNC = TRACE_SYNC;
const TRACE_ACTION = 8;
exports.TRACE_ACTION = TRACE_ACTION;
// Marks a reply callback that handles the action error itself: the error
// handler (option errhandler) is not called for it, so it cannot consume
// the error. Internal, used by the plugin init action.
const OWN_ERROR = Symbol('seneca.own_error');
exports.OWN_ERROR = OWN_ERROR;
function history(opts) {
    return new ActHistory(opts);
}
class ActHistory {
    _total = 0;
    _list = [];
    _map = {};
    _prune_interval;
    constructor(opts) {
        let self = this;
        opts = opts || {};
        if (opts.prune) {
            this._prune_interval = setInterval(function () {
                self.prune(Date.now());
            }, opts.interval || 100);
            if (this._prune_interval.unref) {
                this._prune_interval.unref();
            }
        }
    }
    stats() {
        return {
            total: this._total,
        };
    }
    add(obj) {
        this._map[obj.id] = obj;
        let i = this._list.length - 1;
        if (i < 0 || this._list[i].timelimit <= obj.timelimit) {
            this._list.push(obj);
        }
        else {
            i = this.place(obj.timelimit);
            this._list.splice(i, 0, obj);
        }
    }
    place(timelimit) {
        let i = this._list.length;
        let s = 0;
        let e = i;
        if (0 === this._list.length) {
            return 0;
        }
        do {
            i = Math.floor((s + e) / 2);
            if (timelimit > this._list[i].timelimit) {
                s = i + 1;
                i = s;
            }
            else if (timelimit < this._list[i].timelimit) {
                e = i;
            }
            else {
                i++;
                break;
            }
        } while (s < e);
        return i;
    }
    prune(timelimit) {
        let i = this.place(timelimit);
        if (0 <= i && i <= this._list.length) {
            for (let j = 0; j < i; j++) {
                delete this._map[this._list[j].id];
            }
            this._list = this._list.slice(i);
        }
    }
    get(id) {
        return this._map[id] || null;
    }
    list() {
        return this._list;
    }
    close() {
        if (this._prune_interval) {
            clearInterval(this._prune_interval);
        }
    }
    toString() {
        return inspect({
            total: this._total,
            map: this._map,
            list: this._list,
        });
    }
    [util_1.default.inspect.custom]() {
        return this.toString();
    }
}
// The props argument of act, add, prior, sub and fix: a pattern string or a
// message object. Shape's One validates a copy and returns the copy, so the
// caller's object, and objects inside it such as custom$, would lose their
// identity. Check validates the value in place; Fault keeps the message One
// produced.
function message_props_shape() {
    return (0, shape_1.Fault)('Value "$VALUE" for property "$PATH" does not satisfy one of: String, Object', (0, shape_1.Check)((v) => 'string' === typeof v ||
        (null != v && 'object' === typeof v && !Array.isArray(v))));
}
// Seneca 4 validates with shape, which does not recognise shapes built with
// gubu. Returns the path of the first gubu shape in value, or null, so that
// a plugin or action using gubu fails with a clear error.
function find_gubu_shape(value, path = '', seen = new Set()) {
    if (null == value || ('object' !== typeof value && 'function' !== typeof value)) {
        return null;
    }
    if (seen.has(value))
        return null;
    seen.add(value);
    if ('function' === typeof value) {
        return null != value.gubu ? (path || '(root)') : null;
    }
    if (null != value.$ && 'object' === typeof value.$ && Object.hasOwn(value.$, 'gubu$')) {
        return path || '(root)';
    }
    const proto = Object.getPrototypeOf(value);
    if (!Array.isArray(value) && null != proto && Object.prototype !== proto) {
        return null;
    }
    for (const key of Object.keys(value)) {
        const found = find_gubu_shape(value[key], path ? path + '.' + key : key, seen);
        if (null != found)
            return found;
    }
    return null;
}
//# sourceMappingURL=common.js.map