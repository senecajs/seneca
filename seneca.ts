/* Copyright © 2010-2023 Richard Rodger and other contributors, MIT License. */
'use strict'



// Node API modules.
import Events from 'events'
import type { EventEmitter } from 'events'
import Util from 'util'


// External modules.
import Eraro from 'eraro'
import GateExecutor from 'gate-executor'
import { Gex } from 'gex'
import { Jsonic } from '@tabnas/jsonic'
import Nid from 'nid'
import { Ordu } from 'ordu'
import { Patrun } from 'patrun'
import Stats from 'rolling-stats'
import { Shape } from 'shape'

// Untyped external modules.
const UsePlugin: (opts: Record<string, any>) => any = require('use-plugin')


// Internal modules.
import Act = require('./lib/act')
import { addActions } from './lib/actions'
import Add = require('./lib/add')
import { API } from './lib/api'
import Common = require('./lib/common')
import { Deprecate } from './lib/deprecate'
import { Inward } from './lib/inward'
import { Legacy } from './lib/legacy'
import { make_logging } from './lib/logging'
import { resolve_options } from './lib/options'
import { make_redactor } from './lib/redact'
import { Outward } from './lib/outward'
import { Plugin } from './lib/plugin'
import { Print } from './lib/print'
import { Prior } from './lib/prior'
import { make_ready } from './lib/ready'
import Sub = require('./lib/sub')
import { transport } from './lib/transport'
import Pkg from './package.json'


// Internal data and utilities.
const { error, deep } = Common


const { One, Any, Skip, Open } = Shape

// Seneca options.
const option_defaults = {
  // Tag this Seneca instance, will be appended to instance identifier.
  tag: '-', // TODO: FIX: Shape api.test.js#292

  // Standard timeout for actions.
  timeout: 22222,

  // Standard length of identifiers for actions.
  idlen: 12,
  didlen: 4,

  // Manually set instance identifier.
  id$: Skip(String),

  // Register (true) default plugins. Set false to not register when
  // using custom versions.
  default_plugins: Open({}),

  // Test mode. Use for unit testing.
  test: false,

  // Quiet mode. Moves log level to warn. Use for unit testing.
  quiet: false,

  // Default logging specification - see lib/logging.js
  log: Any(make_logging().default_logspec),

  // Custom logger function, optional - see lib/logging.js
  logger: One(Function, Object, String, null),

  // Wait time for plugins to close gracefully.
  death_delay: 11111,

  // Deprecated alias of death_delay. Remove in Seneca 5.
  deathdelay: 11111,

  // Wait time for actions to complete before shutdown.
  close_delay: 22222,

  // Legacy; specify general error handler
  errhandler: Skip(One(Function, null)),

  // Load options from a file path
  from: Skip(String),

  // Provide a module to base option require loading from
  module: Skip(),

  // Control error handling.
  error: {

    // Control capture of errors for logging.
    capture: {

      // Capture errors in action callbacks (false throws uncaught).
      // callback: true,

      // Capture errors in actions and pass to callback (false throws uncaught).
      // action: true,
    },

    // Custom function to identify thrown errors.
    identify: (e: any) => e instanceof Error,
  },

  // Validate messages and options.
  valid: {

    // If false disables all validation.
    active: true,

    // Validate message parameters.
    message: true,

    // Validate main Seneca instance options.
    option: true,

    // Validate plugin options.
    plugin: true,
  },

  // Debug settings.
  debug: {
    // Throw (some) errors from seneca.act.
    fragile: false,

    // Fatal errors ... aren't fatal. Not for production!
    undead: false,

    // Print debug info to console
    print: {
      // Print options. Best used via --seneca.print.options.
      options: false,

      // Amount of information to print on fatal error: 'summary', 'full'
      fatal: 'summary',

      // Include environment when printing full crash report.
      // Default: false for security.
      env: false,

      // Regardless of logging, call `console.err` on errors
      err: false,

      // Depth of object inspection
      depth: 2,
    },

    // Trace action caller and place in args.caller$.
    act_caller: false,

    // Removed in Seneca 4: ignored, with a deprecation. Identifiers keep
    // their full length; logs print the first 6 characters.
    short_logs: false,

    // Record and log callpoints (calling code locations).
    callpoint: false,

    // Log deprecation warnings
    deprecation: true,

    // Set to array to force artificial argv and ignore process.argv
    argv: One([], null),

    // Set to object to force artificial env and ignore process.env
    env: One({}, null),

    // Length of data description in logs
    datalen: 333,
  },

  // Keep secrets out of log entries (including the log event), error
  // details, printed options and fatal error reports. A value is
  // replaced by the mark when its key name looks secret, by the words of
  // the name (see lib/redact: password, secret, token, apikey, auth and
  // others), or matches one of `keys`. Passwords in URLs
  // (scheme://user:pass@host) are replaced too. Error message text never
  // contains message values.
  redact: {
    // Set false to switch redaction off (for local debugging only).
    active: true,

    // Additional names to redact, matched by words.
    keys: [String],

    // Replacement text.
    mark: '[REDACTED]',
  },

  // Enforce strict behaviours. Relax when backwards compatibility needed.
  strict: {
    // Action result must be a plain object.
    result: true,

    // A parent delegate's fixed message properties win over those of a
    // child delegate. Fixed properties always override message properties.
    fixedmsg: true,

    // Deprecated old name of strict.fixedmsg: false here also turns the
    // rule off. Remove in Seneca 5.
    fixedargs: true,

    // Adding a pattern overrides existing pattern only if matches exactly.
    add: false,

    // If no action is found and find is false,
    // then no error returned along with empty object
    find: true,

    // Maximum number of times an action can call itself
    maxloop: 11,

    // Exports must exist
    exports: false,
  },

  // Pattern matching.
  pattern: {
    // Property names that decide first, in this order, between patterns
    // that match a message with as many properties. The other names
    // follow in alphabetical order, which is the order of them all when
    // none is named. It is the order of the action router, of the
    // translation router and of the subscription routers. Read once, when
    // the instance is made.
    order: [String],
  },

  // Keep a transient time-ordered history of actions submitted
  history: {
    // History log is active.
    active: true,

    // Prune the history. Disable only for debugging.
    prune: true,

    // Prune the history only periodically.
    interval: 100,
  },

  // Action executor tracing. See gate-executor module.
  trace: {
    act: One(Function, false),

    stack: false,

    // Messages that do not match a known pattern
    unknown: One(String, true),

    // Messages that have invalid content
    invalid: false,
  },

  // Action statistics settings. See rolling-stats module.
  stats: {
    size: 1024,
    interval: 60000,
    running: false,
  },

  // Plugin settings
  plugin: {},

  // Plugins to load (will be passed to .use)
  plugins: One({}, [], null),

  // System wide functionality.
  system: {

    // Function to exit the process. Called with the exit code after a
    // fatal error has been handled and the instance has been closed.
    exit: (code?: number) => process.exit(code),

    // Close instance on these signals, if true.
    close_signals: {
      SIGHUP: false,
      SIGTERM: false,
      SIGINT: false,
      SIGBREAK: false,
    },

    plugin: {
      load_once: false,
    },

    // System actions.
    action: {

      // Add system actions.
      add: true
    },
  },

  // Internal functionality. Reserved for objects and functions only.
  internal: Open({
    // Console printing utilities
    print: {
      // Print to standard out
      log: One(Function, null),

      // Print to standard err
      err: One(Function, null),
    },
  }),

  // Log status at periodic intervals.
  status: {
    interval: 60000,

    // By default, does not run.
    running: false,
  },

  // Shared default transport configuration
  transport: Open({
    // Standard port for messages.
    port: 10101,

    host: Skip(String),
    path: Skip(String),
    protocol: Skip(String),
  }),

  limits: {
    maxparents: 33,
  },

  // Setup event listeners before starting
  events: {},

  // Backwards compatibility settings.
  legacy: One(Boolean, {
    // 3.x

    // Use old error handling.
    error: false,

    // Add meta$ property to messages.
    meta: false,

    // 4.x

    // If true, add role:seneca variants of builtin actions.
    builtin_actions: false,

    // Removed in Seneca 4. Accepted and ignored, with a deprecation
    // warning, so that Seneca 3 configurations load.
    actdef: Skip(Boolean),
    action_signature: Skip(Boolean),
    error_codes: Skip(Boolean),
    fail: Skip(Boolean),
    logging: Skip(Boolean),
    meta_arg_remove: Skip(Boolean),
    options: Skip(Boolean),
    rules: Skip(Boolean),
    timeout_string: Skip(Boolean),
    top_plugins: Skip(Boolean),
    transport: Skip(Boolean),
  }),

  // Processing task ordering.
  order: {
    // Action add task ordering.
    add: {
      // Print task execution log.
      debug: false,
    },

    // Action inward task ordering.
    inward: {
      // Print task execution log.
      debug: false,
    },

    // Action outward task ordering.
    outward: {
      // Print task execution log.
      debug: false,
    },

    // Plugin load task ordering.
    use: {
      // Print task execution log.
      debug: false,
    },
  },

  // Prior actions.
  prior: {
    // Call prior actions directly (not as further messages).
    direct: false,
  },

  // Legacy
  reload$: Skip(Boolean),
  // actcache: Any(),
  // seneca: Any(),
}


