/* Copyright © 2010-2022 Richard Rodger and other contributors, MIT License. */
'use strict'


import Util from 'util'

import Eraro from 'eraro'
import Stringify from 'fast-safe-stringify'
import { Jsonic } from '@tabnas/jsonic'
import Nid from 'nid'
import { Check, Fault } from 'shape'

import { messages } from './errors'
import { Print } from './print'

// Untyped modules.
const DefaultsDeep: (...objs: any[]) => any = require('lodash.defaultsdeep')



// eraro does not export the type of its error makers.
const error: ReturnType<typeof Eraro> = Eraro({
  package: 'seneca',
  msgmap: messages,
  override: true,
})


function pins(inpin: any): Record<string, any>[] {
  return (Array.isArray(inpin) ? inpin : [inpin])
    .reduce((a: any, p: any) => (a.push(
      'string' === typeof p ? p.split(';').map(pp => Jsonic(pp)) : p
    ), a), [])
    .filter((n: any) => null != n)
    .flat()
}


function promiser(context: any, callback?: any) {
  if ('function' === typeof context && null == callback) {
    callback = context
  } else {
    callback = callback.bind(context)
  }

  return new Promise((resolve, reject) => {
    callback((err: any, out: any) => {
      return err ? reject(err) : resolve(out)
    })
  })
}


function stringify(...args: any) {
  return (Stringify as any)(...args)
}


function wrap_error(
  err: any,
  code?: string,
  details?: Record<string, any>,
): never {
  if (err.seneca) {
    throw err
  } else {
    throw error(err, code, details)
  }
}


function make_plugin_key(plugin: any, origtag?: any) {
  if (null == plugin) {
    throw error('missing_plugin_name')
  }

  let name = null == plugin.name ? plugin : plugin.name
  let tag = null == plugin.tag ? (null == origtag ? '' : origtag) : plugin.tag

  if ('number' === typeof name) {
    name = '' + name
  }

  if ('number' === typeof tag) {
    tag = '' + tag
  }

  if ('' == name || 'string' !== typeof name) {
    throw error('bad_plugin_name', { name: name })
  }

  let m = name.match(/^([a-zA-Z@][a-zA-Z0-9.~_\-/]*)\$([a-zA-Z0-9.~_-]+)$/)
  if (m) {
    name = m[1]
    tag = m[2]
  }

  // Allow file paths, but ...
  if (!name.match(/^(\.|\/|\\|\w:)/)) {
    // ... anything else should be well-formed
    if (!name.match(/^[a-zA-Z@][a-zA-Z0-9.~_\-/]*$/) || 1024 < name.length) {
      throw error('bad_plugin_name', { name: name })
    }
  }

  if ('' != tag && (!tag.match(/^[a-zA-Z0-9.~_-]+$/) || 1024 < tag.length)) {
    throw error('bad_plugin_tag', { tag: tag })
  }

  let key = name + (tag ? '$' + tag : '')

  return key
}


