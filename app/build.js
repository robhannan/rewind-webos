'use strict'
const fs = require('fs'),
  crypto = require('crypto'),
  { root, cache, read, save, download, settings, setup } = require('./core')
const { plan } = require('./memories')
const { artUrl } = require('./playd')
function sniff(buf) {
  if (
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8) === 'WEBP'
  )
    return '.webp'
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return '.jpg'
  if (buf.toString('hex', 0, 8) === '89504e470d0a1a0a') return '.png'
  return ''
}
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
    list = (opt.trakt ? read(root + '/history.json', []) : []).concat(
      opt.playd ? read(root + '/games.json', []) : []
    )
  if (!list.length) throw Error('Sync Trakt or Playd before building a deck')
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
      cache + '/' + key + '-' + kind + (size === 'full' ? '-full' : '')
    )
  }
  // Game art comes from the hosts Playd allows, as WebP, JPEG or PNG; the URL's hash
  // is in the name so a new pick in Playd is fetched again.
  async function art(v, kind) {
    const url = artUrl(v.art && v.art[kind])
    if (!/^g[0-9a-f]{12}$/.test(v.key) || !url) return ''
    const hash = crypto
      .createHash('sha1')
      .update(url)
      .digest('hex')
      .slice(0, 10)
    return fetch(url, cache + '/' + v.key + '-' + kind + '-' + hash, true)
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
        '-still'
    )
  }
  // Trakt art is WebP only; any (game art) also takes JPEG and PNG.
  async function fetch(url, stem, any) {
    const exts = any ? ['.webp', '.jpg', '.png'] : ['.webp']
    let file = exts.map((e) => stem + e).find((f) => fs.existsSync(f))
    if (!file) {
      try {
        await download(url, stem + '.part')
        const fd = fs.openSync(stem + '.part', 'r'),
          buf = Buffer.alloc(12)
        fs.readSync(fd, buf, 0, 12, 0)
        fs.closeSync(fd)
        const ext = sniff(buf)
        if (exts.indexOf(ext) < 0) throw Error('No artwork')
        file = stem + ext
        fs.renameSync(stem + '.part', file)
      } catch (e) {
        try {
          fs.unlinkSync(stem + '.part')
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
      if (v.key[0] === 'g') {
        if (card.type === 'single') {
          const bg = (await art(v, 'backdrop')) || (await art(v, 'poster'))
          if (bg) items.push({ bg, logo: await art(v, 'logo'), title: v.title })
        } else {
          const poster = await art(v, 'poster')
          if (poster) items.push({ poster, title: v.title })
        }
      } else if (card.type === 'single') {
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
build.sniff = sniff
if (require.main === module)
  build().catch((e) => {
    console.error(e.message)
    process.exitCode = 1
  })
