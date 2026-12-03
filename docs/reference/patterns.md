# Patterns reference

A *pattern* is a set of property names and values. An action is added
for a pattern, and a message is handled by the action whose pattern it
matches most specifically.

## Writing patterns

Patterns are given as objects or as [Jsonic](https://github.com/tabnas/jsonic)
strings. Jsonic is a relaxed JSON: no outer braces, unquoted keys and
simple values, `,` between pairs.

```js
seneca.add({ role: 'shop', cmd: 'get' }, action)
seneca.add('role:shop,cmd:get', action)
```

Both forms can be combined: a string followed by an object, with the
object's properties merged over the string's.

```js
seneca.add('role:shop', { cmd: 'get' }, action)
seneca.act('role:shop,cmd:get', { id: 123 }, callback)
```

Only scalar values (strings, numbers, booleans) are pattern values. A
property whose value is an object or a function is a validation rule
(below), and properties whose names end in `$` are directives
(see [Message directives](message-directives.md)).

### Canonical form

Seneca normalizes a pattern to a string of `key:value` pairs sorted by
key and joined with commas: `{ cmd: 'get', role: 'shop' }` becomes
`cmd:get,role:shop`. Values are compared as strings, so `a:1` and
`{ a: 1 }` are the same pattern, and a message `{ a: '1' }` matches it.
`seneca.util.pattern(obj)` returns the canonical form.

### The empty pattern

`seneca.add('', action)` (or `{}`) adds a catch-all action that handles
any message no other pattern matches.

## Matching

Matching is performed by [patrun](https://github.com/rjrodger/patrun):

1. A pattern matches a message when every property of the pattern is
   present in the message with the same (string) value. Extra message
   properties are ignored. Only a message property whose value is a
   string, a number or a boolean is compared: an array or another
   object matches no pattern value.
2. Among matching patterns, the one with the most properties wins.
3. Among matching patterns with the same number of properties, patrun
   walks property names in alphabetical order, so the pattern that fixes
   the alphabetically earlier property wins: for a message `a:1,b:1,c:1`
   with actions `a:1,b:1` and `a:1,c:1`, the `a:1,b:1` action runs.
   The option [`pattern.order`](options.md#pattern) names properties
   that are walked before the others: with `pattern: { order: ['srv'] }`
   a message `cmd:list,srv:user` with actions `cmd:list` and `srv:user`
   runs the `srv:user` action. It changes this rule only, and changes
   it alike for translations and subscriptions, which are matched by
   the same rules.
4. Among matching patterns with the same property names, an exact
   value comes before a wildcard (see [Wildcards](#wildcards)).
5. If nothing matches, the catch-all action runs if there is one;
   otherwise the message fails with `act_not_found` (or gets a `default$`
   result, or `{}` when `strict.find` is false).

These rules give one action for a message, whatever the order in which
the actions were added.

A new action for a pattern that already exists does not replace the
existing one: it becomes the current action and the existing one becomes
its *prior*, callable with `this.prior(msg, reply)` (see
[Extend actions with priors](../how-to/extend-actions-with-priors.md)).
Which existing action becomes the prior is controlled by `strict.add`.

### Wildcards

A pattern value of `*` matches any string, number or boolean: the
message only has to have the property with such a value. Like any other
pattern value, it does not match an array or another object (rule 1 of
[Matching](#matching)). Other pattern values may contain the glob
characters `*` (any characters) and `?` (one character), and match the
message values that fit the glob. In a glob, `**` is a star itself and
`*?` a question mark itself.

A wildcard counts as a property like any other, so the pattern with the
most properties still wins. Matching patterns with the same property
names are told apart at the first property, in the order of rule 3,
where their values differ: an exact value comes before a glob, and a
glob before `*`. Of two globs the narrower comes first, the one that
matches only values that the other matches too: `cmd:li*` before
`cmd:l*`. Where neither of two globs is the narrower, their order is
still fixed, by the tests in
[patrun's README](https://github.com/rjrodger/patrun#match-values-with-glob-expressions).
With actions `x:1`, `x:1*` and `x:*`, a message `x:1` runs the first,
`x:12` the second and `x:2` the third.

An action for an exact value does not hide a wildcard from the messages
that it does not match itself. With actions `role:shop,cmd:*` and
`role:shop,cmd:price,item:sample`, a message
`role:shop,cmd:price,item:apple` runs the `cmd:*` action.

### Queries

`seneca.list(query)`, `seneca.wrap(query, wrapper)` and the deprecated
`seneca.findpins(query)` select the patterns of existing actions. A
query is not matched as a message is. It selects the patterns that have
every property of the query, where a value is asked for exactly, and
`*` asks for the property with any value:
`seneca.list('role:shop,cmd:*')` lists the patterns with `role:shop` and
a `cmd` property, those whose own `cmd` value is a glob or `*` among
them.

A glob in a query is not a test of other values:
`seneca.list('role:shop,cmd:get*')` lists a pattern that has the glob
`get*` itself, and not `role:shop,cmd:getall`. To select by a test of
your own, filter the list:

```js
seneca.list('role:shop,cmd:*').filter((pat) => pat.cmd.startsWith('get'))
```

## Pins

A *pin* is a pattern used to select a set of actions, typically for
transports: `pin: 'role:shop,cmd:*'`. Several pins are given as an
array: `pin: ['role:shop', 'role:cart']`. A client pin becomes the
pattern of the client's action, so its wildcards match message values
as above. Where a pin selects existing actions, as in `seneca.wrap`, and
in transport plugins that look up the actions of a listener's pin with
`seneca.findpins`, it is a [query](#queries). The utility
`seneca.util.pins(pin)` also accepts one string with patterns separated
by `;` and returns the array of pattern objects, but `seneca.client()`
does not split such strings. `seneca.util.pincanon(pin)` returns the
canonical string of a pin.

## Validation rules

Object and function values in a pattern are compiled into a
[Shape](https://github.com/rjrodger/shape) shape that validates the
message before the action runs (when `valid.message` is on):

```js
seneca.add({ role: 'shop', cmd: 'get', id: Number }, action)
seneca.add('role:shop,cmd:put', { item: { name: String, price: Number } }, action)

const { Required, Default } = seneca.valid
seneca.add({ role: 'shop', cmd: 'find', query: Required({}), limit: Default(10) }, action)
```

A failing message gets an `act_invalid_msg` error whose
`details.props` lists the failures. Defaults in the shape are applied to
the message. Rules built with Gubu, Shape's predecessor, are rejected
with `add_gubu_shape`.

The rules are recorded on the action definition as `rules`. An action
function's `validate` property is also merged into `rules` (for
documentation tools) but is not enforced.

## Inspecting patterns

* `seneca.has(pattern)`: true if an action exists for exactly this
  pattern.
* `seneca.find(pattern, { exact: true })`: the action definition for the
  pattern; without `exact`, the definition that would handle a message
  with these properties.

  Where no action has the pattern itself, both answer for a message
  with exactly these properties. So `seneca.has('cmd:get')` is also true
  when an action `cmd:*` or `cmd:g*` would take the value, and when
  there is a catch-all action. To ask whether a pattern itself has an
  action, look for it among the patterns of `seneca.list(pattern)`,
  which also gives the patterns that add properties to it.
* `seneca.list(query)`: the patterns of all actions that the
  [query](#queries) selects; `seneca.list()` lists all patterns. The
  order of the list does not depend on the order of adding.
