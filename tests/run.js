'use strict'
const assert = require('assert'),
  crypto = require('crypto')
const { day, plan } = require('../app/memories')
const { newer, verify } = require('../app/update')
const { app } = require('../app/core')
assert.strictEqual(day('1993-01-01'), '')
assert.strictEqual(day('2011-10-01'), '')
assert.strictEqual(day('2012-01-02T13:00Z'), '2012-01-02')
const rows = []
for (let i = 0; i < 48; i++) {
  const date = new Date(Date.UTC(2023, 0, i + 1, 15)).toISOString()
  for (const kind of ['m', 's'])
    rows.push({
      key: kind + i,
      title: 'Title ' + i,
      dates: [date],
      rating: i % 2 ? 10 : 0,
    })
}
const p = plan(rows, { every: 5 }, new Date('2026-01-01T12:00Z'), () => 0.3)
assert.strictEqual(p.deck.length, 48)
const singles = p.deck.filter((c) => c.type === 'single')
assert(
  Math.abs(
    singles.filter((c) => c.items[0].key[0] === 's').length - singles.length / 2
  ) <= 0.5
)
assert.strictEqual(
  new Set(singles.map((c) => c.items[0].key)).size,
  singles.length
)
assert(p.deck.some((c) => c.type === 'wall' && c.items.length === 48))
assert(p.deck.some((c) => c.type === 'strips' && c.items.length === 5))
const bulk = rows
  .slice(0, 30)
  .map((r) => Object.assign({}, r, { dates: ['2020-12-25T15:00Z'] }))
assert(
  !plan(bulk, { every: 3 }, new Date(), () => 0.4).deck.some(
    (c) => c.type === 'wall' || (c.note && /2020/.test(c.note))
  )
)
assert(newer('1.12.3', '1.2.4'))
assert(!newer('1.2.3', '1.2.3'))
assert(!newer('1.2.3-bad', '1.0.0'))
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
})
const m = {
  id: app,
  version: '1.2.3',
  ipkUrl:
    'https://github.com/robhannan/rewind-webos/releases/download/v1.2.3/rewind.ipk',
  ipkHash: { sha256: 'a'.repeat(64) },
}
m.signature = crypto
  .sign(
    'sha256',
    Buffer.from([app, m.version, m.ipkUrl, m.ipkHash.sha256].join('\n')),
    privateKey
  )
  .toString('base64')
assert(verify(m, publicKey))
m.ipkHash.sha256 = 'b'.repeat(64)
assert(!verify(m, publicKey))
console.log('Memory and release checks passed')