const tagnid = Nid({ length: 3, alphabet: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' })


// Wraps Nid so the generated id never starts with a digit. These ids
// are often embedded directly (unquoted) into jsonic pattern strings,
// e.g. seneca.post('foo:bar,id:'+id) - if the id happens to look like
// a number (e.g. '1e2'), jsonic parses it as a number (100) instead of
// a string, silently corrupting the id. See
// https://github.com/senecajs/seneca/issues/935
function idnid(opts?: any) {
  const gen = Nid(opts)
  const alphabet: string =
    (opts && opts.alphabet) || '0123456789abcdefghijklmnopqrstuvwxyz'
  const letters = alphabet.split('').filter((c: string) => !/[0-9]/.test(c))

  // Nothing sensible to do if the alphabet has no letters at all -
  // fall back to the raw generator rather than looping forever.
  if (0 === letters.length) {
    return gen
  }

  return function () {
    let id = gen()
    if (/^[0-9]/.test(id)) {
      const letter = letters[Math.floor(Math.random() * letters.length)]
      id = letter + id.slice(1)
    }
    return id
  }
}


function parse_jsonic(str: any, code: any) {
  code = code || 'bad_jsonic'

  try {
    return null == str ? null : Jsonic(str)
  }
  catch (e: any) {
    throw error(code, {
      argstr: str,
      syntax: e.message,
      line: e.lineNumber,
      col: e.columnNumber,
    })
  }
}


// The text of a name or a string value in the text of a pattern: as it
// is where Jsonic reads that back as the same string, and in double quotes
// where it does not. The string '1' is written "1", as 1 is a number.
const PLAIN = /^(?!(?:true|false|null)$)[A-Za-z_@*][\w@*.-]*$/

function jsonic_text(str: string, name?: boolean): string {
  if (PLAIN.test(str)) {
    return str
  }

  try {
    // Another property follows, so that nothing here can take it in.
    const back: any = Jsonic((name ? str + ':0' : 'a:' + str) + ',b$:0')

    if (
      2 === Object.keys(back).length &&
      0 === back.b$ &&
      (name ? 0 === back[str] : str === back.a)
    ) {
      return str
    }
  }
  catch (e: any) {
    // Not Jsonic as it is.
  }

  return JSON.stringify(str)
}


// Convert pattern object into a normalized jsonic String. Jsonic reads it
// back as the same values, each in its type.
function pattern(patobj: any) {
  if ('string' === typeof patobj) {
    return patobj
  }

  patobj = patobj || {}
  let sb: any = []

  Object.keys(patobj).forEach((k) => {
    let v = patobj[k]
    if (!~k.indexOf('$') && 'function' != typeof v && 'object' != typeof v) {
      sb.push(
        jsonic_text(k, true) + ':' + ('string' === typeof v ? jsonic_text(v) : v),
      )
    }
  })

  sb.sort()

  return sb.join(',')
}


function pincanon(inpin: any) {
  if ('string' == typeof inpin) {
    return pattern(Jsonic(inpin))
  } else if (Array.isArray(inpin)) {
    let pin: any = inpin.map(pincanon)
    pin.sort()
    return pin.join(';')
  } else {
    return pattern(inpin)
  }
}


// The first property of a pattern that has no value a pattern can hold,
// and that value as text, or null if there is none. An object or a
// function is a validation rule, or is refused elsewhere.
function bad_pattern_value(patobj: any): { key: string, value: string } | null {
  for (const key of Object.keys(patobj || {})) {
    const val = patobj[key]

    if (null == val || ('number' === typeof val && !Number.isFinite(val))) {
      return { key, value: String(val) }
    }
  }

  return null
}


// The properties of an object that are those of a pattern: the ones that
// are set to a string, a number or a boolean.
//
// With `rules`, the object and function values of `patobj` are the
// validation rules of an action pattern, and are passed over. Without,
// no pattern has such a value, and the answer is undefined.
function pattern_pairs(patobj: any, rules?: boolean): any {
  const pairs: any = {}

  for (const key of Object.keys(patobj || {})) {
    const val = patobj[key]
    const kind = typeof val

    // A property that has no value is not part of a pattern.
    if (null == val || ('number' === kind && !Number.isFinite(val))) {
      continue
    }

    if ('string' === kind || 'number' === kind || 'boolean' === kind) {
      // Defined, as an assignment to `__proto__` would not make one.
      Object.defineProperty(pairs, key, {
        value: val,
        enumerable: true,
        writable: true,
        configurable: true,
      })
    }
    else if (!(rules && ('object' === kind || 'function' === kind))) {
      return undefined
    }
  }

  return pairs
}


// Refuse a pattern that has a property with no value a pattern can hold.
// `method` is the Seneca method that was given the pattern.
function check_pattern_values(method: string, patobj: any): void {
  const err = pattern_value_error(method, patobj)

  if (err) {
    throw err
  }
}


function pattern_value_error(method: string, patobj: any): any {
  const bad = bad_pattern_value(patobj)

  return null == bad ? null : error('pattern_value', {
    method,
    key: bad.key,
    value: bad.value,
    pattern: pattern(pattern_pairs(patobj, true)),
  })
}


// The patterns that a router holds which have the properties of this one.
// `method` is as for `check_pattern_values`.
function list_patterns(router: any, method: string, patobj: any): any[] {
  const part = null == patobj ? {} : patobj

  if ('object' !== typeof part || Array.isArray(part)) {
    return []
  }

  check_pattern_values(method, part)

  const pairs = pattern_pairs(part)

  return pairs ? router.list(pairs).map((entry: any) => entry.pattern) : []
}


// The data that a router holds for exactly this pattern, or null. This is
// not `find`, which takes a message: matched as one, a pattern with a
// glob may find another, and one that is not held may match a glob, or a
// `*`, of one that is. `rules` is as for `pattern_pairs`.
function get_pattern(router: any, patobj: any, rules?: boolean): any {
  const pairs = pattern_pairs(patobj, rules)
  return pairs ? router.get(pairs) : null
}


function noop() { }


// remove any props containing $
function clean(obj: any, opts?: any) {
  if (null == obj) return obj

  let out: any = Array.isArray(obj) ? [] : {}

  let pn = Object.getOwnPropertyNames(obj)
  for (let i = 0; i < pn.length; i++) {
    let p = pn[i]

    if ('$' != p[p.length - 1]) {
      out[p] = obj[p]
    }
  }

  return out
}


// rightmost wins
function deep(...argsarr: any) {
  // Lodash uses the reverse order to apply defaults than the deep API.
  argsarr = argsarr.reverse()

  // Add an empty object to the front of the args.  Defaults will be written
  // to this empty object.
  argsarr.unshift({})

  return DefaultsDeep.apply(null, argsarr)
}


// Print action result
const print = Print.print


// Iterate over arrays or objects
function each(collect: any, func: any) {
  if (null == collect || null == func) {
    return null
  }

  if (Array.isArray(collect)) {
    return collect.forEach(func)
  } else {
    Object.keys(collect).forEach((k) => func(collect[k], k))
  }
}


function makedie(instance: any, ctxt: any) {
  ctxt = Object.assign(ctxt, instance.die ? instance.die.context : {})

  let diecount = 0

  let die = function(this: any, err: any) {
    let so = instance.options()
    let test = so.test

    // undead is only for testing, do not use in production
    let undead = (so.debug && so.debug.undead) || (err && err.undead)
    let full =
      (so.debug && so.debug.print && 'full' === so.debug.print.fatal) || false
    let print_env = (so.debug && so.debug.print.env) || false

    // A fatal error, reported by the die of this or another instance
    // (such as a plugin delegate), is already closing the instance. An
    // error raised while it closes, such as an action of a plugin still
    // loading, is a consequence of it and is not reported again. This is
    // checked first, as the second failure can come through this same die
    // (two plugins used by one instance), which is not a death loop.
    const dying_private = (instance.root || instance).private$
    if (dying_private && dying_private.dying) {
      instance.log.debug({
        kind: 'fatal',
        case: 'dying',
        code: err && err.code,
        notice: err && err.message,
      })
      return
    }

    if (0 < diecount) {
      if (!undead) {
        throw error(err, '[DEATH LOOP] die count: ' + diecount)
      }
      return
    } else {
      diecount++
    }

    try {
      if (!err) {
        err = new Error('unknown')
      } else if (!so.error.identify(err)) {
        err = new Error('string' === typeof err ? err : inspect(err))
      }

      err.fatal$ = true

      // The report printed in test mode is redacted like log entries.
      const redactor = instance.private$ && instance.private$.redact
      const redact = redactor || ((val: any) => val)
      const redact_argv = (redactor && redactor.argv) || ((val: any) => val)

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
      }

      instance.log.fatal(logdesc)

      // Credentials in URLs inside the message or stack are replaced too.
      const report_err = redact(err)

      let stack = report_err.stack || ''
      stack = stack
        .substring(stack.indexOf('\n') + 5)
        .replace(/\n\s+/g, '\n               ')

      let procdesc =
        'pid=' +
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
            inspect(redact(Object.assign({}, process.env))).replace(/\n/g, ''))

      let when = new Date()

      let clean_details = null

      let stderrmsg =
        '\n\n' +
        '=== SENECA FATAL ERROR ===' +
        '\nMESSAGE   :::  ' +
        report_err.message +
        '\nCODE      :::  ' +
        err.code +
        '\nINSTANCE  :::  ' +
        instance.toString() +
        '\nDETAILS   :::  ' +
        inspect(
          redact(
            full
              ? err.details
              : ((clean_details = clean(err.details) || {}),
                delete clean_details.instance,
                clean_details)
          ),
          { depth: so.debug.print.depth }
        ).replace(/\n/g, '\n               ') +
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
          inspect((process as any).moduleLoadList).replace(/\s+/g, ' ')) +
        '\nPROCESS   :::  ' +
        procdesc +
        '\nFOLDER    :::  ' +
        process.env.PWD

      if (so.errhandler) {
        so.errhandler.call(instance, err)
      }

      if (instance.flags.closed) {
        return
      }

      if (!undead) {
        // The instance will not become ready: pending ready calls are
        // dropped (close still waits for pending actions).
        const root_private = (instance.root || instance).private$
        if (root_private) {
          root_private.dying = true
          if (root_private.ready_list) {
            root_private.ready_list.length = 0
          }
        }

        instance.act('sys:seneca,info:fatal,closing$:true', { err: err })

        instance.close(
          // terminate process, err (if defined) is from seneca.close
          function(close_err: any) {
            if (!undead) {
              process.nextTick(function() {
                if (close_err) {
                  instance.log.fatal({
                    kind: 'close',
                    err: inspect(close_err),
                  })
                }

                if (test) {
                  if (close_err) {
                    Print.internal_err(close_err)
                  }

                  Print.internal_err(stderrmsg)
                  Print.internal_err(
                    '\nSENECA TERMINATED at ' +
                    new Date().toISOString() +
                    '. See above for error report.\n'
                  )
                }

                so.system.exit(1)
              })
            }
          }
        )
      }

      // make sure we close down within options.death_delay seconds
      if (!undead) {
        let killtimer = setTimeout(function() {
          instance.log.fatal({ kind: 'close', timeout: true })

          if (so.test) {
            Print.internal_err(stderrmsg)
            Print.internal_err(
              '\n\nSENECA TERMINATED (on timeout) at ' +
              new Date().toISOString() +
              '.\n\n'
            )
          }

          so.system.exit(2)
        }, so.death_delay)

        if (killtimer.unref) {
          killtimer.unref()
        }
      }
    } catch (panic: any) {
      this.log.fatal({
        kind: 'panic',
        panic: inspect(panic),
        orig: arguments[0],
      })

      if (so.test) {
        let msg =
          '\n\n' +
          'Seneca Panic\n' +
          '============\n\n' +
          panic.stack +
          '\n\nOriginal Error:\n' +
          (arguments[0] && arguments[0].stack
            ? arguments[0].stack
            : arguments[0])
        Print.internal_err(msg)
      }
    }
  }

    ; (die as any).context = ctxt

  return die
}

