'use strict'
const assert = require('assert'),
  crypto = require('crypto'),
  fs = require('fs'),
  os = require('os'),
  http = require('http')
process.env.REWIND_DATA = fs.mkdtempSync(os.tmpdir() + '/rewind-test-')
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

// Playd: /v1/plays answers become game rows.
const playd = require('../app/playd')
const { sniff } = require('../app/build')
const answer = {
  from: '2026-01-01',
  to: '2026-12-26',
  today: '2026-12-26',
  games: [
    {
      key: 'steam|1145360',
      name: 'Hades',
      rating: 5,
      favourite: false,
      platforms: [
        { id: 'deck', label: 'Steam Deck' },
        { id: 'mac', label: 'Mac' },
      ],
      art: {
        poster: 'https://cdn2.steamgriddb.com/grid/abc.png',
        backdrop: 'https://evil.example/hero.jpg',
        landscape: 'https://cdn2.steamgriddb.com/grid/wide.png',
        logo: 'https://cdn2.steamgriddb.com/logo/l.png',
      },
    },
    { key: 'psn|CUSA1', name: 'Phone only', platforms: [], art: {} },
    { key: 'import:3ds|1', name: 'Pokémon', platforms: [], art: {} },
  ],
  days: [
    { date: '2026-12-20', key: 'steam|1145360', platform: 'deck', minutes: 90 },
    { date: '2026-12-20', key: 'steam|1145360', platform: 'mac', minutes: 30 },
    {
      date: '2025-12-26',
      key: 'steam|1145360',
      platform: 'deck',
      minutes: null,
    },
    { date: '2026-12-01', key: 'psn|CUSA1', platform: 'android', minutes: 10 },
    {
      date: '2015-03-01',
      key: 'import:3ds|1',
      platform: 'nintendo3ds',
      minutes: 60,
      approx: true,
    },
  ],
}
const games = playd.merge([answer], { exclude: ['android'] })
games[1].art.poster = 'https://cdn2.steamgriddb.com/grid/p.png'
assert.deepStrictEqual(
  games.map((g) => g.title),
  ['Hades', 'Pokémon']
)
const hades = games[0]
assert(/^g[0-9a-f]{12}$/.test(hades.key))
assert.strictEqual(hades.rating, 10)
assert.strictEqual(hades.minutes, 120)
assert.deepStrictEqual(hades.platforms, ['Steam Deck', 'Mac'])
assert.deepStrictEqual(hades.dates, [
  '2026-12-20T12:00:00',
  '2025-12-26T12:00:00',
])
// Art off Playd's host list is dropped; the backdrop falls back to the landscape art.
assert.strictEqual(
  hades.art.backdrop,
  'https://cdn2.steamgriddb.com/grid/wide.png'
)
assert.deepStrictEqual(games[1].dates, ['2015-03-01T12:00:00'])
assert.strictEqual(
  plan(
    [Object.assign({}, games[1], { art: {} })],
    { every: 5 },
    new Date('2026-06-01T12:00Z'),
    () => 0.3
  ).deck.length,
  0
)
assert.strictEqual(games[1].minutes, 60)
assert.strictEqual(playd.merge([answer], { only: ['mac'] })[0].minutes, 30)
assert.strictEqual(playd.artUrl('http://cdn2.steamgriddb.com/a.png'), '')
assert.strictEqual(
  playd.artUrl('https://img-eshop.cdn.nintendo.net/a.jpg'),
  'https://img-eshop.cdn.nintendo.net/a.jpg'
)
assert.strictEqual(sniff(Buffer.from('ffd8ffe000104a464946', 'hex')), '.jpg')
assert.strictEqual(
  sniff(Buffer.from('89504e470d0a1a0a00000000', 'hex')),
  '.png'
)
assert.strictEqual(sniff(Buffer.from('RIFF\0\0\0\0WEBP')), '.webp')
assert.strictEqual(sniff(Buffer.from('<html>hello!')), '')

// Games only: every single is a game, worded as play.
const played = []
for (let i = 0; i < 30; i++)
  played.push({
    key: 'g' + ('00000000000' + i).slice(-12),
    title: 'Game ' + i,
    rating: i % 3 ? 0 : 10,
    minutes: 700 + i,
    platforms: ['PS5'],
    art: { poster: 'https://cdn2.steamgriddb.com/grid/' + i + '.png' },
    dates: [0, 1, 2].map((n) =>
      new Date(Date.UTC(2025, n * 3, (i % 28) + 1, 12)).toISOString()
    ),
  })
const gp = plan(played, { every: 5 }, new Date('2026-06-01T12:00Z'), () => 0.3)
const gs = gp.deck.filter((c) => c.type === 'single')
assert(gs.length > 20 && gs.every((c) => c.items[0].key[0] === 'g'))
assert(gs.every((c) => /^PS5  ·  1\d hours$/.test(c.caption)))
assert(gs.some((c) => /^Played /.test(c.note)))
assert(gp.deck.some((c) => c.title === 'Your gaming favourites'))
assert(
  gp.deck.some((c) => c.type === 'wall' && /games played$/.test(c.caption))
)
assert.strictEqual(gp.stats[0], '30 games in your history')
assert(!gp.stats.some((t) => /films|series/.test(t)))

// All three: singles take turns between films, series and games.
const mixed = plan(
  rows.concat(played),
  { every: 50 },
  new Date('2026-01-01T12:00Z'),
  () => 0.3
)
const kinds = mixed.deck
  .slice(0, 9)
  .map((c) => c.items[0].key[0])
  .join('')
assert(/^(msg|sgm|gms)+$/.test(kinds), kinds)

// sync walks back a year at a time until three empty years, with the token as a bearer.
const seen = []
const server = http.createServer((req, res) => {
  seen.push(req.url)
  if (req.headers.authorization !== 'Bearer ' + 'a'.repeat(64)) {
    res.writeHead(401)
    return res.end()
  }
  const from = /from=([\d-]+)/.exec(req.url)[1]
  const to = (/to=([\d-]+)/.exec(req.url) || [])[1] || '2026-12-26'
  const body = to >= '2026-12-20' ? answer : { from, to, games: [], days: [] }
  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(Object.assign({}, body, { from, to })))
})
server.listen(0, '127.0.0.1', async () => {
  try {
    fs.writeFileSync(
      process.env.REWIND_DATA + '/playd.json',
      JSON.stringify({
        url: 'http://127.0.0.1:' + server.address().port,
        token: 'a'.repeat(64),
      })
    )
    assert.strictEqual(playd.config().from, 'Playd')
    const synced = await playd.sync(new Date('2026-12-26T12:00:00'))
    assert.strictEqual(synced.length, 3)
    assert.deepStrictEqual(seen, [
      '/v1/plays?from=2025-12-27',
      '/v1/plays?from=2024-12-26&to=2025-12-26',
      '/v1/plays?from=2023-12-26&to=2024-12-25',
      '/v1/plays?from=2022-12-25&to=2023-12-25',
    ])
    console.log('Memory, Playd and release checks passed')
  } catch (e) {
    console.error(e)
    process.exitCode = 1
  } finally {
    server.close()
    fs.rmSync(process.env.REWIND_DATA, { recursive: true, force: true })
  }
})
