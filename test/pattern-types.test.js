/* Copyright (c) 2026 Richard Rodger and other contributors, MIT License */

'use strict'

const assert = require('node:assert/strict')
const { describe, it } = require('node:test')

const Seneca = require('..')

const make = (opts) => Seneca({ legacy: false, ...opts }).test().quiet()

const reply = (x) => (msg, reply) => reply({ x })

// The code of the error that a call throws, or null.
function code(fn) {
  try {
    fn()
    return null
  } catch (e) {
    return e.code || e.name
  }
}

// The values of a pattern keep their type: 1 and '1' are not the same.
describe('pattern-types', () => {
  it('actions', async () => {
    const si = make()
      .add({ a: 1 }, reply('number'))
      .add({ a: '1' }, reply('string'))
      .add({ a: true }, reply('boolean'))
      .add({ a: 'true' }, reply('word'))
    await si.ready()

    assert.deepEqual(await si.post({ a: 1 }), { x: 'number' })
    assert.deepEqual(await si.post({ a: '1' }), { x: 'string' })
    assert.deepEqual(await si.post({ a: true }), { x: 'boolean' })
    assert.deepEqual(await si.post({ a: 'true' }), { x: 'word' })

    // Jsonic gives the types.
    assert.deepEqual(await si.post('a:1'), { x: 'number' })
    assert.deepEqual(await si.post('a:"1"'), { x: 'string' })

    // Each has its own text, which Jsonic reads back.
    assert.deepEqual(
      [1, '1', true, 'true'].map((a) => si.find({ a }).pattern),
      ['a:1', 'a:"1"', 'a:true', 'a:"true"'],
    )
    assert.deepEqual(si.list('a:*'), [
      { a: 1 },
      { a: true },
      { a: '1' },
      { a: 'true' },
    ])
    assert.equal(si.has('a:2'), false)
  })

  it('error-text', async () => {
    // The text shows why the action for the number is not found.
    const si = make().add('a:1', reply(1))
    await si.ready()

    await assert.rejects(si.post({ a: '1' }), (e) => {
      assert.equal(e.code, 'act_not_found')
      assert.ok(e.message.includes('found for a:"1",'), e.message)
      return true
    })
    await assert.rejects(si.post({ a: 2 }), /found for a:2,/)
  })

  it('stats', async () => {
    const si = make().add('a:1', reply(1)).add('a:"1"', reply(2))
    await si.ready()

    await si.post({ a: 1 })
    await si.post({ a: '1' })
    await si.post({ a: '1' })

    const calls = async (pattern) =>
      (await si.post('sys:seneca,cmd:stats', { pattern })).calls

    assert.equal(await calls('a:1'), 1)
    assert.equal(await calls('a:"1"'), 2)
  })

  it('priors', async () => {
    const si = make()
      .add('a:1', reply('base'))
      .add('a:"1"', function (msg, reply) {
        reply({ prior: null != this.prior && !!this.private$ })
      })
    await si.ready()

    // The action for the number is not the prior of that for the string.
    assert.equal(si.find({ a: '1' }).priordef, undefined)
  })

  it('subscriptions-and-translations', async () => {
    const seen = []
    const si = make()
      .add('b:1', reply('number'))
      .add('b:"1"', reply('string'))
      .translate({ a: 1 }, { b: 1, a: null })
      .translate({ a: '1' }, { b: '1', a: null })
      .sub({ b: 1 }, () => seen.push('number'))
      .sub({ b: '1' }, () => seen.push('string'))
    await si.ready()

    assert.deepEqual(await si.post({ a: 1 }), { x: 'number' })
    assert.deepEqual(await si.post({ a: '1' }), { x: 'string' })
    assert.deepEqual(seen, ['number', 'string'])
  })

  it('refused-values', async () => {
    const si = make()
    await si.ready()
    const count = si.list().length

    for (const [n, text] of [
      [undefined, 'undefined'],
      [null, 'null'],
      [NaN, 'NaN'],
      [Infinity, 'Infinity'],
      [-Infinity, '-Infinity'],
    ]) {
      const pat = { role: 'r', a: 'x', n }

      for (const [method, call] of [
        ['add', () => si.add(pat, reply(1))],
        ['sub', () => si.sub(pat, () => {})],
        ['translate', () => si.translate(pat, 'b:1')],
        ['list', () => si.list(pat)],
      ]) {
        assert.throws(call, (e) => {
          assert.equal(e.code, 'pattern_value')
          assert.equal(e.seneca, true)
          assert.equal(e.details.key, 'n')
          assert.equal(e.details.value, text)
          assert.ok(
            e.message.includes(
              `seneca.${method}: the pattern property n has the value ${text}.`,
            ),
            e.message,
          )
          assert.ok(
            e.message.includes('The pattern is: role:r (other keys: a, n).'),
            e.message,
          )
          return true
        })
      }

      // A message may have such a value: it matches no pattern.
      assert.equal(code(() => si.find(pat)), null)
      assert.equal(si.has(pat), false)
    }

    assert.equal(si.list().length, count)

    // The error does not show the value of a secret-looking key, even of
    // one that is in the patterns of actions.
    si.add({ role: 'r', password: 'p0' }, reply(1))
    assert.throws(
      () => si.list({ role: 'r', password: 'hunter2', n: undefined }),
      (e) => {
        assert.ok(e.message.includes('role:r (other keys: n, password)'))
        assert.ok(!(e.message + JSON.stringify(e.details)).includes('hunter2'))
        return true
      },
    )

    // With a pattern string, the string and the object are one pattern.
    assert.equal(
      code(() => si.add('a:x', { n: undefined }, reply(1))),
      'pattern_value',
    )
  })

  it('prepare-without-tag', async () => {
    // The pattern of `prepare` has a tag only if the plugin has one.
    const seen = []
    const p0 = function () {
      this.prepare(async () => seen.push('ready'))
    }
    const si = make().use(p0).use({ name: 'p1', tag: 't1', define: p0 })
    await si.ready()

    assert.deepEqual(seen, ['ready', 'ready'])
    assert.ok(si.has('role:seneca,plugin:init,init:p0'))
    assert.ok(si.has('role:seneca,plugin:init,init:p1,tag:t1'))
  })
})