function make_standard_act_log_entry(
  actdef: any,
  msg: any,
  meta: any,
  origmsg: any,
  ctxt: any
) {
  let transport = origmsg.transport$ || {}
  let callmeta = meta || msg.meta$ || {}
  let prior = callmeta.prior || {}
  actdef = actdef || {}

  return Object.assign(
    {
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
    },
    ctxt
  )
}

function make_standard_err_log_entry(err: any, ctxt?: any) {
  if (!err) return ctxt

  if (err.details && ctxt && ctxt.caller) {
    err.details.caller = ctxt.caller
  }

  let entry = Object.assign(
    {
      notice: err.message,
      code: err.code,
      err: err,
    },
    ctxt
  )

  return entry
}


function resolve_option(value: any, options: any) {
  return 'function' === typeof value ? value(options) : value
}


function autoincr() {
  let counter = 0
  return function() {
    return counter++
  }
}


function inspect(val: any, opts?: any) {
  return Util.inspect(val, opts)
}


// Callpoint resolver. Indicates location in calling code.
function make_callpoint(active: any) {
  return function callpoint(override: any) {
    if (active || override) {
      return error.callpoint(new Error(), [
        '/ordu.js',
        '/seneca/seneca.js',
        '/seneca/lib/',
        '/lodash.js',
      ])
    } else {
      return void 0
    }
  }
}


