/* Copyright © 2026 Richard Rodger and other contributors, MIT License. */
'use strict'

// Option pattern.order: the property names that decide first between
// patterns that match a message with as many properties.

const assert = require('node:assert/strict')
const { describe, it } = require('node:test')

const Patrun = require('patrun')

const Seneca = require('..')

// An instance whose actions each reply with their own name.
function make(opts, actions) {
  const si = Seneca({ legacy: false, ...opts }).test()

  Object.keys(actions || {}).forEach((name) => {
    si.message(actions[name], async function () {
      return { who: name }
    })
  })

  return si
}

describe('pattern-order', function () {
  it('default-is-alphabetical', async () => {
    const si = make({}, { CMD: 'cmd:list', SRV: 'srv:user' })

    // Both patterns match with one property each: cmd comes before srv.
    assert.equal((await si.post('cmd:list,srv:user')).who, 'CMD')
    assert.equal((await si.post('cmd:list')).who, 'CMD')
    assert.equal((await si.post('srv:user')).who, 'SRV')

    assert.deepEqual(si.options().pattern, { order: [] })

    // An order that names nothing is the same.
    const none = make(
      { pattern: { order: [] } },
      { CMD: 'cmd:list', SRV: 'srv:user' },
    )
    assert.equal((await none.post('cmd:list,srv:user')).who, 'CMD')
  })

  it('named-property-decides-first', async () => {
    const si = make(
      { pattern: { order: ['srv'] } },
      { CMD: 'cmd:list', SRV: 'srv:user' },
    )

    assert.equal((await si.post('cmd:list,srv:user')).who, 'SRV')
    assert.equal((await si.post('cmd:list')).who, 'CMD')
    assert.equal((await si.post('srv:user')).who, 'SRV')
    assert.equal((await si.post('cmd:list,srv:other')).who, 'CMD')

    assert.deepEqual(si.options().pattern, { order: ['srv'] })

    // The order in which the actions are added makes no difference.
    const other = make(
      { pattern: { order: ['srv'] } },
      { SRV: 'srv:user', CMD: 'cmd:list' },
    )
    assert.equal((await other.post('cmd:list,srv:user')).who, 'SRV')
  })

  it('several-names', async () => {
    const actions = {
      A: 'a:1',
      CMD: 'cmd:list',
      ROLE: 'role:math',
      SRV: 'srv:user',
    }
    const msg = 'a:1,cmd:list,role:math,srv:user'

    assert.equal((await make({}, actions).post(msg)).who, 'A')

    // The names in the order given, and then the rest alphabetically.
    const si = make({ pattern: { order: ['srv', 'role'] } }, actions)
    assert.equal((await si.post(msg)).who, 'SRV')
    assert.equal((await si.post('a:1,cmd:list,role:math')).who, 'ROLE')
    assert.equal((await si.post('a:1,cmd:list')).who, 'A')

    const swapped = make({ pattern: { order: ['role', 'srv'] } }, actions)
    assert.equal((await swapped.post(msg)).who, 'ROLE')

    // A name that no pattern has changes nothing.
    const unused = make({ pattern: { order: ['zone', 'srv'] } }, actions)
    assert.equal((await unused.post(msg)).who, 'SRV')
  })

  it('more-properties-still-win', async () => {
    const si = make(
      { pattern: { order: ['srv'] } },
      {
        SRV: 'srv:user',
        CMD_ROLE: 'cmd:list,role:admin',
        SRV_Z: 'srv:user,z:1',
        A_B: 'a:1,b:1',
      },
    )

    // Two properties beat one, whatever their names.
    assert.equal(
      (await si.post('cmd:list,role:admin,srv:user')).who,
      'CMD_ROLE',
    )

    // With as many, the pattern that has srv comes first.
    assert.equal((await si.post('a:1,b:1,srv:user,z:1')).who, 'SRV_Z')
    assert.equal((await si.post('a:1,b:1,z:1')).who, 'A_B')
  })

  it('wildcards', async () => {
    const actions = { ANY_CMD: 'cmd:*,srv:user', ANY_SRV: 'cmd:list,srv:*' }

    // With the same properties, the pattern with a plain value at the
    // first property comes before the one with a * there.
    assert.equal(
      (await make({}, actions).post('cmd:list,srv:user')).who,
      'ANY_SRV',
    )

    const si = make({ pattern: { order: ['srv'] } }, actions)
    assert.equal((await si.post('cmd:list,srv:user')).who, 'ANY_CMD')
    assert.equal((await si.post('cmd:list,srv:other')).who, 'ANY_SRV')
  })

  it('priors', async () => {
    // A new action takes as its prior the most specific action that its
    // pattern matches, which is found in the same order.
    function make_prior(opts) {
      const si = make(opts, { CMD: 'cmd:list', SRV: 'srv:user' })
      si.add('cmd:list,srv:user', function (msg, reply) {
        this.prior(msg, function (err, out) {
          reply(err, { who: 'BOTH', prior: out && out.who })
        })
      })
      return si
    }

    assert.deepEqual(await make_prior({}).post('cmd:list,srv:user'), {
      who: 'BOTH',
      prior: 'CMD',
    })

    assert.deepEqual(
      await make_prior({ pattern: { order: ['srv'] } }).post(
        'cmd:list,srv:user',
      ),
      { who: 'BOTH', prior: 'SRV' },
    )
  })

  it('find-has-list', async () => {
    const si = make(
      { pattern: { order: ['srv'] } },
      { CMD: 'cmd:list', SRV: 'srv:user', BOTH: 'cmd:x,srv:user' },
    )
    await si.ready()

    assert.equal(si.find('cmd:list,srv:user').pattern, 'srv:user')
    assert.equal(si.find('cmd:list').pattern, 'cmd:list')
    assert.ok(si.has('srv:user'))

    // Patterns are listed in the order of matching.
    const listed = si.list('srv:user').map((pat) => Object.keys(pat).join(','))
    assert.deepEqual(listed, ['srv', 'srv,cmd'])

    const plain = make(
      {},
      { CMD: 'cmd:list', SRV: 'srv:user', BOTH: 'cmd:x,srv:user' },
    )
    await plain.ready()
    assert.equal(plain.find('cmd:list,srv:user').pattern, 'cmd:list')
  })

  it('delegates', async () => {
    // A delegate uses the routers of its root, and so the same order.
    const si = make(
      { pattern: { order: ['srv'] } },
      { CMD: 'cmd:list', SRV: 'srv:user' },
    )
    const delegate = si.delegate({ srv: 'user' })

    assert.equal((await delegate.post('cmd:list')).who, 'SRV')
    assert.equal((await si.post('cmd:list')).who, 'CMD')
  })

  it('read-once', async () => {
    // The order is that of the options the instance was made with.
    const order = ['srv']
    const si = make(
      { pattern: { order } },
      { CMD: 'cmd:list', SRV: 'srv:user' },
    )

    order[0] = 'cmd'
    si.options({ pattern: { order: ['cmd'] } })

    assert.equal((await si.post('cmd:list,srv:user')).who, 'SRV')
  })

  it('invalid', async () => {
    // Not a list of names.
    assert.throws(() => Seneca({ pattern: { order: 'srv' } }), {
      message: /pattern\.order.*not of type array/,
    })
    assert.throws(() => Seneca({ pattern: { order: [1] } }), {
      message: /pattern\.order\.0.*not of type string/,
    })
    assert.throws(() => Seneca({ pattern: { order: [''] } }), {
      message: /pattern\.order\.0.*empty string/,
    })
    assert.throws(() => Seneca({ pattern: { nosuch: true } }), {
      message: /nosuch.*not allowed/,
    })

    // A name given twice.
    assert.throws(() => Seneca({ pattern: { order: ['srv', 'cmd', 'srv'] } }), {
      code: 'invalid_options',
      message: /pattern\.order names the property "srv" twice/,
    })

    // The empty string is no name, whether or not options are validated.
    assert.throws(
      () => Seneca({ valid: { option: false }, pattern: { order: [''] } }),
      {
        code: 'invalid_options',
        message: /pattern\.order must not name the empty string/,
      },
    )
  })

  it('internal-actrouter', async () => {
    // A router that is supplied has its own order, and pattern.order is
    // not applied to it.
    const supplied = make(
      {
        pattern: { order: ['srv'] },
        internal: { actrouter: new Patrun({ gex: true }) },
      },
      { CMD: 'cmd:list', SRV: 'srv:user' },
    )
    assert.equal((await supplied.post('cmd:list,srv:user')).who, 'CMD')

    const own = make(
      { internal: { actrouter: new Patrun({ gex: true, order: ['srv'] }) } },
      { CMD: 'cmd:list', SRV: 'srv:user' },
    )
    assert.equal((await own.post('cmd:list,srv:user')).who, 'SRV')
  })
})
