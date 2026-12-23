/* Copyright © 2026 Richard Rodger and other contributors, MIT License. */

// What Seneca gives to its patrun routers, and what it asks of them.


import { error } from './common'
import { describe_msg } from './redact'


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
function check_pattern_values(
  instance: any,
  method: string,
  patobj: any,
): void {
  const err = pattern_value_error(instance, method, patobj)

  if (err) {
    throw err
  }
}


// The error for such a pattern, or null. The rest of the pattern is
// described as a message is, without the values of secret-looking keys.
function pattern_value_error(instance: any, method: string, patobj: any): any {
  const bad = bad_pattern_value(patobj)

  return null == bad ? null : error('pattern_value', {
    method,
    key: bad.key,
    value: bad.value,
    pattern: describe_msg(instance, patobj),
  })
}


// The patterns of the actions which have the properties of this one.
// `instance` and `method` are as for `check_pattern_values`.
function list_patterns(instance: any, method: string, patobj: any): any[] {
  const part = null == patobj ? {} : patobj

  if ('object' !== typeof part || Array.isArray(part)) {
    return []
  }

  check_pattern_values(instance, method, part)

  const pairs = pattern_pairs(part)

  return pairs
    ? instance.private$.actrouter.list(pairs).map((entry: any) => entry.pattern)
    : []
}


// The data that a router holds for exactly this pattern, or null. This is
// not `find`, which takes a message: matched as one, a pattern with a
// glob may find another, and one that is not held may match a glob, or a
// `*`, of one that is. `rules` is as for `pattern_pairs`.
function get_pattern(router: any, patobj: any, rules?: boolean): any {
  const pairs = pattern_pairs(patobj, rules)
  return pairs ? router.get(pairs) : null
}


export {
  check_pattern_values,
  pattern_value_error,
  list_patterns,
  get_pattern,
}
