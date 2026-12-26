'use strict'
const fs = require('fs'),
  { root, cache, read, save, download, settings, setup } = require('./core')
const { plan } = require('./memories')
const limit = 150 * 1024 * 1024
function trim(keep) {
  const files = fs.readdirSync(cache).map((n) => {
    const file = cache + '/' + n,
      s = fs.statSync(file)
    return { file, size: s.size, time: s.mtimeMs }
  })
  let total = files.reduce((s, f) => s + f.size, 0)
  files
    .sort((a, b) => a.time - b.time)
    .forEach((f) => {
      if (total > limit && !keep.has(f.file)) {
        fs.unlinkSync(f.file)
        total -= f.size
      }
    })
  return total
}
async function build() {
  setup()
  const opt = settings(),
    list = read(root + '/history.json', [])
  if (!list.length) throw Error('Sync Trakt before building a deck')
  const p = plan(list, opt, new Date()),
    keep = new Set()
  async function asset(key, kind, size) {
    if (!/^[sm]\d+$/.test(key)) throw Error('Bad media id')
    size = size || (kind === 'poster' ? 'thumb' : 'medium')
    return fetch(
      'https://media.trakt.tv/' +
        (key[0] === 's' ? 'shows' : 'movies') +
        '/' +
        key.slice(1) +
        '/' +
        size +
        '/' +
        kind +
        '.webp',
      cache +
        '/' +
        key +
        '-' +
        kind +
        (size === 'full' ? '-full' : '') +
        '.webp'
    )
  }
  // Episode stills come from Trakt as scheme-less image URLs; only accept Trakt hosts.
  async function still(v) {
    const url = v.ep && v.ep.still
    if (
      !/^[sm]\d+$/.test(v.key) ||
      typeof url !== 'string' ||
      !/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.trakt\.tv\/[\w./-]+\.webp$/.test(url) ||
      url.indexOf('..') >= 0
    )
      return ''
    return fetch(
      'https://' + url,
      cache +
        '/' +
        v.key +
        '-s' +
        (+v.ep.s || 0) +
        'e' +
        (+v.ep.n || 0) +
        '-still.webp'
    )
  }
  async function fetch(url, file) {
    if (!fs.existsSync(file)) {
      try {
        await download(url, file + '.part')
        const fd = fs.openSync(file + '.part', 'r'),
          buf = Buffer.alloc(12)
        fs.readSync(fd, buf, 0, 12, 0)
        fs.closeSync(fd)
        if (buf.toString('ascii', 8) !== 'WEBP') throw Error('No artwork')
        fs.renameSync(file + '.part', file)
      } catch (e) {
        try {
          fs.unlinkSync(file + '.part')
        } catch (_) {}
        return ''
      }
    }
    keep.add(file)
    return 'file://' + file
  }
  const deck = []
  for (const card of p.deck) {
    const items = []
    for (const v of card.items) {
      if (card.type === 'single') {
        // A card about a specific episode shows that episode, not the whole series.
        const bg = (await still(v)) || (await asset(v.key, 'fanart'))
        if (bg)
          items.push({ bg, logo: await asset(v.key, 'logo'), title: v.title })
      } else {
        // Strip panels are drawn ~860 x 1290 px, so they need full-size posters.
        const poster = await asset(
          v.key,
          'poster',
          card.type === 'strips' ? 'full' : 'thumb'
        )
        if (poster) items.push({ poster, title: v.title })
      }
    }
    if (items.length !== card.items.length) continue
    card.items = items
    deck.push(card)
    if (deck.length === 3 && !fs.existsSync(root + '/deck.json')) publish()
    if (deck.length % 5 === 0) trim(keep)
  }
  function publish() {
    if (!deck.length) throw Error('No usable artwork')
    save(root + '/deck.json', {
      cards: deck,
      stats: p.stats,
      midnight: opt.midnight,
      generated: Date.now(),
    })
    fs.chmodSync(root + '/deck.json', 0o644)
  }
  publish()
  console.log(
    deck.length + ' cards, ' + Math.round(trim(keep) / 1048576) + ' MB'
  )
}
module.exports = build
if (require.main === module)
  build().catch((e) => {
    console.error(e.message)
    process.exitCode = 1
  })
