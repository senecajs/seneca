/* Copyright © 2026 Richard Rodger and other contributors, MIT License. */
'use strict'

// Patterns with glob values and with the `*`: which action a message
// runs, what the queries of `list`, `wrap`, `find` and `has` select, and
// which subscriptions a message calls.

const assert = require('node:assert/strict')
const { describe, it } = require('node:test')

const Seneca = require('..')

// An instance whose actions each reply with their own name.
function make(actions, opts) {
  const si = Seneca({ legacy: false, ...opts })
    .test()
    .quiet()

  Object.keys(actions || {}).forEach((name) => {
    si.message(actions[name], async function () {
      return { who: name }
    })
  })

  return si
}

// The name of the action that a message runs, or the error code.
async function who(si, msg) {
  try {
    return (await si.post(msg)).who
  } catch (err) {
    return err.code
  }
}

// An action that names itself around the reply of its prior.
function around(name) {
  return function (msg, reply) {
    this.prior(msg, function (err, out) {
      reply(err, { who: name + '(' + (out && out.who) + ')' })
    })
  }
}

// The patterns of the actions added by a test, as canonical strings.
function patterns(si, query) {
  return si
    .list(query)
    .map((pat) => si.util.pattern(pat))
    .filter((pat) => !pat.includes('sys:') && !pat.includes('role:seneca'))
}