// Seneca 3 legacy flags that Seneca 4 removed. They are accepted (see the
// legacy option) and ignored, with a deprecation warning.
const REMOVED_LEGACY_FLAGS = [
  'actdef',
  'action_signature',
  'error_codes',
  'fail',
  'logging',
  'meta_arg_remove',
  'options',
  'rules',
  'timeout_string',
  'top_plugins',
  'transport',
]


// Utility functions exposed by Seneca via `seneca.util`.
const seneca_util = {
  Eraro,

  Jsonic,
  Nid,
  Patrun,
  Gex,
  Shape,

  pins: Common.pins,
  clean: Common.clean,
  pattern: Common.pattern,
  print: Common.print,
  error: error,
  deep: Common.deep,

  pincanon: Common.pincanon,
  router: function router() {
    return Patrun()
  },
  resolve_option: Common.resolve_option,

  // Deprecated. Remove in Seneca 5.
  deepextend: Deprecate.deprecated('util_deepextend', Common.deep),
  flatten: Deprecate.deprecated('util_flatten', Legacy.flatten),
}

// Deprecated alias of Shape. Remove in Seneca 5.
Object.defineProperty(seneca_util, 'Gubu', {
  get() {
    Deprecate.deprecate(null, 'util_gubu')
    return Shape
  },
  enumerable: false,
})

// Internal implementations.
const intern = {
  util: seneca_util,
}

// The constructor of Seneca instances, which are EventEmitters. Exposed as
// Seneca.Seneca for monkey-patching the prototype.
function SenecaInstance(this: any) {
  Events.EventEmitter.call(this)
  this.setMaxListeners(0)
}
Util.inherits(SenecaInstance, Events.EventEmitter)

// The known, valid Seneca event names. Anything else passed to `.on`
// is almost certainly a typo... (e.g. 'act-err' vs 'act_err'), so it's
// validated here rather than silently registering a listener that
// will never fire. See lib/act.ts, lib/outward.ts, lib/logging.ts,
// lib/ready.ts, lib/actions.ts (where these are emitted), and the
// close cleanup in lib/api.ts (where they are removed) for the
// canonical list.
const valid_event_names = [
  'act-in',
  'act-out',
  'act-err',
  'act-err-4',
  'pin',
  'after-pin',
  'ready',
  'close',
  'log',
  'error', // Node.js EventEmitter special-cases this event.
  'newListener', // Emitted by EventEmitter itself; used by events.once().
  'removeListener',
]