function make_trace_desc(meta: any) {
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
  ]
}


// Stringify message for logs, debugging and errors. 
function msgstr(msg: any, len: number = 111): string {
  let str =
    inspect(clean(msg))
      .replace(/\n/g, '')

  str = str.substring(0, len) +
    (len < str.length ? '...' : '')

  return str
}


function jsonic_strify(val: any, opts: any, depth: number) {
  depth++
  if (null == val) return 'null'

  var type = Object.prototype.toString.call(val).charAt(8)
  if ('F' === type && !opts.showfunc) return null

  // WARNING: output may not be jsonically parsable!
  if (opts.custom) {
    if (Object.prototype.hasOwnProperty.call(val, 'toString')) {
      return val.toString()
    }
    else if (Object.prototype.hasOwnProperty.call(val, 'inspect')) {
      return val.inspect()
    }
  }


  var out, i = 0, j, k

  if ('N' === type) {
    return isNaN(val) ? 'null' : val.toString()
  }
  else if ('O' === type) {
    out = []
    if (depth <= opts.depth) {
      j = 0
      for (let i in val) {
        if (j >= opts.maxitems) break

        var pass = true
        for (k = 0; k < opts.exclude.length && pass; k++) {
          pass = !~i.indexOf(opts.exclude[k])
        }
        pass = pass && !opts.omit[i]

        let str: string = jsonic_strify(val[i], opts, depth)

        if (null != str && pass) {
          var n = i.match(/^[a-zA-Z0-9_$]+$/) ? i : JSON.stringify(i)
          out.push(n + ':' + str)
          j++
        }
      }
    }
    return '{' + out.join(',') + '}'
  }
  else if ('A' === type) {
    out = []
    if (depth <= opts.depth) {
      for (; i < val.length && i < opts.maxitems; i++) {
        let str: string = jsonic_strify(val[i], opts, depth)
        if (null != str) {
          out.push(str)
        }
      }
    }
    return '[' + out.join(',') + ']'
  }
  else {
    var valstr = val.toString()

    if (~" \"'\r\n\t,}]".indexOf(valstr[0]) ||
      !~valstr.match(/,}]/) ||
      ~" \r\n\t".indexOf(valstr[valstr.length - 1])) {
      valstr = "'" + valstr.replace(/'/g, "\\'") + "'"
    }

    return valstr
  }
}