describe('pattern-glob', function () {
  it('most-properties-win', async () => {
    const si = make({ A: 'a:1', BC: 'b:2,c:3' })

    assert.equal(await who(si, 'a:1,b:2,c:3'), 'BC')
    assert.equal(await who(si, 'a:1,b:2'), 'A')
    assert.equal(await who(si, 'b:2,c:3'), 'BC')
  })

  it('narrower-glob-first', async () => {
    // The order of adding makes no difference.
    const wide_first = make({ L: 'cmd:l*', LI: 'cmd:li*' })
    const narrow_first = make({ LI: 'cmd:li*', L: 'cmd:l*' })

    for (const si of [wide_first, narrow_first]) {
      assert.equal(await who(si, 'cmd:list'), 'LI')
      assert.equal(await who(si, 'cmd:load'), 'L')
      assert.equal(await who(si, 'cmd:save'), 'act_not_found')
    }
  })

  it('exact-then-glob-then-star', async () => {
    const si = make({ STAR: 'cmd:*', L: 'cmd:l*', LIST: 'cmd:list' })

    assert.equal(await who(si, 'cmd:list'), 'LIST')
    assert.equal(await who(si, 'cmd:load'), 'L')
    assert.equal(await who(si, 'cmd:save'), 'STAR')

    // The star asks for a value, and the empty string is one.
    assert.equal(await who(si, { cmd: '' }), 'STAR')
    assert.equal(await who(si, 'other:1'), 'act_not_found')
  })

  it('glob-beside-exact-value', async () => {
    // An action with the exact value and more properties does not hide
    // the glob from a message that lacks those properties.
    const si = make({
      ANY: 'role:shop,cmd:*',
      SAMPLE: 'role:shop,cmd:price,item:sample',
    })

    assert.equal(await who(si, 'role:shop,cmd:price,item:sample'), 'SAMPLE')
    assert.equal(await who(si, 'role:shop,cmd:price,item:apple'), 'ANY')
    assert.equal(await who(si, 'role:shop,cmd:price'), 'ANY')
  })

  it('message-values', async () => {
    const si = make({ ONE: 'a:1', YES: 'b:true', X: 'c:x' })

    // Strings, numbers and booleans are compared as text.
    assert.equal(await who(si, { a: 1 }), 'ONE')
    assert.equal(await who(si, { a: '1' }), 'ONE')
    assert.equal(await who(si, { b: true }), 'YES')
    assert.equal(await who(si, { b: 'true' }), 'YES')

    // No other value matches, whatever text it converts to.
    assert.equal(await who(si, { c: ['x'] }), 'act_not_found')
    assert.equal(await who(si, { c: new String('x') }), 'act_not_found')
    assert.equal(await who(si, { c: { toString: () => 'x' } }), 'act_not_found')
    assert.equal(await who(si, { a: 1n }), 'act_not_found')

    // Such a value does not get in the way of the other properties.
    assert.equal(await who(si, { a: 1, c: ['x'] }), 'ONE')
  })

  it('list-queries', async () => {
    const si = make({
      PUT: 'role:shop,cmd:put',
      ANY: 'role:shop,cmd:*',
      GETS: 'role:shop,cmd:get*',
      GET: 'role:shop,cmd:get',
      OTHER: 'role:cart,cmd:get',
    })
    await si.ready()

    // In a fixed order: exact values as text, then globs, then the star.
    const shop = [
      'cmd:get,role:shop',
      'cmd:put,role:shop',
      'cmd:get*,role:shop',
      'cmd:*,role:shop',
    ]
    assert.deepEqual(patterns(si, 'role:shop'), shop)

    // A `*` in a query asks for the property, with any value.
    assert.deepEqual(patterns(si, 'role:shop,cmd:*'), shop)
    assert.deepEqual(patterns(si, 'role:*,cmd:get'), [
      'cmd:get,role:cart',
      'cmd:get,role:shop',
    ])

    // Any other value is asked for exactly. A glob is not a test of the
    // values of other patterns: it asks for the pattern with that glob.
    assert.deepEqual(patterns(si, 'role:shop,cmd:get'), ['cmd:get,role:shop'])
    assert.deepEqual(patterns(si, 'role:shop,cmd:get*'), ['cmd:get*,role:shop'])
    assert.deepEqual(patterns(si, 'role:shop,cmd:g*'), [])
    assert.deepEqual(patterns(si, 'role:shop,cmd:p?t'), [])

    assert.deepEqual(
      si.findpins('role:shop,cmd:*').map((pat) => si.util.pattern(pat)),
      shop,
    )
  })

  it('wrap-with-star', async () => {
    const si = make({
      GET: 'role:shop,cmd:get',
      ANY: 'role:shop,cmd:*',
      GETS: 'role:shop,cmd:get*',
      OTHER: 'role:cart,cmd:get',
    })
    await si.ready()

    si.wrap('role:shop,cmd:*', around('W'))
    await si.ready()

    // Every action with the property is wrapped, those whose own value
    // is a glob or the star too, and each keeps its own action as prior.
    assert.equal(await who(si, 'role:shop,cmd:get'), 'W(GET)')
    assert.equal(await who(si, 'role:shop,cmd:getall'), 'W(GETS)')
    assert.equal(await who(si, 'role:shop,cmd:put'), 'W(ANY)')
    assert.equal(await who(si, 'role:cart,cmd:get'), 'OTHER')
  })

  it('wrap-with-glob-selects-that-pattern', async () => {
    const si = make({
      GET: 'role:shop,cmd:get',
      GETALL: 'role:shop,cmd:getall',
      GETS: 'role:shop,cmd:get*',
    })
    await si.ready()

    si.wrap('role:shop,cmd:get*', around('W'))
    await si.ready()

    assert.equal(await who(si, 'role:shop,cmd:get'), 'GET')
    assert.equal(await who(si, 'role:shop,cmd:getall'), 'GETALL')
    assert.equal(await who(si, 'role:shop,cmd:getone'), 'W(GETS)')
  })

  it('prior-of-a-glob-pattern', async () => {
    // The text of `a*` is a value that the glob `a?` takes, and the text
    // of `*` one that `?` takes, so matching a pattern as a message would
    // find the wrong action. Either order of adding.
    for (const names of [
      ['AQ', 'AS', 'ONE', 'STAR'],
      ['STAR', 'ONE', 'AS', 'AQ'],
    ]) {
      const pats = { AQ: 'cmd:a?', AS: 'cmd:a*', ONE: 'x:?', STAR: 'x:*' }
      const actions = {}
      names.forEach((name) => (actions[name] = pats[name]))

      const si = make(actions)
      await si.ready()

      si.add('cmd:a*', around('O'))
      si.wrap('x:*', around('W'))
      await si.ready()

      assert.equal(await who(si, 'cmd:abc'), 'O(AS)')
      assert.equal(await who(si, 'cmd:ab'), 'AQ')
      assert.equal(await who(si, 'x:abc'), 'W(STAR)')
      assert.equal(await who(si, 'x:a'), 'W(ONE)')
    }
  })

  it('prior-of-an-escaped-glob', async () => {
    // `**` is the star character itself, so the pattern does not match
    // its own text.
    const si = make({ ESC: 'cmd:**' })
    await si.ready()

    assert.equal(await who(si, { cmd: '*' }), 'ESC')
    assert.equal(await who(si, { cmd: '**' }), 'act_not_found')

    si.add('cmd:**', around('O'))
    await si.ready()
    assert.equal(await who(si, { cmd: '*' }), 'O(ESC)')

    si.wrap('cmd:*', around('W'))
    await si.ready()
    assert.equal(await who(si, { cmd: '*' }), 'W(O(ESC))')
  })

  it('strict-add-with-globs', async () => {
    // With strict.add, only an action with the same pattern is a prior.
    const si = make({ AQ: 'cmd:a?', AS: 'cmd:a*' }, { strict: { add: true } })
    await si.ready()

    si.add('cmd:a*', around('O'))
    si.add('cmd:ab*', around('N'))
    await si.ready()

    assert.equal(await who(si, 'cmd:acd'), 'O(AS)')
    assert.equal(await who(si, 'cmd:abc'), 'N(null)')
  })

  it('find-and-has-exactly', async () => {
    const si = make({
      AQ: 'cmd:a?',
      AS: 'cmd:a*',
      ESC: 'cmd:**',
      STAR: 'x:*',
      RULE: { y: 'r*', z: Number },
    })
    await si.ready()

    assert.equal(si.find('cmd:a*', { exact: true }).pattern, 'cmd:a*')
    assert.equal(si.find('cmd:a?', { exact: true }).pattern, 'cmd:a?')
    assert.equal(si.find('cmd:**', { exact: true }).pattern, 'cmd:**')
    assert.equal(si.find('x:*', { exact: true }).pattern, 'x:*')

    assert.ok(si.has('cmd:a*'))
    assert.ok(si.has('cmd:**'))
    assert.ok(si.has('x:*'))

    // Validation rules are not part of the pattern.
    assert.equal(si.find({ y: 'r*' }, { exact: true }).pattern, 'y:r*')
    assert.equal(
      si.find({ y: 'r*', z: Number }, { exact: true }).pattern,
      'y:r*',
    )

    // Every pattern listed is found again as itself.
    for (const pat of si.list()) {
      assert.equal(si.find(pat, { exact: true }).pattern, si.util.pattern(pat))
    }

    // Without `exact`, the pattern is a message, as before.
    assert.equal(si.find('cmd:ab').pattern, 'cmd:a?')
    assert.equal(si.find('cmd:abc').pattern, 'cmd:a*')
    assert.equal(si.find('x:1').pattern, 'x:*')
  })

  it('transport-info', async () => {
    const si = make({
      GET: 'role:shop,cmd:get',
      AQ: 'cmd:a?',
      AS: 'cmd:a*',
      ESC: 'cmd:**',
      STAR: 'x:*',
    })
    si.add('role:far,cmd:*', { client$: true }, function (msg, reply) {
      reply()
    })
    await si.ready()

    const info = si.export('transport/utils').info()

    for (const pat of [
      'cmd:get,role:shop',
      'cmd:a?',
      'cmd:a*',
      'cmd:**',
      'x:*',
    ]) {
      assert.equal(info.local[pat], si.find(pat, { exact: true }).id, pat)
    }

    const ids = Object.values(info.local)
    assert.equal(new Set(ids).size, ids.length)

    assert.deepEqual(Object.keys(info.remote), ['cmd:*,role:far'])
  })

  it('subscriptions', async () => {
    // The patterns of the subscriptions called for a message, in the
    // order they are called.
    async function called(subs, msg) {
      const si = make({ ANY: '' })
      const seen = []

      subs.forEach((pat) => {
        si.sub(pat, function () {
          seen.push(pat)
        })
      })
      await si.ready()

      seen.length = 0
      await si.post(msg)
      return seen
    }

    // A subscription is called for the messages that its own pattern
    // matches, whatever was subscribed before it.
    assert.deepEqual(await called(['a:*', 'a:2'], 'a:1'), ['a:*'])
    assert.deepEqual(await called(['a:*', 'a:2'], 'a:2'), ['a:2', 'a:*'])
    assert.deepEqual(await called(['a:2', 'a:*'], 'a:1'), ['a:*'])
    assert.deepEqual(await called(['a:1?', 'a:1*'], 'a:123'), ['a:1*'])
    assert.deepEqual(await called(['a:1*', 'a:12*'], 'a:13'), ['a:1*'])
    assert.deepEqual(await called(['a:?', 'a:*'], 'a:123'), ['a:*'])

    // Every subscription that matches is called: exact values, then
    // globs with the narrower first, then the star.
    assert.deepEqual(await called(['a:*', 'a:1*', 'a:12', 'a:12*'], 'a:12'), [
      'a:12',
      'a:12*',
      'a:1*',
      'a:*',
    ])

    // Subscriptions to one pattern are called in the order subscribed.
    const si = make({ ANY: '' })
    const seen = []
    si.sub('a:1*', () => seen.push('first'))
    si.sub('a:*', () => seen.push('star'))
    si.sub('a:1*', () => seen.push('second'))
    await si.ready()
    seen.length = 0
    await si.post('a:1')
    assert.deepEqual(seen, ['first', 'second', 'star'])
  })

  it('prior-by-exact-pattern', async () => {
    // The canonical string of a pattern leaves out a property name with
    // a `$` inside it, so these two patterns have the same one. Each
    // still keeps its own prior.
    const si = make({
      ONE: { a$b: '?', c: 'x' },
      STAR: { a$b: '*', c: 'x' },
    })
    await si.ready()

    si.add({ a$b: '*', c: 'x' }, around('O'))
    await si.ready()

    assert.equal(await who(si, { a$b: 'zz', c: 'x' }), 'O(STAR)')
    assert.equal(await who(si, { a$b: 'z', c: 'x' }), 'ONE')
  })

  it('lookups-do-not-list-the-router', async () => {
    // Listing a router takes time in proportion to its patterns, so a
    // lookup for each `add` and `sub` must not do it.
    const si = make()
    await si.ready()

    const count = { act: 0, sub: 0 }
    const actrouter = si.private$.actrouter
    const subrouter = si.private$.subrouter.inward
    const actlist = actrouter.list
    const sublist = subrouter.list

    actrouter.list = function () {
      count.act++
      return actlist.apply(this, arguments)
    }
    subrouter.list = function () {
      count.sub++
      return sublist.apply(this, arguments)
    }

    const action = (msg, reply) => reply({ who: 'A' })
    const seen = []

    for (let i = 0; i < 200; i++) {
      si.sub({ topic: 't' + i }, () => seen.push('t' + i))
      si.sub({ topic: 't' + i + '?' }, () => seen.push('t' + i + '?'))
      si.add({ cmd: 'c' + i }, action)
      si.add({ cmd: 'c' + i + '?' }, action)
      si.add({ cmd: 'c' + i + '?' }, around('O'))
      assert.ok(si.has({ cmd: 'c' + i + '?' }))
      assert.equal(
        si.find({ cmd: 'c' + i + '?' }, { exact: true }).pattern,
        'cmd:c' + i + '?',
      )
    }
    await si.ready()

    assert.deepEqual(count, { act: 0, sub: 0 })

    assert.equal(await who(si, 'cmd:c7'), 'A')
    assert.equal(await who(si, 'cmd:c7x'), 'O(A)')
    assert.equal(await who(si, 'cmd:c17x'), 'O(A)')

    seen.length = 0
    await si.post('cmd:c7,topic:t7')
    await si.post('cmd:c7,topic:t17')
    assert.deepEqual(seen, ['t7', 't17', 't1?'])
  })

  it('long-glob', async () => {
    // Asking for a pattern does not compile its glob.
    const si = make({ A: 'a:y*' })
    await si.ready()

    const long = 'x'.repeat(130000) + '*'

    assert.equal(si.has({ a: long }), false)
    assert.equal(si.find({ a: long }, { exact: true }), null)
  })

  it('find-pattern', async () => {
    const Patrun = require('patrun')
    const { find_pattern, hold_pattern } = require('../lib/common')

    // A router that counts its listings.
    function make_router() {
      const router = Patrun({ gex: true })
      const list = router.list
      router.lists = 0
      router.list = function () {
        router.lists++
        return list.apply(this, arguments)
      }
      return router
    }

    // Data that is noted when it is added is found by one `find`.
    const router = make_router()
    const add = (pat) => {
      const data = { pat }
      router.add(pat, data)
      hold_pattern(pat, data)
      return data
    }

    const one = add({ a: 'x?' })
    const any = add({ a: 'x*' })
    const star = add({ a: '*' })
    const ab = add({ a: 1, b: true })
    const cd = add({ c: 1.5, d: '*' })
    const quoted = add({ e: 'x","f","y' })
    const root = add({})

    assert.equal(find_pattern(router, { a: 'x*' }), any)
    assert.equal(find_pattern(router, { a: 'x?' }), one)
    assert.equal(find_pattern(router, { a: '*' }), star)
    assert.equal(find_pattern(router, {}), root)

    // Values that differ only in how they are written are one pattern.
    assert.equal(find_pattern(router, { b: 'true', a: '1' }), ab)
    assert.equal(find_pattern(router, { d: '*', c: '1.5' }), cd)

    // A pattern is not found by a value that one of its globs takes, nor
    // by some of its properties, nor with more.
    assert.equal(find_pattern(router, { a: 'xy' }), undefined)
    assert.equal(find_pattern(router, { a: 1 }), undefined)
    assert.equal(find_pattern(router, { a: 1, b: true, c: 1 }), undefined)
    assert.equal(find_pattern(router, { c: 1.5, d: 'z' }), undefined)

    // Text that looks like the separators of a key is only text.
    assert.equal(find_pattern(router, { e: 'x","f","y' }), quoted)
    assert.equal(find_pattern(router, { e: 'x', f: 'y' }), undefined)

    // A property that is not set is not part of a pattern. A validation
    // rule is passed over only where the pattern may have rules.
    assert.equal(find_pattern(router, { a: 'x*', n: null, u: void 0 }), any)
    assert.equal(find_pattern(router, { a: 'x*', r: Number }, true), any)
    assert.equal(find_pattern(router, { a: 'x*', r: Number }), undefined)
    assert.equal(find_pattern(router, { a: 'x*', r: 1n }, true), undefined)

    assert.equal(router.lists, 0)

    // The router is asked each time, so what its owner does to it shows.
    router.remove({ a: 'x*' })
    assert.equal(find_pattern(router, { a: 'x*' }), undefined)
    assert.equal(find_pattern(router, { a: 'x?' }), one)
    assert.equal(router.lists, 0)

    // A glob with an escape does not match its own text, so the router
    // has to list for it.
    const escaped = add({ a: 'x**' })
    assert.equal(find_pattern(router, { a: 'x**' }), escaped)
    assert.equal(find_pattern(router, { a: 'y*?' }), undefined)
    assert.equal(router.lists, 2)

    // Of data that was added without a note, it cannot be told which
    // pattern it is for. The answer is then null, and is given without a
    // listing: the caller matches the pattern as a message, as before.
    const other = make_router()
      .add({ a: 'x?' }, 'ONE')
      .add({ a: 'x*' }, 'ANY')
      .add({ a: 1, b: true }, 'AB')
      .add({}, 'ROOT')

    assert.equal(find_pattern(other, { a: 'x*' }), null)
    assert.equal(find_pattern(other, { a: 'xy' }), null)
    assert.equal(find_pattern(other, { b: 'true', a: '1' }), null)
    assert.equal(find_pattern(other, {}), null)
    assert.equal(find_pattern(other, { z: 1 }), undefined)
    assert.equal(other.lists, 0)
  })

  it('supplied-router', async () => {
    // A router that is given with subscriptions in it keeps them, and is
    // not listed for each subscription that is added.
    const inward = Seneca.util.Patrun({ gex: true })
    const seen = []

    inward.add({ topic: '*' }, [() => seen.push('owner-any')])
    inward.add({ topic: 't7' }, [() => seen.push('owner-t7')])

    const list = inward.list
    let lists = 0
    inward.list = function () {
      lists++
      return list.apply(this, arguments)
    }

    const si = make({ ANY: '' }, { internal: { subrouter: { inward } } })

    for (let i = 0; i < 100; i++) {
      si.sub({ topic: 't' + i }, () => seen.push('t' + i))
    }
    si.sub({ other: 1 }, () => seen.push('other'))
    si.sub({ other: 1 }, () => seen.push('other-again'))
    await si.ready()

    seen.length = 0
    await si.post({ topic: 't7', other: 1 })

    assert.ok(seen.includes('owner-t7'))
    assert.ok(seen.includes('owner-any'))
    assert.ok(seen.includes('t7'))
    assert.deepEqual(
      seen.filter((name) => name.startsWith('other')),
      ['other', 'other-again'],
    )
    assert.equal(lists, 0)
  })

  it('shared-router', async () => {
    // A router given to two instances is one router: each sees what the
    // other subscribed.
    const inward = Seneca.util.Patrun({ gex: true })
    const seen = []

    const a = make({ Y: 'y:1' }, { internal: { subrouter: { inward } } })
    const b = make({}, { internal: { subrouter: { inward } } })

    b.sub('x:1', () => seen.push('x'))
    a.sub('y:1', () => seen.push('a'))
    b.sub('y:1', () => seen.push('b'))
    a.sub('y:*', () => seen.push('a*'))
    b.sub('y:*', () => seen.push('b*'))
    await a.ready()
    await b.ready()

    seen.length = 0
    await a.post('y:1')
    assert.deepEqual(seen, ['a', 'b', 'a*', 'b*'])

    // The owner of the router takes a pattern out: a later subscription
    // to it starts again.
    inward.remove({ y: 1 })
    a.sub('y:1', () => seen.push('again'))

    seen.length = 0
    await a.post('y:1')
    assert.deepEqual(seen, ['again', 'a*', 'b*'])
  })

  it('strict-add-by-exact-pattern', async () => {
    const si = make(
      { OTHER: { c: 'x*' }, SAME: { d: 'y*' } },
      { strict: { add: true } },
    )
    await si.ready()

    // A new pattern, although its canonical string is that of another.
    si.add({ a$b: 1, c: 'x*' }, around('NEW'))

    // The same pattern, although its canonical string is not.
    si.add({ d: 'y*', e: undefined }, around('OVER'))
    await si.ready()

    assert.equal(await who(si, { a$b: 1, c: 'xx' }), 'NEW(null)')
    assert.equal(await who(si, { c: 'xx' }), 'OTHER')
    assert.equal(await who(si, { d: 'yy' }), 'OVER(SAME)')
  })

  it('subscription-pattern-values', async () => {
    const si = make({ ANY: '' })
    const seen = []

    // A property that is not set is not part of the pattern.
    si.sub({ a: 1, b: null }, () => seen.push('first'))
    si.sub({ a: 1, b: undefined }, () => seen.push('second'))

    // A value that is not a string, a number or a boolean is refused,
    // with or without a subscription to the rest of the pattern.
    for (const pat of [
      { a: 1, b: { x: 1 } },
      { c: 1, b: ['x'] },
    ]) {
      assert.throws(() => si.sub(pat, () => seen.push('never')), TypeError)
    }

    await si.ready()
    seen.length = 0
    await si.post({ a: 1, b: { x: 1 } })
    assert.deepEqual(seen, ['first', 'second'])
  })
})