const original_on = SenecaInstance.prototype.on
SenecaInstance.prototype.on = function(this: any, event_name: any, ...rest: any[]) {
  if ('string' === typeof event_name && -1 === valid_event_names.indexOf(event_name)) {
    throw error('invalid_event_name', {
      name: event_name,
      valid: valid_event_names.join(', '),
    })
  }

  if ('act-err-4' === event_name) {
    Deprecate.deprecate(this, 'act_err_4')
  }

  return original_on.call(this, event_name, ...rest)
}

// Mark the Seneca object
SenecaInstance.prototype.isSeneca = true

// Provide useful description when convered to JSON.
// Cannot be instantiated from JSON.
SenecaInstance.prototype.toJSON = function toJSON() {
  return {
    isSeneca: true,
    id: this.id,
    did: this.did,
    fixedmsg: this.fixedmsg,
    fixedmeta: this.fixedmeta,
    start_time: this.start_time,
    version: this.version,
  }
}

SenecaInstance.prototype[Util.inspect.custom] = SenecaInstance.prototype.toJSON

// Create a Seneca instance.
function Seneca(
  seneca_options?: Seneca.Options | string,
  more_options?: Seneca.Options,
): Seneca.Instance {
  var initial_opts =
    'string' === typeof seneca_options
      ? deep({}, { from: seneca_options }, more_options)
      : deep({}, seneca_options, more_options)

  // Deprecated: deathdelay is an alias of death_delay.
  const used_deathdelay = undefined !== initial_opts.deathdelay
  if (used_deathdelay && undefined === initial_opts.death_delay) {
    initial_opts.death_delay = initial_opts.deathdelay
  }
  initial_opts.deathdelay = initial_opts.death_delay

  var seneca = make_seneca(initial_opts)
  var options = seneca.options()

  if (used_deathdelay) {
    Deprecate.deprecate(seneca, 'deathdelay')
  }

  // Deprecated: strict.fixedargs is the old name of strict.fixedmsg.
  // delegate() honours both names, and also reports a false value of
  // strict.fixedargs from any other option source.
  const initial_strict = initial_opts.strict
  if (null != initial_strict && undefined !== initial_strict.fixedargs) {
    Deprecate.deprecate(seneca, 'strict_fixedargs')
  }

  // Deprecated: legacy flags that Seneca 4 ignores.
  const initial_legacy = initial_opts.legacy
  if (null != initial_legacy && 'object' === typeof initial_legacy) {
    if (undefined !== initial_legacy.error) {
      Deprecate.deprecate(seneca, 'legacy_error')
    }
    for (const flag of REMOVED_LEGACY_FLAGS) {
      if (undefined !== initial_legacy[flag]) {
        Deprecate.deprecate(seneca, 'legacy_flag', { flag }, 'legacy_flag:' + flag)
      }
    }
  }

  // Deprecated: short identifiers. Identifiers keep their full length, as
  // a repeated message id is answered from the action history; logs print
  // the first 6 characters instead.
  const initial_debug = initial_opts.debug
  if (initial_debug && undefined !== initial_debug.short_logs) {
    Deprecate.deprecate(seneca, 'short_logs', { option: 'debug.short_logs' }, 'short_logs:debug')
  }
  const initial_log = initial_opts.log
  if (initial_log && 'object' === typeof initial_log && undefined !== initial_log.short) {
    Deprecate.deprecate(seneca, 'short_logs', { option: 'log.short' }, 'short_logs:log')
  }

  // The 'internal' key of options is reserved for objects and functions
  // that provide functionality, and are thus not really printable
  seneca.log.debug({ kind: 'notice', options: { ...options, internal: null } })

  Print.print_options(seneca, options)

  // Register plugins specified in options.
  options.plugins = null == options.plugins ? {} : options.plugins
  var pluginkeys = Object.keys(options.plugins)
  for (var pkI = 0; pkI < pluginkeys.length; pkI++) {
    var pluginkey = pluginkeys[pkI]
    var plugindesc = options.plugins[pluginkey]

    if (false === plugindesc) {
      seneca.private$.ignore_plugins[pluginkey] = true
    } else {
      seneca.use(plugindesc)
    }
  }

  seneca.ready(function(this: any) {
    this.log.info({ kind: 'notice', data: 'hello ' + this.id })
  })

  return seneca as Seneca.Instance
}


// Expose Seneca prototype for easier monkey-patching
Seneca.Seneca = SenecaInstance

// Makes require('seneca').use(...) work by creating an on-the-fly instance.
Seneca.use = function top_use(
  ...args: Parameters<Seneca.Instance['use']>
): Seneca.Instance {
  return Seneca().use(...args)
}

// Makes require('seneca').test() work.
Seneca.test = function top_test(
  ...args: Parameters<Seneca.Instance['test']>
): Seneca.Instance {
  return Seneca().test(...args)
}

// Makes require('seneca').quiet() work.
Seneca.quiet = function top_quiet(
  ...args: Parameters<Seneca.Instance['quiet']>
): Seneca.Instance {
  return Seneca().quiet(...args)
}

Seneca.util = seneca_util as unknown as Seneca.Util
Seneca.valid = Shape

// Internals for Seneca's own tests; not part of the public API.
Seneca.test$ = { intern: intern } as { intern: any }


/**
 * The public types: Seneca.Instance, Seneca.Options and so on. A Seneca
 * instance is assembled at runtime (see make_seneca), so these types are
 * written by hand to describe the documented API (docs/reference/api.md),
 * rather than inferred from the implementation.
 *
 * Plugins that add members to instances (with seneca.decorate, for
 * example) declare them by augmenting Instance:
 *
 *     declare module 'seneca' {
 *       interface Instance {
 *         make$(name: string): Entity
 *       }
 *     }
 */