// Legacy Jsonic stringify
function jsonic_stringify(val: any, callopts?: any) {
  try {
    callopts = callopts || {}
    var opts: any = {}

    opts.showfunc = callopts.showfunc || callopts.f || false
    opts.custom = callopts.custom || callopts.c || false
    opts.depth = callopts.depth || callopts.d || 3
    opts.maxitems = callopts.maxitems || callopts.mi || 11
    opts.maxchars = callopts.maxchars || callopts.mc || 111
    opts.exclude = callopts.exclude || callopts.x || ['$']
    var omit = callopts.omit || callopts.o || []

    opts.omit = {}
    for (var i = 0; i < omit.length; i++) {
      opts.omit[omit[i]] = true;
    }

    var str: string = jsonic_strify(val, opts, 0)
    str = null == str ? '' : str.substring(0, opts.maxchars)
    return str
  }
  catch (e) {
    return 'ERROR: jsonic_stringify: ' + e + ' input was: ' + JSON.stringify(val)
  }
}


const TRACE_PATTERN = 0
const TRACE_ID = 1
const TRACE_INSTANCE = 2
const TRACE_TAG = 3
const TRACE_VERSION = 4
const TRACE_START = 5
const TRACE_END = 6
const TRACE_SYNC = 7
const TRACE_ACTION = 8


// Marks a reply callback that handles the action error itself: the error
// handler (option errhandler) is not called for it, so it cannot consume
// the error. Internal, used by the plugin init action.
const OWN_ERROR = Symbol('seneca.own_error')


function history(opts: any) {
  return new ActHistory(opts)
}


class ActHistory {

  _total: number = 0
  _list: any = []
  _map: any = {}
  _prune_interval: any


  constructor(opts: any) {
    let self = this
    opts = opts || {}

    if (opts.prune) {
      this._prune_interval = setInterval(function() {
        self.prune(Date.now())
      }, opts.interval || 100)
      if (this._prune_interval.unref) {
        this._prune_interval.unref()
      }
    }
  }

