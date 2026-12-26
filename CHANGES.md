
## 4.0.0 2026-10-21

First stable release of Seneca 4. See "Upgrading from 3.x" below.

* Fatal errors terminate the process again by default. In 4.0.0-rc3 to rc5
  the default `system.exit` option only printed a stack trace, which left
  a closed instance running.
* `seneca.close()` now also calls close hooks registered on the 3.x pattern
  `role:seneca,cmd:close` (used by seneca-transport and other 3.x plugins),
  so that transport listeners are released and the process can exit. The
  call is a `local$` message: a 3.x hook whose prior is a catch-all
  transport client (Seneca 4 has no builtin action on that pattern) does
  not send the close message to the remote service, which would close
  that service's listeners.
* `seneca.export('transport/utils').close` registers on `sys:seneca,cmd:close`.
* The core no longer injects `host: '127.0.0.1'`, `path: '/act'` and
  `protocol: 'http'` into every listen and client configuration. Those
  values served the built-in web transport of Seneca 3, which Seneca 4
  does not have; with seneca-transport they changed the default listen
  host from `0.0.0.0` to the loopback address and made TCP listeners
  treat `/act` as a UNIX socket path, so `listen({type:'tcp'})` never
  bound its port. The transport plugin's own defaults apply, as in
  Seneca 3; `transport.port` (default 10101) is still shared.
* `await seneca.ready()` resolves when the instance is idle. In 4.0.0-rc2
  to rc5 the promise waited for a later clear point, so awaiting `ready()`
  on an instance that had already finished loading (for example a second
  instance created earlier, or a second `await ready()`) never resolved.
* The plugin option directives `init$`, `defined$`, `inited$` and `tag$`
  are accepted for plugins that declare `defaults`, as in Seneca 3. In
  4.0.0-rc they were validated as plugin options and rejected with
  `invalid_plugin_option`. They are still removed from the options
  passed to the plugin definition.
* The `action_timeout` error message starts with `Action <pattern> timed
  out`. In 4.0.0-rc it started with an unfilled placeholder, which read
  `seneca: undefinedAction ... timed out`.
* A plugin definition function that throws a non-Error value (such as a
  string) produces a `plugin_define_failed` error instead of a TypeError.
* `seneca.options({tag})` keeps a custom instance identifier (option `id$`)
  intact when the tag changes.
* Identifiers are no longer shortened. `debug.short_logs` (and
  `log.short`) made message and transaction ids 2 characters long, and a
  message whose id repeats a recent one is answered from the action
  history without running its action, so different messages in one
  transaction often got another message's result (about one in six of 300
  messages); the transport tests, which used short logs, failed
  intermittently for this reason. The options are now ignored, with the
  deprecation `SENECA_DEP_SHORT_LOGS`, and test mode no longer shortens the
  instance id. The `flat` and `test` log formats print the first 6
  characters of identifiers (they printed 5 and 2).
* Error messages added for the `closed`, `unsupported_legacy_plugin`,
  `transport_client_null`, `bad_logspec`, `bad_logspec_string` and
  `no_options` error codes.
* Test logger truncation marker fixed.
* In undead mode (`debug.undead`, for testing only) a plugin that fails to
  define or initialize no longer leaves its gated define action in flight
  until the action timeout, so later plugins can load and the process is
  not held open.