namespace Seneca {
  /** The meta data of a message, passed to actions and callbacks. */
  export interface Meta {
    id: string
    mi: string
    tx: string
    start: number
    end?: number
    pattern?: string
    action?: string
    instance: string
    tag: string
    seneca: string
    version: string
    gate: boolean
    fatal: boolean
    closing: boolean
    sync: boolean
    local: boolean
    remote: boolean
    direct: boolean
    timeout: number
    dflt: any
    custom: Record<string, any> | null
    plugin: any
    prior: any
    caller: any
    parents: any
    trace: any
    sub: any
    data: any
    err: any
    err_trace: any
    error: any
    empty: any
    [key: string]: any
  }

  /** A message or pattern property map. */
  export type Msg = Record<string, any>

  /** A pattern or message: an object, or a Jsonic string such as 'a:1,b:2'. */
  export type Pattern = string | Msg

  /** A message result: an object or an array, or null. */
  export type Result = Record<string, any> | any[] | null

  /** The reply function passed to an action. Call it exactly once. */
  export interface Reply {
    (err: Error | null | undefined, result?: Result): void
    (result?: Result | Error): void
  }

  /** An action: replies through reply, or returns its result for direct calls. M is the message type the action declares. */
  export type ActionFunc<M extends Msg = Msg> = (
    this: Instance,
    msg: M,
    reply: Reply,
    meta: Meta,
  ) => any

  /** An action written as an async function (seneca.message). M is the message type the action declares. */
  export type MessageFunc<M extends Msg = Msg> = (this: Instance, msg: M, meta: Meta) => Promise<Result | void>

  /** The callback of seneca.act. */
  export type ActCallback = (
    this: Instance,
    err: Error | null,
    result?: any,
    meta?: Meta,
  ) => void

  /** A subscription function (seneca.sub). */
  export type SubFunc = (this: Instance, msg: Msg, result: any, meta: Meta) => void

  /** An action definition, as returned by seneca.find. */
  export interface ActDef {
    id: string
    name: string
    func: ActionFunc
    pattern: string
    msgcanon: Msg
    raw: Msg
    plugin: { name: string; tag: string; fullname: string }
    plugin_name: string
    plugin_tag: string
    plugin_fullname: string
    priordef?: ActDef
    priorpath: string
    fixed: Msg
    custom: Msg
    rules: Msg
    /** The compiled message shape, present when the pattern has rules. */
    shape?: (msg: Msg) => Msg
    /** @deprecated Use shape. Removed in Seneca 5. */
    readonly gubu?: (msg: Msg) => Msg
    sub?: boolean
    client?: boolean
    client_pattern?: string
    deprecate?: string
    callpoint?: string
    handle?: (...args: any[]) => any
    /** Other properties given to seneca.add, such as desc. */
    [key: string]: any
  }

  /** A loaded plugin, as returned by seneca.find_plugin. */
  export interface PluginRecord {
    name: string
    tag: string
    fullname: string
    options: Record<string, any>
    shared: Record<string, any>
    [key: string]: any
  }

  /** A plugin definition function. `this` is the plugin delegate. */
  export type PluginDefine = (
    this: Instance,
    options: any,
  ) => void | Record<string, any> | Promise<void | Record<string, any>>

  /** A plugin description object, for seneca.use. See docs/reference/plugins.md. */
  export interface PluginDesc {
    name?: string
    tag?: string
    define?: PluginDefine
    /** @deprecated Use define. Removed in Seneca 5. */
    init?: PluginDefine
    defaults?:
      | Record<string, any>
      | ((spec: { valid: Shape }) => Record<string, any>)
    errors?: Record<string, string>
    preload?: (this: Instance, plugin: PluginRecord) => any
    exports?: Record<string, any>
    exportmap?: Record<string, any>
    export?: any
    extend?: {
      action_modifier?: (actdef: ActDef) => void
      logger?: (...args: any[]) => any
    }
    order?: { plugin?: any }
    /** Legacy: a function kept as plugin.service. */
    service?: (...args: any[]) => any
  }

  /** A plugin: a module name, a definition function, or a description. */
  export type Plugin = string | PluginDefine | PluginDesc

  /** The logger: callable, with a method per level. */
  export interface Logger {
    (...entry: any[]): void
    debug(...entry: any[]): void
    info(...entry: any[]): void
    warn(...entry: any[]): void
    error(...entry: any[]): void
    fatal(...entry: any[]): void
    all(...entry: any[]): void
    none(...entry: any[]): void
  }

  /** Utilities available as seneca.util and Seneca.util. */
  export interface Util {
    Eraro: any
    Jsonic: any
    Nid: any
    Patrun: any
    Gex: any
    Shape: Shape
    /** @deprecated Use Shape. Removed in Seneca 5. */
    readonly Gubu: Shape
    pins(pin: any): Msg[]
    clean<T extends Msg>(obj: T): T
    pattern(patobj: Pattern): string
    print(...args: any[]): void
    error(code: string | Error, details?: Record<string, any>): Error
    deep(...objs: any[]): any
    /** @deprecated Use deep. Removed in Seneca 5. */
    deepextend(...objs: any[]): any
    pincanon(pin: any): string
    router(): any
    resolve_option(value: any, options?: any): any
    /** @deprecated Removed in Seneca 5. */
    flatten(obj: any, prop: string): any[]
  }