  stats(this: any) {
    return {
      total: this._total,
    }
  }

  add(this: any, obj: any) {
    this._map[obj.id] = obj

    let i = this._list.length - 1

    if (i < 0 || this._list[i].timelimit <= obj.timelimit) {
      this._list.push(obj)
    } else {
      i = this.place(obj.timelimit)
      this._list.splice(i, 0, obj)
    }
  }

  place(this: any, timelimit: any) {
    let i = this._list.length
    let s = 0
    let e = i

    if (0 === this._list.length) {
      return 0
    }

    do {
      i = Math.floor((s + e) / 2)

      if (timelimit > this._list[i].timelimit) {
        s = i + 1
        i = s
      } else if (timelimit < this._list[i].timelimit) {
        e = i
      } else {
        i++
        break
      }
    } while (s < e)

    return i
  }

  prune(this: any, timelimit: any) {
    let i = this.place(timelimit)
    if (0 <= i && i <= this._list.length) {
      for (let j = 0; j < i; j++) {
        delete this._map[this._list[j].id]
      }
      this._list = this._list.slice(i)
    }
  }

  get(this: any, id: any) {
    return this._map[id] || null
  }

  list(this: any) {
    return this._list
  }

  close(this: any) {
    if (this._prune_interval) {
      clearInterval(this._prune_interval)
    }
  }

  toString(this: any) {
    return inspect({
      total: this._total,
      map: this._map,
      list: this._list,
    })
  }

  [Util.inspect.custom](this: any) {
    return this.toString()
  }
}


// The props argument of act, add, prior, sub and fix: a pattern string or a
// message object. Shape's One validates a copy and returns the copy, so the
// caller's object, and objects inside it such as custom$, would lose their
// identity. Check validates the value in place; Fault keeps the message One
// produced.
function message_props_shape() {
  return Fault(
    'Value "$VALUE" for property "$PATH" does not satisfy one of: String, Object',
    Check(
      (v: any) =>
        'string' === typeof v ||
        (null != v && 'object' === typeof v && !Array.isArray(v)),
    ),
  )
}


// Seneca 4 validates with shape, which does not recognise shapes built with
// gubu. Returns the path of the first gubu shape in value, or null, so that
// a plugin or action using gubu fails with a clear error.
function find_gubu_shape(value: any, path: string = '', seen = new Set()): string | null {
  if (null == value || ('object' !== typeof value && 'function' !== typeof value)) {
    return null
  }
  if (seen.has(value)) return null
  seen.add(value)
  if ('function' === typeof value) {
    return null != value.gubu ? (path || '(root)') : null
  }
  if (null != value.$ && 'object' === typeof value.$ && Object.hasOwn(value.$, 'gubu$')) {
    return path || '(root)'
  }
  const proto = Object.getPrototypeOf(value)
  if (!Array.isArray(value) && null != proto && Object.prototype !== proto) {
    return null
  }
  for (const key of Object.keys(value)) {
    const found = find_gubu_shape(value[key], path ? path + '.' + key : key, seen)
    if (null != found) return found
  }
  return null
}


export {
  jsonic_text,
  pins,
  find_gubu_shape,
  message_props_shape,
  promiser,
  stringify,
  wrap_error,
  make_plugin_key,
  parse_jsonic,
  pattern,
  pincanon,
  check_pattern_values,
  pattern_value_error,
  list_patterns,
  get_pattern,
  noop,
  clean,
  deep,
  each,
  makedie,
  make_standard_act_log_entry,
  make_standard_err_log_entry,
  resolve_option,
  autoincr,
  make_callpoint,
  make_trace_desc,
  history,
  print,
  tagnid,
  idnid,
  inspect,
  error,
  msgstr,
  jsonic_stringify,
  TRACE_PATTERN,
  TRACE_ID,
  TRACE_INSTANCE,
  TRACE_TAG,
  TRACE_VERSION,
  TRACE_START,
  TRACE_END,
  TRACE_SYNC,
  TRACE_ACTION,
  OWN_ERROR,
}