* Plugin options may contain a Seneca instance, or an object that refers
  to itself (#889). They stopped the plugin load with `Maximum call stack
  size exceeded`. An instance is passed to the plugin as it is, and nothing
  is merged into it.
* A plugin that fails to load is reported once, with its name, and the
  process exits promptly with code 1:
  * An exception thrown by a plugin's `preload` function is the fatal
    error `plugin_preload_failed` (new), with the location and the
    plugin options in its details. It was reported with its message as
    the error code and without the plugin name.
  * An error from a plugin's initialization (`this.init` or
    `this.prepare`) is reported once, as `plugin_init` with the plugin
    name. It was reported first without a code and then again as a
    `[DEATH LOOP]` error. The error handler receives this `plugin_init`
    error, with the plugin's error as `orig`, whatever it returns; it
    received the plugin's error itself.
  * The failed plugin's define message is completed, so the instance
    closes as soon as the actions in progress have finished. Before, as
    in Seneca 3, the close waited for that message, which never
    completed, until `death_delay` (11 seconds by default) ran out, and
    the process exited with code 2.
  * Pending `seneca.ready` callbacks are not called after a fatal
    error, and an error raised while the instance closes is logged at
    debug level rather than reported as a further fatal error.
* Node.js 24 or later is required (`engines.node`). TypeScript compiles
  for ES2024, `.nvmrc` selects Node.js 24, and continuous integration
  runs on Node.js 24 and 26.
* Unit tests run on the Node.js built-in test runner (`node:test`) with
  `node:assert` and built-in coverage reporting; `@hapi/lab` and
  `@hapi/code` are no longer used. Two `act_if` assertions and a
  `strargs` check that had been failing inside act callbacks, where Seneca
  logged and swallowed them, are fixed, and the options-file tests in
  `test/stubs/options` run again.
* Documentation reorganized under `docs/` following the Diátaxis structure
  (tutorials, how-to guides, reference, explanation), covering every
  option, method, directive, event and error code. The example programs
  are rewritten for Seneca 4.
* `seneca.direct_prior(msg)` calls the overridden action synchronously,
  as `seneca.direct` does, and returns its return value. Without a prior
  action it returns the message's `default$` value or `null` (#947).
* Without a prior action, `seneca.prior` and `seneca.direct_prior` return
  a copy of an array `default$` as an array. Before, the copy was a plain
  object with numeric keys.
* `seneca.on()` accepts only the events Seneca emits (`log`, `ready`,
  `close`, `act-in`, `act-out`, `act-err`, `act-err-4`, `pin`,
  `after-pin`) and the EventEmitter events `error`, `newListener` and
  `removeListener`. Any other name throws `invalid_event_name`, so a
  misspelt event no longer registers a listener that never fires (#929,
  #949).
* The `events` option registers the action events under their emitted
  names `act-in`, `act-out` and `act-err`. The underscore keys it used
  before never matched an emitted event (#949).
* Generated ids (`seneca.idgen()`, action and instance ids) never start
  with a digit, so an id embedded unquoted in a jsonic pattern string is
  not parsed as a number (#935, #950).
* Deprecation warnings. Each Seneca 3 name or behaviour that Seneca 4
  still supports, and that Seneca 5 removes, reports a deprecation the
  first time it is used in a process: a Node.js `DeprecationWarning` with
  a `SENECA_DEP_*` code, and a warn-level `DEPRECATED` log entry. This
  covers the instance aliases (`findact`, `hasact`, `act_if`, `findpins`,
  `pinact`, `plugins`, `findplugin`, `hasplugin`, `closed`, `fixedargs`),
  `export('util')`, `util.deepextend`, `util.flatten`, `util.Gubu`,
  `actdef.gubu`, the `act-err-4` event, the `deathdelay`,
  `strict.fixedargs` and `legacy.*` options, the `role:seneca` builtin actions and close hooks, the plugin
  `init` property and the promisify plugin.
  `debug: { deprecation: false }` turns them off. See
  docs/reference/legacy.md.
* The Seneca 3 `legacy` flags that Seneca 4 removed (`legacy.transport`,
  `legacy.timeout_string` and others) are accepted and ignored, with a
  deprecation warning, instead of failing option validation, so Seneca 3
  configurations load.
* The `deathdelay` option is used as `death_delay` when that is not set.
  Before, it was overwritten and had no effect.
* `seneca.next_act` and `Seneca.loghandler` are removed, and so are
  `seneca.util.Joi`, `Optioner`, `argprops`, `copydata`, `nil` and
  `recurse`. `seneca.util.parsepattern`, which was already undefined in
  3.38, is gone as well.
* `act-err` uses the Seneca 4 argument layout: the first argument is
  always `'callback'` (it was `'action'` for action failures). An action
  failure passes the original error; a callback that threw is wrapped as
  `act_callback`, with the result as the fifth argument. `act-err-4`, the
  preview of this layout added in 3.32.1, is a deprecated alias with the
  same arguments.
* Validation uses [shape](https://github.com/rjrodger/shape) 11, the
  renamed successor of Gubu: `seneca.valid`, `Seneca.valid` and
  `Seneca.util.Shape` are Shape, and action definitions carry the compiled
  message shape as `shape`. Plugin option errors list each failure (without
  the value, see below).
* Shapes built with Gubu fail with a clear error instead of a list of
  unrelated validation failures: `plugin_gubu_shape` for plugin defaults,
  `add_gubu_shape` for pattern rules.
* The message argument of `act`, `add`, `prior`, `sub` and `fix` is
  validated in place. Shape's `One` validates and returns a copy, which
  would have replaced the caller's message objects (and `custom$`) with
  copies.
* All remaining Joi handling is removed: plugin `defaults` functions no
  longer receive `Joi`, and Joi schemas in defaults and pattern rules are
  no longer merged without validation.
* The TypeScript declarations describe the module and the documented
  API. They use `export =`, as the module does at runtime, so
  `import Seneca from 'seneca'` type-checks from ES modules
  (`module: nodenext`) and with `esModuleInterop`, and
  `import Seneca = require('seneca')` from CommonJS. Before, they
  declared a default export that the module does not have, and typed
  instances as `any`. `Seneca()` returns `Seneca.Instance`, with the
  methods and properties of docs/reference/api.md; `Seneca.Options`,
  `Seneca.Meta`, `Seneca.ActionFunc`, `Seneca.PluginDefine` and the
  other public types are in the `Seneca` namespace, and deprecated names
  are marked `@deprecated`. Plugins declare the members they add by
  augmenting `Instance` (`declare module 'seneca'`).
* An action passed to `seneca.message` or `seneca.add` can declare the
  type of its message, for example `async function (msg: PriceMsg)`.
  `Seneca.MessageFunc` and `Seneca.ActionFunc` take the message type as a
  type parameter, which defaults to `Seneca.Msg`. `message` and `add`
  infer it from the action, or take it explicitly, as in
  `seneca.message<PriceMsg>(pattern, action)`. The type is not checked
  against the pattern; Seneca validates messages at runtime.
* The TypeScript sources import Seneca's own modules and typed
  dependencies with `import` instead of `require`, so the calls between
  them are type-checked, and `npm test` compiles example consumer code
  against the declarations (`test/types`). `lodash.flatten` and
  `lodash.uniq` are replaced by `Array.prototype.flat` and `Set`, and
  `nua`, which was used without being declared, by a function of
  Seneca's own (`lib/merge.ts`).
* Secrets in messages and plugin options no longer reach error text or
  logs (#954, #955):
  * Error messages never contain message or plugin option values. A
    message is described by its pattern keys with their values and the
    names of its other keys, for example `No matching action pattern
    found for cmd:logn,sys:user (other keys: email, pass)`; passwords in
    URLs among the pattern values are replaced. Validation failures name
    the property and the rule or expected type, without the value that
    shape's own text includes; custom `Fault` messages are kept,
    with `$VALUE` replaced by the type of the value. This changes the text of
    `act_not_found`, `act_default_bad`, `act_invalid_msg`,
    `action_timeout`, `result_not_objarr`, `closed`, `maxparents`,
    `no_prior_action`, `invalid_plugin_option`,
    `sub_inward_action_failed` and `sub_outward_action_failed`.
  * The new `redact` option (on by default) replaces the values of
    secret-looking keys (names with words such as `password`, `secret`,
    `token`, `apikey`, `auth` or `cookie`, plus `redact.keys`; see
    docs/reference/options.md) and passwords in URLs, in log entries,
    entries delivered to `log` event listeners (which receive entries
    of every level), error `details` and causes (`cause`, and `errors`
    of an `AggregateError`), errors replied to remote callers (an error
    replied to a message that arrived through a transport plugin,
    seneca-transport included, is redacted before the plugin serializes
    it, and so is the copy of the message that `transport/utils`
    returns in `meta$.data`), the transport client identifier, options
    printed by `debug.print.options`, and the fatal error report,
    including its error text, command line arguments and, when
    printed, environment variables.
    Actions and callbacks still receive the real values. A log entry
    has its own copy of the message meta data, so an entry that a
    listener keeps does not get the original message, which Seneca adds
    to the meta data (`meta.data`) when the action fails. With a `log`
    listener or debug logging, a benchmark of trivial actions runs
    about 20-25% slower; with the default logging there is no
    measurable change.
  * Error details change with the text: `action_timeout` details keep
    the message in `message` (with secret-looking values redacted) and
    add `desc`, the description used in the text; `result_not_objarr`
    `details.result` and `act_default_bad` `details.xdefault` give the
    type of the value instead of the value.
* The `invalid_plugin_option` message no longer prints the whole options
  object, and `details.options` has secret-looking values redacted.
* The `act_invalid_msg` error details no longer include the shape error
  object; `details.props` lists the failures.
* The transport type names `http` and `direct` are accepted again as
  aliases of `web`, as in Seneca 3, and report the deprecation
  `SENECA_DEP_TRANSPORT_TYPE`. In 4.0.0-rc they reached seneca-transport
  unchanged, where a client of type `http` crashed at start-up.
* The `action_timeout` message closes its parenthesis.
* `seneca.options(opts)` returns the instance or delegate it was called
  on, so calls chain as they do for `add` and `use`; so does the string
  form `seneca.options('file.js')`. `seneca.options()` and
  `seneca.options(null)` still return the resolved options. The second
  argument, which selected chaining in Seneca 3 (`true`), is accepted and
  ignored. This change cannot report a deprecation; see "Upgrading from
  3.x".
* The delegate property `fixedargs`, the properties merged into every
  message a delegate submits, is renamed `fixedmsg`, to match `fixedmeta`
  and the message terminology of Seneca 4. `fixedargs` remains as a
  deprecated alias (`SENECA_DEP_FIXEDARGS`) that reads and assigns
  `fixedmsg`, so plugins that use it, such as seneca-transport 8.3, keep
  working. `JSON.stringify(seneca)` and `util.inspect` print `fixedmsg`.
* The option `strict.fixedargs` is renamed `strict.fixedmsg`, with
  `strict.fixedargs` as a deprecated alias
  (`SENECA_DEP_STRICT_FIXEDARGS`); the rule is off when either option is
  false. The documentation described the option wrongly: fixed message
  properties always override message properties of the same name, and
  the option only decides whether a parent delegate's fixed properties
  win over those of a delegate created from it (the default) or the
  reverse.
* A short plugin name is looked up as `@seneca/<name>` before
  `seneca-<name>`, so `seneca.use('entity')` loads @seneca/entity when
  seneca-entity is installed as well. 4.0.0-rc and Seneca 3 looked up
  `seneca-<name>` first. Unnamed function plugins keep the name
  `seneca-<nid>`. See "Upgrading from 3.x".
* Continuous integration restored (GitHub Actions `build` workflow).
* Releases are published by GitHub Actions using npm trusted publishing
  (OpenID Connect) with provenance; no npm tokens are used. See
  docs/how-to/create-a-release.md.
* The values of a pattern keep their type. The number `1` and the string
  `'1'` were one value to the router, and are now two, as they are in
  JSON:
  * An action for `a:1` handles the message `{ a: 1 }` and no longer the
    message `{ a: '1' }`. An action for `a:"1"` handles the string. The
    same holds for `true` and `'true'`, and for translations,
    subscriptions, `seneca.find`, `seneca.has`, `seneca.list` and
    `seneca.wrap`. See "Upgrading from 3.x".
  * A glob such as `a:1*` matches strings only. `a:*` matches a string, a
    number or a boolean, as before.
  * `seneca.list` gives the values of a pattern with their types:
    `{ a: 1 }`, where it gave `{ a: '1' }`.
  * The text of a pattern, as `seneca.util.pattern`, the `pattern` of an
    action, the log and the action statistics have it, is read back by
    Jsonic as the same pattern. A string that Jsonic would read as
    something else is in double quotes: `{ a: '1' }` is `a:"1"`, which
    was `a:1`. The text of a pattern such as `role:shop,cmd:get` is as
    before. Error text shows the values of a message in the same way: `No
    matching action pattern found for a:"1"`.
    The identifier that is made for a client configuration
    without an `id` is written in the same way.
  * `seneca.add` accepts any string as a value. It failed with a Jsonic
    error for one that is not Jsonic text, such as `{ a: 'x y' }`.
* `seneca.add`, `seneca.sub`, `seneca.translate`, `seneca.list` and
  `seneca.findpins` refuse a pattern that has a property with the value
  `undefined`, `null`, `NaN` or `Infinity`, with the new error
  `pattern_value`, which names the property. The first two were left out
  of the pattern, and the others were taken as their text. A message may
  still have such values, and so may the target of a translation, where
  `null` takes a property out of the message.
* Patterns are matched by [patrun](https://github.com/rjrodger/patrun)
  11; 4.0.0-rc and Seneca 3 used patrun 7. Which action handles a message
  follows the rules of docs/reference/patterns.md in every case, and no
  longer depends on the order in which the actions were added:
  * The pattern with the most properties always wins. With actions
    `a:1` and `b:2,c:3`, the message `a:1,b:2,c:3` runs the `b:2,c:3`
    action. It ran the `a:1` action, as `a` comes first in the alphabet.
    The same holds for the translation that applies to a pattern.
  * Of two globs that match a value, the narrower wins, and a `*` comes
    after every glob. With actions `cmd:l*` and `cmd:li*`, the message
    `cmd:list` runs the `cmd:li*` action, and with `cmd:*` and `cmd:l*`
    it runs the `cmd:l*` action. Before, the action that was added first
    ran.
  * An exact value no longer hides a glob. With actions
    `role:shop,cmd:*` and `role:shop,cmd:price,item:sample`, the message
    `role:shop,cmd:price,item:apple` runs the `cmd:*` action. It failed
    with `act_not_found`.
  * A message property is matched against patterns only when its value
    is a string, a number or a boolean. An array or another object was
    matched as the text it converts to, so `{ cmd: ['list'] }` ran the
    `cmd:list` action. Such a value now matches no pattern.
  * Pattern property names and values that name members of
    `Object.prototype`, such as `constructor` and `toString`, are text
    like any other to the router (see "Hardened" in patrun's
    CHANGELOG.md). `seneca.list` left some of these patterns out, and
    now lists them.
  * `seneca.util.Patrun`, and the router of `seneca.util.router()`, are
    those of patrun 11, whose methods differ from patrun 7: an entry of
    `list` has its pattern as `pattern`, which was `match`, and
    `findExact`, `collect` and `listExact` replace the flags of `find`
    and `list`. A router given with the `internal` options has to be a
    patrun 11 router. `seneca.util.Gex` is as before.
* `seneca.list`, and with it `seneca.wrap` and the deprecated
  `seneca.findpins`, select patterns as patrun does:
  * A value in the query is asked for exactly, or is `*` for any value.
    A glob is no longer a test of the values of other patterns:
    `seneca.list('role:shop,cmd:get*')` listed the patterns with
    `cmd:getone` and `cmd:getall`, and now lists only a pattern whose
    own value is the glob `get*`. See "Upgrading from 3.x".
  * Patterns that have a glob or a `*` as a value are listed, and so
    `seneca.wrap('role:shop,cmd:*', wrapper)` wraps their actions too.
    They were left out.
  * Patterns are listed in a fixed order, by property name and value,
    and not in the order of adding.
* The action that has the same pattern is the prior of an action added
  for a pattern with a glob. `seneca.add` and `seneca.wrap` looked for
  it by matching the pattern as a message, and another glob could match
  the text of the glob: with actions `cmd:a?` and `cmd:a*`, an override
  of `cmd:a*` got the `cmd:a?` action as its prior.
  `seneca.find(pattern, { exact: true })` and `seneca.has(pattern)` find
  a pattern with a glob in the same way, and so does the `info` function
  of the `transport/utils` export. With `strict.add`, an action is a
  prior only when it has the very pattern that is added, in which a
  property name with a `$` inside it is a property like any other.
* A subscription is called for the messages that its own pattern
  matches:
  * A subscription whose pattern has a glob or a `*` is called for every
    message that matches it. It was missed when a subscription added
    before it had the exact value, or another glob that matched.
  * A subscription is no longer added to the list of another pattern.
    `seneca.sub('a:2', fn)` after `seneca.sub('a:*', fn)` was called for
    every message with an `a` property.
  * The subscriptions that match a message are called pattern by
    pattern, in a fixed order, and those of one pattern in the order
    subscribed.
* A pattern value is a string, a number or a boolean. `seneca.sub` and
  `seneca.translate` throw a `TypeError` for any other value, which they
  took as the text it converts to, and `seneca.sub` throws for an empty
  property name. `seneca.add` throws for a bigint; an object or a
  function in its pattern is a validation rule, as before.
* New option `pattern.order`: property names that decide first, in the
  order given, between actions whose patterns match a message with the
  same number of properties. The other names follow in alphabetical
  order, as before. With `pattern: { order: ['srv'] }`, a message
  `cmd:list,srv:user` runs the `srv:user` action and not the `cmd:list`
  action. A pattern with more properties still wins. The same order
  decides which translation applies to a pattern that is added, and the
  order in which the subscriptions that match a message are called. With
  no names, which is the default, nothing changes.
* Strings in Jsonic syntax, such as the patterns and messages given to
  `seneca.add` and `seneca.act`, and options given as a string, are read
  by [@tabnas/jsonic](https://github.com/tabnas/jsonic) 0.7, the successor
  of jsonic 2, which `seneca.util.Jsonic` now is. A value that names a
  member of `Object.prototype`, such as `cmd:toString`, is read as its
  text. jsonic 2 read it as `null`, which left that property out of the
  pattern, so the action was added for a pattern with one property fewer.
  Other strings read as before.
* A deprecation notice no longer fails in a browser bundle, where
  `process.emitWarning` may not exist. The notice is still logged.

### Upgrading from 3.x

* Node.js 24 or later is required.
* Transports are no longer bundled. `seneca.listen()` and `seneca.client()`
  need a transport plugin: `npm install @seneca/transport` and
  `seneca.use('@seneca/transport')` provide the 3.x HTTP and TCP
  transports. @seneca/transport 9 is the Seneca 4 release of
  seneca-transport; seneca-transport 8.3 loads on Seneca 4 but does not
  deliver the error of a remote action to the caller.
  Without a transport plugin, `listen()` stops the process at start with
  the fatal error `transport_listen`, caused by `act_not_found` on
  `role:transport,hook:listen`, and `client()` fails with
  `action_timeout` after the `timeout` option (22 seconds by default),
  which also ends the process.
* Built-in actions use the `sys:seneca` prefix: `sys:seneca,cmd:ping`,
  `sys:seneca,cmd:stats`, `sys:seneca,cmd:close`, `sys:seneca,get:options`.
  Set the option `legacy: { builtin_actions: true }` to also register the
  3.x `role:seneca` variants.
* Joi and Gubu are replaced by [shape](https://github.com/rjrodger/shape),
  the renamed successor of Gubu. Message and option validation use Shape
  builders (`seneca.valid`). Joi schemas in plugin defaults or pattern rules
  are not recognized, and shapes built with Gubu are rejected
  (`plugin_gubu_shape`, `add_gubu_shape`), so plugins that bundle Gubu
  need releases built on shape (or on `this.valid`). Use @seneca/entity
  29, @seneca/mem-store 10, @seneca/env 0.6 and @seneca/repl 10.0 or
  later. The entity plugin and its default store were published as
  seneca-entity (up to 28) and seneca-mem-store (up to 9), which do not
  load on Seneca 4.
* A short plugin name now resolves `@seneca/<name>` before
  `seneca-<name>`; Seneca 3.38 used the opposite order. An application
  that has both packages of a renamed plugin installed loads the
  `@seneca/` one with the short name.
* Plugins that declare a peer dependency on `seneca-entity`, such as
  seneca-transport 8.3, make npm install seneca-entity 28 and
  seneca-mem-store 9. If @seneca/entity and @seneca/mem-store are not
  installed as well, the short names `'entity'` and `'mem-store'` load
  those old packages, which stop the process with `plugin_gubu_shape`.
  Install the `@seneca/` packages and load them by their full names,
  `seneca.use('@seneca/entity')` and `seneca.use('@seneca/mem-store')`.
* Plugin `defaults` functions are called with `{ valid }`; the `Joi`
  argument is gone. Action definitions carry the compiled shape as `shape`
  (was `gubu`).
* A Joi schema in plugin `defaults` is not rejected: the option takes the
  Joi schema object itself as its value, not the schema's default.
  `{ x: Joi.string().default('a') }` gives `options.x` a Joi object on
  Seneca 4 and `'a'` on Seneca 3. Replace Joi schemas with plain values
  or Shape builders.
* Plugin `defaults` given as a plain object are closed: an option key
  that the defaults do not name stops the process with
  `invalid_plugin_option`. This also holds inside nested option objects,
  so `{ db: { host: 'localhost' } }` rejects `db.port`. Seneca 3 accepted
  unknown keys. A default that is a class, or a function whose name starts
  with a capital letter, is an instance check that the option must pass,
  so the plugin fails to load even when no options are given; an arrow
  function takes the name of its key. Function defaults with a lower-case
  name are default values as before. A `null` default accepts only
  `null`. Declare what may vary with a defaults function:
  `valid.Open({})` for an object that passes unknown keys through,
  `valid.Skip(Function)` for an optional function and `valid.Skip(...)`
  for any other optional value, for example
  `plugin.defaults = ({ valid }) => ({ db: valid.Open({}), log: valid.Skip(Function), timeout: valid.Skip(Number) })`.
* The resolved options of a plugin no longer contain `init$: true`.
  Seneca 3 added it to every plugin's options; Seneca 4 keeps only the
  directives (`init$`, `defined$`, `inited$`, `tag$`) that the caller
  passed. Tests that compare a plugin's whole options object no longer
  expect `init$`.
* Seneca 4.x validates with shape 11 and exposes its builders, including
  `One` and `Some`, as `seneca.valid`. shape 12 removed `One` and
  `Some`. Use the `valid` that Seneca passes in (`this.valid`, or the
  `{ valid }` argument of a `defaults` function) instead of depending on
  the shape package; a plugin that imports shape should pin `shape ^11`. A
  compiled shape 12 `Shape({...})` used as `defaults` is not recognized
  and fails with a `shape` validation error.
* Validator plugins: Seneca compiles the rules of a pattern (its object
  and function valued properties) into its own message shape,
  `actdef.shape`, and validates with it in preference to
  `actdef.validate`. A plugin that validates messages itself, from an
  `extend.action_modifier`, deletes `actdef.shape` when it sets
  `actdef.validate`. See docs/how-to/validate-messages-and-options.md.
* Most `legacy` option flags are removed; `legacy.meta` and
  `legacy.builtin_actions` remain.
* `legacy.meta` is no longer switched on when a plugin named
  `amqp-transport` loads. Applications that use seneca-amqp-transport set
  `legacy: { meta: true }`. Transport plugins should read the meta data
  from the third argument of their send function instead of `msg.meta$`.
* `seneca.message(pattern, async (msg) => {...})` and `await seneca.post(msg)`
  are built in (previously provided by seneca-promisify).
* `seneca.prepare`, `seneca.destroy` and `seneca.direct` are available
  for plugin preparation, shutdown, and synchronous action execution.
* `seneca.on()` throws `invalid_event_name` for an event Seneca does not
  emit. Listeners for custom events belong on a separate EventEmitter.
* In the `events` option, use `act-in`, `act-out` and `act-err` as keys.
* Deprecated Seneca 3 names still work in 4.x, and are removed in Seneca 5.
  Run your tests with `node --trace-deprecation` to find them: each one
  reports a `SENECA_DEP_*` deprecation warning with a stack trace.
* `act-err` listeners receive `'callback'` as the first argument for every
  failure. To tell a throwing callback from a failed action, check
  `err.code === 'act_callback'`. Listeners on `act-err-4` can move to
  `act-err` unchanged.
* TypeScript: instances are typed as `Seneca.Instance` instead of `any`.
  @seneca/entity 29 declares the members it adds (`make$`, `make` and
  `entity`); the declarations apply once a file of the tsc program loads
  the package, with `import type {} from '@seneca/entity'` or with
  `"@seneca/entity"` in `compilerOptions.types`. Declare members that
  other plugins add by augmenting the interface:
  `declare module 'seneca' { interface Instance { make_widget(): Widget } }`.
* Action errors reach the caller unwrapped. Seneca 3 wrapped an error
  from an action in an `act_execute` error, with the original error as
  `err.orig`. Seneca 4 passes the original error, with its own `code` and
  `message` and with `callpoint` added; there is no `act_execute` wrapper
  and no `err.orig`, and `legacy.error` has no effect. Test your own
  `err.code`. Code that also runs on Seneca 3 can read
  `(err.code === 'act_execute' && err.orig) ? err.orig.code : err.code`.
* Error message text no longer includes message or option values; code
  that matched on error text should check `err.code` and `err.details`.
* Use the transport type `web` instead of the deprecated `http` and
  `direct`.
* `seneca.next_act`, `Seneca.loghandler` and the utilities
  `seneca.util.Joi`, `Optioner`, `argprops`, `copydata`, `nil` and
  `recurse` are removed. Use the `logger` option instead of
  `loghandler`, and `seneca.util.deep` and `seneca.util.clean` instead of
  `copydata`.
* `seneca.options(opts)` returns the instance instead of the resolved
  options. Nothing warns about this: code that uses the result gets the
  instance without an error, and reads `undefined`, or a method for names
  such as `test` and `log`, where it expected an option value (the Seneca
  3 idiom `var options = seneca.options('config.js')` breaks this way).
  Read the options with a separate call, which works on Seneca 3 and 4:
  `seneca.options(x); const opts = seneca.options()`. TypeScript reports
  uses of the result as errors.
* `seneca.fixedargs` is renamed `seneca.fixedmsg`, and the option
  `strict.fixedargs` is renamed `strict.fixedmsg`. The old names still
  work, with a deprecation warning. Code that also runs on Seneca 3 can
  read `seneca.fixedmsg ?? seneca.fixedargs`, which does not warn on
  Seneca 4.
* Pattern matching follows its rules in every case (see
  docs/reference/patterns.md). Where several actions match a message,
  the one with the most properties runs; of those, the one with an exact
  value before one with a glob, the narrower of two globs, and a `*`
  last. The order in which the actions were added no longer decides. An
  application that relied on a short pattern hiding a longer one, or on
  the first of two overlapping globs, runs a different action:
  `seneca.find(msg).pattern` gives the pattern of the action that a
  message runs.
* A pattern value matches a message value of the same type only. Seneca 3
  compared both as text, so that an action for `id:1` handled the
  message `{ id: '1' }`, which now fails with `act_not_found` or runs the
  action of a shorter pattern. Nothing warns about this. Look for
  patterns with a number, `true` or `false` as a value, and for messages
  whose values come from text: a query string, a form, an environment
  variable or a message queue. Either write the pattern with the string,
  `id:"1"`, or convert the value before the message is sent. A message
  given as a string, such as `id:1`, has the number, and matches as
  before.
* A pattern property set to `undefined` or `null` is an error, where
  Seneca 3 left it out: `seneca.add({ role: 'a', tag: opts.tag }, fn)`
  fails with `pattern_value` when there is no tag. Add the property only
  when it has a value.
* Code that uses `seneca.util.Patrun` or `seneca.util.router()` itself
  needs the methods of patrun 11; see its CHANGELOG.md.
* A message property whose value is an array or another object matches
  no pattern value. Seneca 3 matched it as the text it converts to. Send
  the value itself: `{ cmd: 'list' }`, not `{ cmd: ['list'] }`.
  This holds for `*` too: `role:web,routes:*` no longer matches a
  message whose `routes` is an object. Add the action for the pattern
  without that property and check the property in the action, as
  seneca-web 3.0.0 does for `role:web`.
* A query takes exact values and `*`. `seneca.list(query)`,
  `seneca.wrap(query, wrapper)` and `seneca.findpins(query)` no longer
  read a glob such as `cmd:get*` as a test of other values, and select
  nothing for it unless a pattern has that glob itself. Nothing warns
  about this. Ask for the property with `*` and choose from the result:
  `seneca.list('role:shop,cmd:*').filter((pat) => pat.cmd.startsWith('get'))`,
  and wrap each pattern chosen with `seneca.add(pat, wrapper)`.
* A query with `*` now also selects the patterns whose own value is a
  glob or a `*`, so `seneca.wrap('role:shop,cmd:*', wrapper)` wraps a
  transport client that was added with the pin `role:shop,cmd:*`.
* A pin given to `seneca.client` is a pattern, and its globs match
  message values as before. A transport plugin that selects the actions
  of a listener's pin with `seneca.findpins` or `seneca.list`, as the
  `listen_topics` helper of seneca-transport does for message queue
  transports, selects by exact values and `*` as above.
* A subscription with a glob or a `*` in its pattern is now called for
  every message that matches it, and a subscription is no longer called
  for the messages of another pattern. `seneca.sub` and
  `seneca.translate` throw a `TypeError` for a pattern value that is not
  a string, a number or a boolean.


## 4.0.0-rc5 2025-02-07

* Dependency updates: jsonic 2.x (replaces @jsonic/jsonic-next), gubu 9,
  patrun 7.2.7, use-plugin 13.2.
* Test tooling updates: @hapi/lab 26, TypeScript 5.7, Node.js 22 types.


## 4.0.0-rc4 2024-07-12

* Dependency updates.


## 4.0.0-rc3 2024-07-11

* Dependency updates.


## 4.0.0-rc2 2024-06-06

* Promisified: message, post
* Remove most legacy flags


## 4.0.0-rc.1 2022-06-19

* Node >= 14
* Remove Joi
* Remove seneca-transport


## 3.33.0 2023-11-05

* Remove norma library, replace functionality with update gubu library.


## 3.32.1 2023-09-16

* Provide Seneca 4 act-err argument variants via `act-err-4` temporary event.


## 3.32.0 2023-06-29

* Translation also operates on message add and sub.
* Action id reformated to include plugin full name: https://github.com/senecajs/seneca/issues/905


## 3.31.2 2023-06-29

* Translation action function has meaningful name.


## 3.31.1 2023-06-29

* Include Typescript type definitions.


## 3.31.0 2023-06-29

* Provide merged plugin options to the plugin preload function.


## 3.30.1 2023-05-31

* Remove rebind decoration as not needed - seneca-entity handles own special case
* Option debnug.datalen applies to test logs in all cases


## 3.30.0 2023-02-10

* Error intercept customization hook.
* Rebind decoration functions to current delegate.
* Custom error identification, default now just instanceof Error.
* Plugin options at top level moved to legacy option.


## 3.29.0 2022-09-01

* Removed duplicate logging marker as it pollutes result values.
* Gubu update allows for top level scalar validation in messages.


## 3.28.0 2022-05-23

* Validation control options: valid.active|message|option|plugin


## 3.27.2 2022-05-16

* Accept legacy non-functional option properties to maintain compatibility with old configs.


## 3.27.1 2022-05-15

* Adjust dependency versions to ensure node >= 10 support.


## 3.27.0 2022-05-12

* Error capture options: error.capture.callback,action
* Plugin `shared` object space


## 3.26.2 2022-04-18

* Remove injection of plugin name at top level of options.


## 3.26.1 2022-04-18

* Allow Plugin definition array in options.


## 3.26.0 2022-04-08

* Plugin defaults validated using https://github.com/rjrodger/gubu
* Plugin definition can be async: https://github.com/senecajs/seneca/pull/891 - thanks https://github.com/lilsweetcaligula !


## 3.25.0 2021-11-03

* Seneca.add now uses Ordu to run add-action tasks, thus easier to customize.


## 3.24.1 2021-10-12

* Added option debug.print.depth=2 to control inspection depth in console output.
* Move some legacy util functions to lib/legacy.js - prep for deprecation.


## 3.24.0 2021-09-14

* Avoid duplicate logging of errors and messages in log test mode.


## 3.23.3 2021-04-19

* Update dependencies.


## 3.22.2 2021-01-14

* Debug option to print full error stacks regardless of logger.


## 3.22.1 2020-12-10

* Flat logger shows Error callpoint.


## 3.23.0 2020-11-30

* Update dependencies that have been converted to typescript.


## 3.22.0 2020-07-02

* Update patrun module to fix sub multiple fires.
* PR #855 seneca.fail - allow the boolean first arg to trigger the error throw.


## 3.21.2 2020-05-26

* Handle 'object' === typeof(null) edge cases..


## 3.21.1 2020-05-26

* Preserve default arrays in plugin options.
* Accept older Joi schemas.


## 3.21.0 2020-05-19

* Starting port to TypeScript, see lib/plugin.ts.
* Well-defined plugin load lifecycle, see lib/plugin.ts use of https://github.com/rjrodger/ordu.


## 3.20.6 2020-05-14

* Fixes regression with `seneca.depends`: https://github.com/senecajs/seneca/issues/792.


## 3.20.5 2020-05-11

* Remove lodash from dependencies.


## 3.20.4 2020-05-11

* Actually remove lodash.


## 3.20.3 2020-03-20

* Removed lodash as a dependency.


## 3.20.2 2020-03-12

* Fixed empty string option failure.
* Correctly implemented original behaviour for  https://github.com/senecajs/seneca/issues/773 

## 3.20.1 2020-01-29

* Fix unwritable delegate properties


## 3.20.0 2020-01-28

* Upgrade all dependencies to support @hapi/joi@17.
* Improve and document docs/example config-server/client.js to show use of promisify plugin.


## 3.19.0 2020-01-28

* Fix #784 by using Object.defineProperty to set delegate properties.
* Upgrade optioner to support @hapi/joi@17.


## 3.18.0 2020-01-16

* Action subscriptions now provide proper error messages.


## 3.17.0 2019-10-01

* Fix: use internal.print function fully throughout code base.
* `close` method waits for one action execution interval before preceding to avoid missing pending actions.


## 3.16.1 2019-09-30

* Option `internal.print.log|err` allows custom printing of console output.


## 3.16.0 2019-09-19

* Reverting to @hapi/joi 15.1.1 and standardizing on that for now.


## 3.15.3 2019-09-19

* Support latest version of @hapi/joi 16.1.2.


## 3.15.2 2019-09-19

* Update patrun to 2.x - fixes partial pattern match issue.


## 3.15.0 2019-09-07

* Update dependencies to @hapi


## 3.14.0 2019-09-02

* New "flat" logger that will become default logger in 4.x. To use: `Seneca({logger:'flat'})`
* Interactions between .test(), .quiet(), and `test` and `quiet` settings are now consistent.
* The command line argument `--seneca.test` now correctly sets the test log level to `warn`. To print all logs, use `--seneca.test=all`


## 3.13.3 2019-08-14

* Resolve disagreement between seneca-doc and seneca on valid plugin names - $ is not allowed as it is a separator between plugin name and tag. 


## 3.13.2 2019-08-08

* Include plugin returned meta data in the stored plugin definition (to be used by seneca-doc).


## 3.13.1 2019-08-06

* Minor fix to handle null options.plugins.


## 3.13.0 2019-07-30

* Plugin loading directives: init$, defined$, inited$.
* Started new API documentation: API.md (draft!).
* Option `log` can be a function taking the log entry as first parameter.


## 3.12.1 2019-07-25

* Support --seneca.quiet command line argument
* Give ready functions unique names to help debugging


## 3.12.0 2019-07-22

* Allow remote services to fully override local action patterns.
* Moved --seneca.print.tree debug print out to @seneca/debug plugin.
* Better action timeout log message.


## 3.11.0 2019-05-15

* Fixed explain$ transport issues.
* Updated `joi` to @hapi/joi


## 3.10.0 2019-05-12

* Added explain$ directive to seneca.act - see test/explain.test.js - allows message actions to provide context-specific explanation data for behaviour on an ad hoc basis.


## 3.9.0 2019-05-06

* Added custom$ and fixed$ directives to seneca.add - see test/custom.test.js:custom-add - allows fixed message arguments and meta custom values on individual messages.


## 3.8.4 2019-03-03

* Seneca.translate can include/exclude message properties.
* Added `log` event so that plugins can capture log entries directly.


## 3.8.3 2019-02-25

* Seneca.fail throws Seneca Errors, whereas Seneca.error creates them.
* Seneca.error can create plugin scoped errors.


## 3.8.2 2019-02-17

* Allow plugin names that are file paths, and allow . in plugin names and tags.
* Plugins with seneca prefixes (seneca- or seneca@/) win - thus joi and seneca-joi in particular, are no longer confused.


## 3.8.1 2019-02-10

* Fix action annotations - seneca-joi now works again.


## 3.8.0 2019-01-13

* Plugin Seneca instance has `init` convenience method for initialization action.
* Plugins can define local error codes with `errors` property.
* Updated `fail` method throws Seneca Eraro exceptions directly and supports plugin-local codes.
* Option to ensure plugins load only once, and to ignore plugins.


## 3.7.0 2018-07-18

* `role:seneca,cmd:ping` responds with instance and process metrics.
* Fixed memory leak in history: https://github.com/senecajs/seneca/issues/680 .
* Utility modules available via Seneca.util: Eraro, Jsonic, Nid, Patrun.
* `meta.custom` is now preserved properly over entire action pathway including transports.


## 3.6.0 2018-05-28

* `translate` method simplifies translating message patterns.
* Message metadata has `custom` sub-object that propogates with message.


## 3.5.0 2018-05-14

* Better format for fatal error messages.
* Passes `npm audit`.
* Fixed double `sub` call.


## 3.4.3 2017-10-13

* Supports --seneca.test to trigger test mode.
* Support SENECA_TEST enviroment variable.


## 3.4.2 2017-08-10

* Fixes priors bug #662.
* Removes errant debugging code.
* Fixes history pruning.
* Slightly neater test logs (suffix to IN/OUT indicates sync/async message).


## 3.4.1 2017-07-06

* Backwards compatibility fix for seneca-amqp-transport 2.2.0 (legacy.meta=true).


## 3.4.0 2017-07-03

* Verified working against Node 8.
* Added github standard code of conduct.
* Now using https://github.com/prettier/prettier as code format.
* Refactored message and reply meta data, making message tracking much easier; Actions and callbacks get a third parameter `meta`, that has all the details.
* Minor refactor of error handling so that errors are passed-through; intended for 4.x, enable with legacy.error=false.
* Next-generation transport (2X faster, new simpler API for transport writers) included in core Seneca; only http transport written; intended to be default transport in 4.x, enable with legacy.transport=false.
* As part of next-generation transport, a new message protocol that gives the message data priority as a JSON object, and placed Seneca meta data into the meta$ property.
* Action cache replaced by action history utility, making a decoupled seneca.reply method possible (as used (and needed) by next-generation transport).
* Fixed root deprecation warning; Better, but incomplete refactor of source files; some minor fixes;


## 3.3.0 2017-02-07

* Action callback can omit Error parameter (hapi style): http://senecajs.org/api/#method-add
* Minor updates for consistency with new API docs: http://senecajs.org/api
* Updated use-plugin to 0.3.2.
* Plugin options are now consistent with global options after plugin load.


## 3.2.0 2016-09-27

* Added .inward() api method.
* Added .outward() api method.
* Made logging safely stringify input.
* Fixed memory leak / timeout bug in gate-executor.


## 3.1.0 2016-09-16

* Correct issue with log handlers not working via command line
* Extracted out log handling into seneca-log-filters for ease of reuse in custom loggers
* Replaced the default log handler's filter logic with seneca-log-filters
* Bumped patrun to correct incorrect matches with partial patterns due to missing catchall
* Added error handling example in docs/examples/error-handling.js.
* Changed boot log message from 'hello' to 'seneca-started'.
* Updated salestax examples to work correctly.
* Removed old legacy parsing handlers as they caused crashes
* Added testable transport links


## 3.0.0 2016-08-26

* Refactored 'old' logging into it's own external plugin; seneca-legacy-logger.
* Added new adaptor based JSON logging. External loggers can now be used with Seneca.
* Created new 'built-in' logger which is used as the default logger if none are provided.
* Corrected bug in Seneca.util.deepextend via Lodash version bump.
* Updated gate-executor plugin to fix issues in load determinism and generally improve perf.
* Replaced large swathes custom code with Lodash to improve speed and reliability.
* Exposed parsepattern function via seneca.util.parsepattern as required by seneca-chain to function.
* Removed all 'dead' code marked legacy. Updated other parts of codebase with legacy comments for v.next.
* Removed default settings for seneca-admin as it is not a default loaded plugin.
* Set `options.actcache.active` to be false by default. Disables actcache feature by default.
* Moved `close_signals` from `options.internal` to `options.system`.
* Moved `catchall` from `options.internal` to `options.system`.
* Removed `options.schema` as it was only partially checking and needs a rethink.
* Removed mem-store as a required dependency in the package.
* Devolved store logic in 'store.js' fully to seneca-entity. Entites are now 'fully removed'.
* Devolved chain functionality into seneca-chain and removed from library. Moved all related tests.
* Devolved pin functionality into seneca-pin and removed from library. Moved all related tests.
* Removed seneca-web as a default loaded plugin. Removed related tests. Removed from package.
* Removed seneca-cluster as a default loaded plugin. Removed related tests. Removed from package.
* Removed seneca-seneca as a default loaded plugin. Removed related tests. Removed from package.
* Removed seneca-echo as a default loaded plugin. Removed related tests. Removed from package.
* Removed seneca-basic as a default loaded plugin. Removed related tests. Removed from package.
* Removed seneca-repl as a default loaded plugin. Removed related tests. Removed from package.
* Removed seneca-parambulator as a default loaded plugin. Removed related tests. Removed from package.
* Removed parambulator as a default loaded plugin. Removed related tests. Removed from package.
* Removed joi as a default loaded plugin. Removed related tests. Removed from package.
* Moved min required version of Node to greater than `4.0`. `0.10` and `0.12` are no longer supported.
* Added support for Node `6.x` with minimal changes to account for api differences.
* Removed LTS doc as it gives the wrong information. Website update to follow.
* Updated all dependencies. Locked deps because of `0.x` support have been updated too.
* Modified tests to account for breaking changes in both lab and code after updating to latest.
* Updated eslint-config-seneca with local rules and removed. Corrected peer dependency issues around linting plugins.
* Annotations are no longer stored in the repo and must be generated locally. Annotations are found in `docs/annotated`
* Annotations now work for the whole library, not just `seneca.js`
* Coverage report now generates as `/docs/coverage.html` and is not stored in the repo.
* Coverage and Annotations can now be generated via `npm run coverage` and `npm run annotate` respectively.
* Paired back and updated travis file. Plugins are now tested via `seneca-test-rig` instead of with Seneca.
* Moved older examples into folders for clarity and added another 5 examples showing more concepts; see `docs/examples`
* Removed ALL redundant code files from `test` put stubs in `test/stubs` folder. All tests are now in the root.
* Added test to show how to use exportmap in plugins to export values and functions; see `/test/plugin.test.js:L23`
* Removed old release scripts in favour of `docs/examples/create-a-release.md` and using seneca-test-rig for plugin testing.


## 2.1.0: 2016-05-20

* Fix for parambulator not correctly testing messages. PR #422
* Parambulator validation logic moved to it's own plugn. PR #420
* Allow validation provider to be swapped out (requires flag). PR #420
* Improvements to the test rig. PR #427, #405


## 2.0.1: 2016-04-13

* Filter undefined options. PR #386
* Enhancement to README. PR #391


## 2.0.0: 2016-03-22

* Update transport version to 1.2.0. PR #377
* Remove Seneca as a dependency. PR #378
* Remove entities as a default plugin. PR #379


## 1.4.0: 2016-03-16

* Add setting for immediate pinning. PR #358
* Allow overriding action timeout. PR #359
* Use lodash defaultsDeep to implement util.deepextend. PR #364
* Update transport dependency. PR #372


## 1.3.0: 2016-03-01

* Default tag when undefined. PR #349
* Update transport dependency. PR #351
* Update transport dependency. PR #352
* Add test and return listener address info. PR #353
* Add test for pinning. PR #357


## 1.2.0: 2016-02-17

* Entity is now loaded as a plugin from the seneca-entity module. PR #343
* `act` now can receive more than two arguments in the callback. PR #341


## 1.1.0: 2016-01-28

* Plugin options can now be loaded and provided asynchronously to future plugins.
See Issue #293 for further details.
* `Seneca` is now exposed as a property on the main exports. PR #320
* `strict.find` is a new option.  It allows not-found actions to default to returning
an empty object as the result, instead of erroring.  PR #333
* `seneca-web` is now at version 0.7.0, which includes support for hapi.  PR #331
* `seneca-mem-store` and `seneca-basic` are updated to the latest versions. PR #332
All issues for v1.1.0 are contained in the [1.1.0 milestone](https://github.com/senecajs/seneca/milestones/1.1.0)


## 1.0.0: 2016-01-11

* Fixed API wrapper so that original function name preserved. Issue #296
* Fixed CLI `--seneca.print.tree` arg so that it works correctly. Issue #235
* Seneca instance now passed as property on `add` callback function.  PR #290
* Dependencies updated to latest versions. PR #285 and #304


## 0.9.3: 2015-12-21

* Fixed calling error handler twice with the same error. Issue #245
* Fixed npm install error message. Issue #274
* Updated transport plugin to recent version


## 0.9.2: 2015-12-14

* Fixed seneca Error when loading old style plugin
* Revert deprecation warning from 0.9.0 when calling `act` during plugin initialization


## 0.9.1: 2015-12-08

* Fixed pins only working when they are provided as strings plus additional tests PR 268

## 0.9.0: 2015-12-03

  * `act` now displays a deprecation warning when its invoked within a plugin
    initialization function.  To disable deprecation warnings, run node with
    `--no-deprecation`. PR 254
  * `private$` is now exposed on seneca object. PR 260
  * The repl is now an external plugin, enabled by default.  To disable set
    `default_plugins.repl` to false when creating seneca object. PR 255
  * Cluster is now an external plugin, enabled by default.  To disable set
    `default_plugins.cluster` to false when creating seneca object. PR 256
  * Closing seneca now removes all relevant event listeners. PR 259
  * `has` function now converts strings to javascript objects. PR 262
  * Internal cleanup and organization of code, as well as more tests.


## 0.8.0: 2015-11-20

   * Fixed seneca.print.tree[all] argument not being passed correctly to optioner.
     Issue 177.
   * Fix minor memory leak, when seneca closed it didn't detach process
     listeners.  Pull request 230 and issue 226.
   * Fix api_delegate not calling client and server with arguments.  Pull
     request 218.
   * Throw when trying to use seneca in cluster mode on node 0.10.  This is do to
     to cluster support in node not working correctly prior to version 0.12.0.
     Pull request 227.
   * Outdated dependencies are updated to their latest stable ES5 versions.  
     Pull request 236.
   * New function added to seneca named `decorate`.  Used to extend the core
     seneca object with new functionality.  Pull request 233.
   * Support data store `merge$` ability.  Pull request 217.
   * Support added for arrays to be used as defaults in actions. Issue 185.
   * General code cleanup and linting of internal code to follow style guide.  
     More tests were also added to increase code coverage.  Pull requests 207,
     208, 214, 215, 223, 229, 238

   For all of the release information please view the 0.8.0 milestone on github:
   https://github.com/senecajs/seneca/milestones/0.8.0


## 0.7.2: 2015-10-27

   * Fix support for catchall (without pins) clients. Issue 199. Pull
     request 200.


## 0.7.1: 2015-10-05

   * repl now supports quit/exit command
   * seneca.sub provides subscription pattern via meta$.sub


## 0.7.0: 2015-10-04

   * support node 4
   * update to patrun 0.5; now supports glob adds
   * new documentation system


## 0.6.5: 2015-09-04

   * revert to non-strict adds so that priors can be subset patterns, see issues 145, 149


## 0.6.4: 2015-07-29

   * bug fixes for issues: 144, 141, 143
   * documentation article on priors, issue 147


## 0.6.3: 2015-07-12

   * Use lab instead of mocha for unit testing
   * Use jsonic.stringify for consistent object string descriptions
   * Fix action-id/transaction-id edge cases; ids now transfer fully over priors and processes
   * Moved to docpad for github pages site
   * Rewrote getting started guide
   * Bug fixes for github issues: 135


## 0.6.2: 2015-06-22

   * REPL enhanced, now accepts literal jsonic patterns and traces action flow
   * Option debug.callpoint adds call point source file and line number tracing to logging
   * Bug fixes for github issues: 106, 125, 87, 110, 114, 130
   * Added logging option: --seneca.log.short makes all ids 2 chars in length
   * Added debug option: --seneca.print.tree(.all) - prints pattern tree to console
   * Bug fixes and minor updates to seneca-transport, seneca-web, seneca-basic, seneca-mem-store


## 0.6.1: 2015-02-04

   * "zig" style control flow for neater code
   * Much improved error logging and action tracing
   * Plugin initialization errors are fatal
   * Transport mapping sub-system completely refactored
   * Bug fixes for github issues: 92, 88, 86, 80, 97


## 0.5.21: 2014-10-07

   * Bug fixes for github issues: 70, 65, 48, 45


## 0.5.20: 2014-09-07

   * More standardized log messages that keep fields consistent
   * Regexp can be used to filter logs
   * Refactored plugin code into lib/plugin-utils
   * Fixed most github issues


## 0.5.19: 2014-07-13

   * Removed builtin plugins - all now in separate modules.
   * Updated to seneca-web 0.2 - now with admin module
   * Fixed broken .client and .listen chaining


## 0.5.18: 2014-07-09

   * Major update to message transport mechanism
   * Added plugin init queue so seneca.ready is no longer required
   * Added role:util,note:true actions for note storage, for inter-plugin data sharing
   * Moved plugin loading to new module, use-plugin
   * Moved utility functions to common
   * Removed deprecated functions
   * Added action execution cache
   * Improved error reporting


## 0.5.17: 2014-04-10

   * Moved standard store test to separate seneca-store-test module


## 0.5.16: 2014-04-09

   * use norma for api function arguments
   * parambulator arg checking moved into arg specification
   * stats moved outside to rolling-stats module
   * seneca.fix sets fixed args
   * started annotating source code
   * small improvement to error handling and logging


## 0.5.15: 2014-01-28

   * entity objects now use prototype style javascript objects - there's lots of them


## 0.5.14: 2013-10-30

   * moved web to own module, seneca-web
   * moved transport to own module, seneca-transport
   * transport now uses patterns, no longer hard-coded into seneca.js


## 0.5.13: 2013-10-01

   * moved pattern matcher into own module: patrun
   * added stats collection for actions
   * jshint applied to code, use npm run-script build


## 0.5.12: 2013-09-13

   * argsparser replaced with jsonic module
   * added act_if convenience method
   * deepextend can handle circular references
   * argprops cleans $ args


## 0.5.11: 2013-08-29

   * parambulator arg validation logged


## 0.5.10: 2013-08-18

   * added listen method for easy launching of services
   * added client method for easy http access of services


## 0.5.9: 2013-07-09

   * add export feature for plugins
   * seneca.depends - check plugin dependencies registered
   * API CHANGE: seneca.fail throws if no callback      
   * API CHANGE: seneca.http, mapping spec, data:true means place req.body into 'data' arg
   * API CHANGE: no async inside module def init:_plugin_ used instead for async init
   * API CHANGE: seneca.service replaced by seneca.export('web')


## 0.5.8: 2013-05-29

   * Entities get an inspect() function for util.inspect
   * Entity.toString prints nicer object values
   * SENECA_LOG environment variable can be used instead of --seneca.log command line arg
   * Seneca instance given to plugin init function includes a context object with reference to calling code module
   * Logging output slightly prettier
   * Config plugin looks for seneca.config.js in calling code folder
   * Config plugin supports environments


## 0.5.3: 2013-03-26

   * seneca.util.deepextend supports boxed types, thanks Mircea!