  /** Options for Seneca(options). See docs/reference/options.md. */
  export interface Options {
    tag?: string
    timeout?: number
    idlen?: number
    didlen?: number
    id$?: string
    default_plugins?: Record<string, boolean>
    test?: boolean
    quiet?: boolean
    log?: any
    logger?: any
    death_delay?: number
    /** @deprecated Use death_delay. Removed in Seneca 5. */
    deathdelay?: number
    close_delay?: number
    errhandler?: ((this: Instance, err: Error, meta?: Meta) => any) | null
    from?: string
    module?: any
    error?: Record<string, any>
    valid?: {
      active?: boolean
      message?: boolean
      option?: boolean
      plugin?: boolean
    }
    debug?: {
      fragile?: boolean
      undead?: boolean
      print?: Record<string, any>
      act_caller?: boolean
      /** @deprecated Ignored: logs print the first 6 characters of identifiers. Removed in Seneca 5. */
      short_logs?: boolean
      callpoint?: boolean
      deprecation?: boolean
      argv?: string[] | null
      env?: Record<string, string> | null
      datalen?: number
    }
    /** Keep secrets out of logs, error details and printed reports. See docs/reference/options.md#redact. */
    redact?: {
      active?: boolean
      keys?: string[]
      mark?: string
    }
    strict?: {
      result?: boolean
      fixedmsg?: boolean
      /** @deprecated Use strict.fixedmsg. Removed in Seneca 5. */
      fixedargs?: boolean
      add?: boolean
      find?: boolean
      maxloop?: number
      exports?: boolean
    }
    /** Pattern matching. See docs/reference/options.md#pattern. */
    pattern?: {
      /**
       * Property names that decide first between equally specific
       * patterns, of actions, translations and subscriptions.
       */
      order?: string[]
    }
    history?: { active?: boolean; prune?: boolean; interval?: number }
    trace?: Record<string, any>
    stats?: { size?: number; interval?: number; running?: boolean }
    plugin?: Record<string, any>
    plugins?: Record<string, any> | any[] | null
    system?: {
      exit?: (code?: number) => void
      close_signals?: Record<string, boolean>
      plugin?: { load_once?: boolean }
      action?: { add?: boolean }
    }
    internal?: Record<string, any>
    status?: { interval?: number; running?: boolean }
    transport?: Record<string, any>
    limits?: { maxparents?: number }
    events?: Record<string, (...args: any[]) => void>
    legacy?:
      | boolean
      | {
          meta?: boolean
          builtin_actions?: boolean
          /** @deprecated Has no effect. Removed in Seneca 5. */
          error?: boolean
          [removed_flag: string]: boolean | undefined
        }
    order?: Record<string, { debug?: boolean }>
    prior?: { direct?: boolean }
    /** Plugin options, by plugin name. */
    [plugin_options: string]: any
  }

  /** A Seneca instance, or a delegate of one. See docs/reference/api.md. */
  export interface Instance extends EventEmitter {
    readonly id: string
    readonly did: string
    readonly tag: string
    readonly version: string
    readonly start_time: number
    readonly root: Instance
    readonly isSeneca: true
    /** Properties merged into every message submitted through this instance or delegate. */
    fixedmsg: Msg
    /** @deprecated Use fixedmsg. Removed in Seneca 5. */
    fixedargs: Msg
    fixedmeta: Msg
    context: Record<string, any>
    flags: { closed: boolean }
    /** @deprecated Use flags.closed. Removed in Seneca 5. */
    readonly closed: boolean

    /** Shape builders for validation rules and plugin defaults. */
    valid: Shape
    util: Util
    log: Logger

    /** Inside a plugin: the plugin record and the plugin's shared object. */
    plugin?: PluginRecord
    shared?: Record<string, any>

    /** Internal state. Not part of the public API. */
    private$: any

    // Actions and messages

    add<M extends Msg = Msg>(pattern: Pattern, action?: ActionFunc<M>, actdef?: Partial<ActDef>): this
    add<M extends Msg = Msg>(
      pattern: Pattern,
      moreProps: Msg,
      action?: ActionFunc<M>,
      actdef?: Partial<ActDef>,
    ): this
    message<M extends Msg = Msg>(pattern: Pattern, action: MessageFunc<M>): this
    message<M extends Msg = Msg>(pattern: Pattern, moreProps: Msg, action: MessageFunc<M>): this
    act(msg: Pattern, callback?: ActCallback): this
    act(msg: Pattern, moreProps: Msg, callback?: ActCallback): this
    post<T = any>(msg: Pattern, moreProps?: Msg): Promise<T>
    direct<T = any>(msg: Pattern, moreProps?: Msg): T
    prior(msg: Msg, reply: Reply | ActCallback): void
    prior<T = any>(msg: Msg): Promise<T>
    direct_prior<T = any>(msg: Pattern, moreProps?: Msg): T
    reply(spec: { meta: Meta | Msg; err?: Error | null; out?: any }): boolean

    // Extending actions

    wrap(pin: Pattern | Pattern[], wrapper: ActionFunc): this
    wrap(pin: Pattern | Pattern[], actdef: Partial<ActDef>, wrapper: ActionFunc): this
    fix(pattern: Pattern, fixedMsgProps?: Msg, customMeta?: Msg): Instance
    translate(
      from: Pattern,
      to: Pattern,
      pick?: string | string[] | Record<string, boolean>,
      flags?: Record<string, any>,
    ): this
    inward(step: (spec: any) => any): this
    outward(step: (spec: any) => any): this

    // Message flow

    sub(pattern: Pattern, fn: SubFunc): this
    sub(pattern: Pattern, moreProps: Msg, fn: SubFunc): this
    gate(): Instance
    ungate(): this
    delegate(fixedmsg?: Msg, fixedmeta?: Msg): Instance

    // Lifecycle

    ready(fn: (this: Instance) => void): this
    ready(): Promise<Instance>
    close(done: (err?: Error | null) => void): this
    close(): Promise<void>
    options(): Options & Record<string, any>
    options(opts: Options | string): this
    /** @deprecated The second argument is ignored: options(opts) returns the instance. */
    options(opts: Options | string, chain: boolean): this
    use(plugin: Plugin, options?: Record<string, any>): this
    decorate(name: string, value: any): void
    prepare(fn: (this: Instance) => Promise<void> | void): this
    destroy(fn: (this: Instance) => Promise<void> | void): this
    init(fn: (done: (err?: Error | null) => void) => void): this

    // Errors and testing

    error(handler: (this: Instance, err: Error, meta?: Meta) => any): this
    error(code: string, details?: Record<string, any>): Error
    fail(code: string, details?: Record<string, any>): Error
    fail(condition: boolean, code: string, details?: Record<string, any>): Error
    test(errhandler?: ((err?: Error) => void) | string, logspec?: any): this
    quiet(): this
    explain(on: boolean): any[] | undefined
    explain(entry?: any): any
    die(err: Error): void

    // Plugins

    export(key: string): any
    depends(name: string, ...deps: (string | string[])[]): void
    list_plugins(): Record<string, PluginRecord>
    find_plugin(name: string, tag?: string): PluginRecord | undefined
    has_plugin(name: string, tag?: string): boolean
    ignore_plugin(name: string, tag?: string, ignore?: boolean): this

    // Inspection

    has(pattern: Pattern): boolean
    find(pattern: Pattern, flags?: { exact?: boolean }): ActDef | null
    list(pattern?: Pattern): Msg[]
    status(spec?: { stats?: Msg }): Record<string, any>
    stats(msg?: Msg): Record<string, any>
    ping(): Record<string, any>
    idgen(): string

    // Transport

    listen(config?: any, callback?: (...args: any[]) => void): this
    client(config?: any): this

    // Other

    seneca(): this
    toString(): string

    // Deprecated aliases. Removed in Seneca 5.

    /** @deprecated Use find. */
    findact(pattern: Pattern, flags?: { exact?: boolean }): ActDef | null
    /** @deprecated Use find(pattern, { exact: false }), or has. */
    hasact(pattern: Pattern): boolean
    /** @deprecated Call act inside an if statement. */
    act_if(execute: boolean, ...actargs: any[]): this
    /** @deprecated Use list. */
    findpins(...patterns: (Pattern | Pattern[])[]): Msg[]
    /** @deprecated Use list. */
    pinact(...patterns: (Pattern | Pattern[])[]): Msg[]
    /** @deprecated Use list_plugins. */
    plugins(): Record<string, PluginRecord>
    /** @deprecated Use find_plugin. */
    findplugin(name: string, tag?: string): PluginRecord | undefined
    /** @deprecated Use has_plugin. */
    hasplugin(name: string, tag?: string): boolean
  }
}


export = Seneca


// The property names that the pattern routers compare first: option
// pattern.order. Each is named once, and none is the empty string, which
// is not a property name. A mistake here would be hard to see later, as a
// message would only go to another action than was meant.
function pattern_order(order: string[]) {
  const names: string[] = []

  for (const name of order || []) {
    if ('' === name) {
      throw error('invalid_options', {
        message:
          'pattern.order must not name the empty string,' +
          ' which is not a property name',
      })
    }

    if (names.includes(name)) {
      throw error('invalid_options', {
        message:
          'pattern.order names the property ' +
          JSON.stringify(name) +
          ' twice',
      })
    }

    names.push(name)
  }

  return names
}


// Create a new Seneca instance.
function make_seneca(initial_opts?: any) {
  // Create a private context.
  var private$: any = make_private()
  private$.error = error

  // Create a new root Seneca instance.
  var root$: any = new (SenecaInstance as any)()

  // Expose private data to plugins.
  root$.private$ = private$

  // Deprecations reached without an instance (Seneca.util) report here.
  Deprecate.track(root$)

  // Resolve initial options.
  private$.optioner = resolve_options(module, option_defaults, initial_opts)
  var start_opts = private$.optioner.get()

  // Redacts secrets from data leaving the instance (see lib/redact).
  private$.redact = make_redactor(start_opts.redact)

  // Console print utilities
  private$.print = {
    log: start_opts.internal.print.log || Print.internal_log,
    err: start_opts.internal.print.err || Print.internal_err,
  }

  // The property names that the instance's pattern routers compare
  // first: option pattern.order. One order for all four, so that actions,
  // translations and subscriptions are chosen between alike. A router
  // that is supplied keeps its own.
  const order = pattern_order(start_opts.pattern.order)

  // These need to come from options as required during construction.
  private$.actrouter =
    start_opts.internal.actrouter || Patrun({ gex: true, order })

  private$.translationrouter =
    start_opts.internal.translationrouter || Patrun({ gex: true, order })

  const soi_subrouter = start_opts.internal.subrouter || {}

  private$.subrouter = {
    // Check for legacy inward router
    inward: soi_subrouter.inward || Patrun({ gex: true, order }),
    outward: soi_subrouter.outward || Patrun({ gex: true, order }),
  }


  // Setup event handlers, if defined
  var event_names = ['log', 'act-in', 'act-out', 'act-err', 'ready', 'close']
  event_names.forEach(function(event_name) {
    if ('function' === typeof start_opts.events[event_name]) {
      root$.on(event_name, start_opts.events[event_name])
    }
  })

  // Create internal tools.
  private$.actnid = Common.idnid({ length: start_opts.idlen })
  private$.didnid = Common.idnid({ length: start_opts.didlen })

  // Instance specific incrementing counters to create unique function names
  private$.next_action_id = Common.autoincr()

  var callpoint = (private$.callpoint = Common.make_callpoint(
    start_opts.debug.callpoint
  ))

  // Define public member variables.
  root$.start_time = Date.now()
  root$.context = {}
  root$.version = Pkg.version

  // Fixed message properties and meta data, merged into every message
  // submitted through this instance (delegates have their own).
  root$.fixedmsg = {}
  root$.fixedmeta = {}

  root$.flags = {
    closed: false,
  }

  // Deprecated alias of flags.closed. Remove in Seneca 5.
  Object.defineProperty(root$, 'closed', {
    get() {
      Deprecate.deprecate(this, 'closed')
      return this.flags.closed
    },
    enumerable: false,
    configurable: true,
  })

  // Deprecated alias of fixedmsg ("args" is Seneca 3 terminology).
  // Remove in Seneca 5.
  Object.defineProperty(root$, 'fixedargs', {
    get() {
      Deprecate.deprecate(this, 'fixedargs')
      return this.fixedmsg
    },
    set(value: any) {
      Deprecate.deprecate(this, 'fixedargs')
      this.fixedmsg = value
    },
    enumerable: false,
    configurable: true,
  })

  Object.defineProperty(root$, 'root', { value: root$ })

  private$.history = Common.history(start_opts.history)

  const ready = make_ready(root$)

  // API for Ordu-defined processes.
  root$.order = {}

  // TODO: rename back to plugins
  const api_use = Plugin.api_use(callpoint, {
    debug: !!start_opts.debug.ordu || !!start_opts.order.use.debug,
  })
  root$.use = api_use.use // Define and load a plugin.

  root$.order.plugin = api_use.ordu

  // Seneca methods. Official API.
  root$.toString = API.toString
  root$.has = API.has // True if the given pattern has an action.
  root$.find = API.find // Find the action definition for a pattern.
  root$.list = API.list // List the patterns added to this instance.
  root$.status = API.status // Get the status if this instance.
  root$.reply = API.reply // Reply to a submitted message.
  root$.sub = Sub.api_sub // Subscribe to messages.
  root$.list_plugins = API.list_plugins // List the registered plugins.
  root$.find_plugin = API.find_plugin // Find the plugin definition.
  root$.has_plugin = API.has_plugin // True if the plugin is registered.
  root$.ignore_plugin = API.ignore_plugin // Ignore plugin and don't register it.
  root$.listen = API.listen(callpoint) // Listen for inbound messages.
  root$.client = API.client(callpoint) // Send outbound messages.
  root$.gate = API.gate // Create a delegate that executes actions in sequence.
  root$.ungate = API.ungate // Execute actions in parallel.
  root$.translate = API.translate // Translate message to new pattern.
  root$.ping = API.ping // Generate ping response.
  root$.test = API.test // Set test mode.
  root$.quiet = API.quiet // Convenience method to set logging level to `warn+`.
  root$.export = API.export // Export plain objects from a plugin.
  root$.depends = API.depends // Check for plugin dependencies.
  root$.delegate = API.delegate // Create an action-specific Seneca instance.
  root$.prior = Prior.api_prior // Call the previous action definition for pattern.
  root$.direct_prior = Prior.api_direct_prior // Call the previous action definition synchronously.
  root$.inward = API.inward // Add a modifier function for messages inward
  root$.outward = API.outward // Add a modifier function for responses outward
  root$.error = API.error // Set global error handler, or generate Seneca Error
  root$.fail = API.fail // Throw a Seneca error
  root$.explain = API.explain // Toggle top level explain capture
  root$.decorate = API.decorate // Decorate seneca object with functions
  root$.seneca = API.seneca
  root$.close = API.close(callpoint) // Close and shutdown plugins.
  root$.options = API.options // Get and set options.
  root$.fix = API.fix // fix pattern arguments, message arguments, and custom meta
  root$.wrap = API.wrap // wrap each found pattern with a new action
  root$.add = Add.api_add // Add a pattern and associated action.
  root$.message = Add.api_message // Add a pattern and associated action async function.
  root$.act = Act.api_act // Submit a message and trigger the associated action.
  root$.post = Util.promisify(root$.act) // Async version of act.
  root$.direct = Act.api_direct // Run message action synchronously.
  root$.ready = ready.api_ready // Callback when plugins initialized.
  root$.valid = Shape // Expose the Shape builders
  root$.prepare = API.prepare // Plugin preparation action.
  root$.destroy = API.destroy // Close Seneca instance.


  root$.internal = function() {
    return {
      ordu: {
        use: api_use.ordu,
      },
    }
  }

  // Non-API methods.
  // root$.register = Plugins.register(callpoint)

  // Deprecated aliases. Remove in Seneca 5.
  root$.findact = Deprecate.deprecated('findact', root$.find)
  root$.plugins = Deprecate.deprecated('plugins', API.list_plugins)
  root$.findplugin = Deprecate.deprecated('findplugin', API.find_plugin)
  root$.hasplugin = Deprecate.deprecated('hasplugin', API.has_plugin)
  root$.hasact = Deprecate.deprecated('hasact', Legacy.hasact)
  root$.act_if = Deprecate.deprecated('act_if', Legacy.act_if)
  root$.findpins = Deprecate.deprecated('findpins', Legacy.findpins)
  root$.pinact = Deprecate.deprecated('pinact', Legacy.findpins)

  // Identifier generator.
  root$.idgen = Common.idnid({ length: start_opts.idlen })

  // Instance tag
  start_opts.tag = null != start_opts.tag ? start_opts.tag : option_defaults.tag

  // Create a unique identifer for this instance.
  root$.id =
    start_opts.id$ ||
    root$.idgen() +
    '/' +
    root$.start_time +
    '/' +
    process.pid +
    '/' +
    root$.version +
    '/' +
    start_opts.tag

  // The instance tag, useful for grouping instances.
  root$.tag = start_opts.tag

  root$.fullname = 'Seneca/' + root$.id

  root$.die = Common.makedie(root$, {
    type: 'sys',
    plugin: 'seneca',
    tag: root$.version,
    id: root$.id,
    callpoint: callpoint,
  })

  root$.util = seneca_util

  private$.exports = { options: start_opts }
  private$.decorations = {}

  // Error events are fatal, unless you're undead.  These are not the
  // same as action errors, these are unexpected internal issues.
  root$.on('error', root$.die)

  private$.ge = GateExecutor({
    timeout: start_opts.timeout,
  })
    //.clear(action_queue_clear)
    .clear(ready.clear_ready)
    .start()

  // TODO: this should be a plugin
  // setup status log
  if (start_opts.status.interval > 0 && start_opts.status.running) {
    private$.stats = private$.stats || {}
    private$.status_interval = setInterval(function status() {
      root$.log.info({
        kind: 'status',
        alive: Date.now() - private$.stats.start,
        act: private$.stats.act,
      })
    }, start_opts.status.interval)
  }

  if (start_opts.stats) {
    // rolling-stats declares the clock argument as required; it defaults to
    // Date.now.
    private$.timestats = (
      Stats.NamedStats as (size: number, duration: number) => any
    )(start_opts.stats.size, start_opts.stats.interval)

    if (start_opts.stats.running) {
      setInterval(function stats() {
        private$.timestats.calculate()
      }, start_opts.stats.interval)
    }
  }

  // private$.plugins = {}
  private$.plugin_order = { byname: [], byref: [] }
  // A short plugin name is looked up as `@seneca/<name>` before
  // `seneca-<name>`, so that an application with both generations of a
  // renamed plugin installed (npm adds `seneca-entity` for legacy peer
  // dependencies) loads the Seneca 4 package. Seneca 3 used the opposite
  // order. Unnamed function plugins are still named `seneca-<nid>`, see
  // the `load` task in lib/plugin.ts.
  private$.use = UsePlugin({
    prefix: ['@seneca/', 'seneca-'],
    module: start_opts.internal.module || module,
    msgprefix: false,
    builtin: '',
    merge_defaults: false,
  })

  // TODO: provide an api to add these
  private$.action_modifiers = [
    function add_rules_from_validate_annotation(actdef: any) {
      actdef.rules = Object.assign(
        actdef.rules,
        deep({}, actdef.func.validate || {})
      )
    },
  ]

  private$.sub = { handler: null, tracers: [] }

  root$.order.add = new Ordu({
    name: 'add',
    debug: !!start_opts.debug.ordu || !!start_opts.order.add.debug,
  })
    .add(Add.task.translate)
    .add(Add.task.prepare)
    .add(Add.task.plugin)
    .add(Add.task.callpoint)
    .add(Add.task.flags)
    .add(Add.task.action)
    .add(Add.task.prior)
    .add(Add.task.rules)
    .add(Add.task.register)
    .add(Add.task.modify)

  root$.order.inward = new Ordu({
    name: 'inward',
    debug: !!start_opts.debug.ordu || !!start_opts.order.inward.debug,
  })
    .add(Inward.inward_msg_modify)
    .add(Inward.inward_closed)
    .add(Inward.inward_act_cache)
    .add(Inward.inward_act_default)
    .add(Inward.inward_act_not_found)
    .add(Inward.inward_act_stats)
    .add(Inward.inward_validate_msg)
    .add(Inward.inward_warnings)
    .add(Inward.inward_msg_meta)
    .add(Inward.inward_limit_msg)
    .add(Inward.inward_prepare_delegate)
    .add(Inward.inward_sub)
    .add(Inward.inward_announce)

  root$.order.outward = new Ordu({
    name: 'outward',
    debug: !!start_opts.debug.ordu || !!start_opts.order.outward.debug,
  })
    .add(Outward.outward_make_error)
    .add(Outward.outward_act_stats)
    .add(Outward.outward_act_cache)
    .add(Outward.outward_res_object)
    .add(Outward.outward_res_entity)
    .add(Outward.outward_msg_meta)
    .add(Outward.outward_trace)
    .add(Outward.outward_sub)
    .add(Outward.outward_announce)
    .add(Outward.outward_act_error)

  // Configure logging

  // Mark logger as being externally defined from options
  if (start_opts.logger && 'object' === typeof start_opts.logger) {
    start_opts.logger.from_options$ = true
  }

  // Load logger and update log options
  var logspec = private$.logging.build_log(root$)
  start_opts = private$.exports.options = private$.optioner.set({
    log: logspec,
  })

  if (start_opts.test) {
    root$.test('string' === typeof start_opts.test ? start_opts.test : null)
  }

  if (start_opts.quiet) {
    root$.quiet()
  }

  private$.exit_close = function() {
    root$.close(function root_exit_close(err: any) {
      if (err && true != private$.optioner.get().quiet) {
        private$.print.err(err)
      }

      start_opts.system.exit(err ? (err.exit === null ? 1 : err.exit) : 0)
    })
  }

  if (start_opts.system.action.add) {
    addActions(root$)
  }


  start_opts.legacy.error = false

  // The shared transport configuration (option `transport`) only carries
  // the values the user set, plus the default port. Host, path and
  // protocol defaults belong to the transport plugin in use (for example
  // seneca-transport listens on 0.0.0.0, path /act, protocol http), as in
  // Seneca 3. Injecting HTTP defaults here broke TCP listeners, which read
  // `path` as a UNIX socket path.
  transport(root$)


  Print(root$, start_opts.debug.argv || process.argv)

  Common.each(start_opts.system.close_signals, function(active: any, signal: any) {
    if (active) {
      process.once(signal, private$.exit_close)
    }
  })

  // Emit start message (also ensures GateExecutor will trigger 'ready' event)
  root$.act('sys:seneca,on:point,point:start')

  return root$
}

// Private member variables of Seneca object.
function make_private() {
  return {
    logging: make_logging(),
    stats: {
      start: Date.now(),
      act: {
        calls: 0,
        done: 0,
        fails: 0,
        cache: 0,
      },
      actmap: {},
    },
    actdef: {},
    transport: {
      register: [],
    },
    plugins: {
      // Virtual "plugin" for top level actions.
      root$: {
        name: 'root$',
        fullname: 'root$',
        tag: '-',
        options: Object.create(null),
        shared: Object.create(null),
      }
    },
    ignore_plugins: {},
    cleared: 0,

    // Keys used in action patterns (see lib/redact describe_msg).
    pattern_keys: new Set(),
  }
}

