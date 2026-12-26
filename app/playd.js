'use strict'
// Games from Playd (play-tracker): the receiver's GET /v1/plays, a year at a time.
// The receiver's address and token come from Rewind's own playd.json, else from
// CleanYourTV's Playd card, which keeps the same receiver token on the TV.
const http = require('http'),
  https = require('https'),
  crypto = require('crypto'),
  { URL } = require('url')
const { root, read, save } = require('./core')
const own = root + '/playd.json',
  card = '/media/developer/cleanyourtv/addon-data/playd/config.json'
// Playd's own artwork allowlist (playd-core art/urls.rs IMG_HOSTS and IMG_SUFFIXES).
const hosts = [
  'cdn2.steamgriddb.com',
  'images.igdb.com',
  'cdn.cloudflare.steamstatic.com',
  'cdn.akamai.steamstatic.com',
  'image.api.playstation.com',
  'store-images.s-microsoft.com',
  'images-eds.xboxlive.com',
  'images-eds-ssl.xboxlive.com',
  'lh3.googleusercontent.com',
]
function artUrl(url) {
  if (typeof url !== 'string' || url.length > 512) return ''
  const m = /^https:\/\/([a-z0-9.-]+)\/[^\s"'\\]*$/.exec(url)
  if (!m || url.indexOf('..') >= 0) return ''
  const host = m[1]
  return hosts.indexOf(host) >= 0 || /(^|\.)nintendo\.(net|com)$/.test(host)
    ? url
    : ''
}
function config() {
  for (const [file, from] of [
    [own, 'Playd'],
    [card, 'Playd via CleanYourTV'],
  ]) {
    const c = read(file, null)
    if (
      c &&
      typeof c.url === 'string' &&
      /^https?:\/\/[A-Za-z0-9.-]+(:\d{1,5})?\/?$/.test(c.url) &&
      typeof c.token === 'string' &&
      /^[A-Za-z0-9_-]{16,256}$/.test(c.token)
    )
      return Object.assign({}, c, { from })
  }
  return null
}
function request(c, route) {
  const u = new URL(c.url.replace(/\/$/, '') + route)
  return new Promise((resolve, reject) => {
    const req = (u.protocol === 'https:' ? https : http).request(
      {
        hostname: u.hostname,
        port: u.port || undefined,
        path: u.pathname + u.search,
        headers: {
          Authorization: 'Bearer ' + c.token,
          Accept: 'application/json',
          'User-Agent': 'Rewind-webOS/0.1',
        },
      },
      (r) => {
        let text = ''
        r.setEncoding('utf8')
        r.on('data', (s) => {
          text += s
          if (text.length > 16 * 1024 * 1024)
            req.destroy(Error('Playd answer too large'))
        })
        r.on('error', reject)
        r.on('end', () => {
          if (r.statusCode === 401)
            return reject(Error('Playd refused the token'))
          if (r.statusCode !== 200)
            return reject(Error('Playd HTTP ' + r.statusCode))
          try {
            resolve(JSON.parse(text))
          } catch (e) {
            reject(Error('Playd sent no JSON'))
          }
        })
      }
    )
    req.setTimeout(25000, () => req.destroy(Error('Playd timeout')))
    req.on('error', (e) =>
      reject(
        e && e.code === 'ECONNREFUSED' ? Error('Playd is not reachable') : e
      )
    )
    req.end()
  })
}
function shift(date, days) {
  const d = new Date(Date.parse(date + 'T00:00:00Z') + days * 86400000)
  return d.toISOString().slice(0, 10)
}
function localDay(t) {
  const d = new Date(t),
    p = (n) => ('0' + n).slice(-2)
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
}
// Rows in the shape memories.plan reads, from one or more /v1/plays answers.
// "only" and "exclude" (Playd platform ids) limit the platforms that count, as on the card.
function merge(answers, c) {
  const list = (x) => (Array.isArray(x) ? x.map(String) : [])
  const only = list(c && c.only),
    exclude = list(c && c.exclude)
  const keep = (id) =>
    (!only.length || only.indexOf(id) >= 0) && exclude.indexOf(id) < 0
  const games = {}
  answers.forEach((r) => {
    const byKey = {}
    ;(r.games || []).forEach((g) => {
      if (g && typeof g.key === 'string' && g.key) byKey[g.key] = g
    })
    ;(r.days || []).forEach((d) => {
      const g = byKey[d.key]
      if (!g || !keep(String(d.platform)) || !/^\d{4}-\d\d-\d\d$/.test(d.date))
        return
      const key =
        'g' + crypto.createHash('sha1').update(g.key).digest('hex').slice(0, 12)
      let v = games[key]
      if (!v) {
        // Answers are read newest first, so name, art and prefs are the latest.
        const art = g.art || {}
        v = games[key] = {
          key,
          title: String(g.name || ''),
          favorite: !!g.favourite,
          rating: g.rating > 0 ? Math.min(5, g.rating) * 2 : 0,
          minutes: 0,
          art: {
            poster: artUrl(art.poster),
            backdrop: artUrl(art.backdrop) || artUrl(art.landscape),
            logo: artUrl(art.logo),
          },
          labels: {},
          platforms: {},
          dates: [],
        }
        ;(g.platforms || []).forEach((p) => (v.labels[p.id] = p.label))
      }
      v.minutes += d.minutes > 0 ? d.minutes : 0
      v.platforms[d.platform] =
        (v.platforms[d.platform] || 0) + (d.minutes > 0 ? d.minutes : 0)
      // Import days (approx: the 3DS and PSN histories) are close enough to date.
      const at = d.date + 'T12:00:00'
      if (v.dates.indexOf(at) < 0) v.dates.push(at)
    })
  })
  return Object.keys(games)
    .map((k) => {
      const v = games[k]
      v.platforms = Object.keys(v.platforms)
        .sort((a, b) => v.platforms[b] - v.platforms[a])
        .map((id) => String(v.labels[id] || id))
      delete v.labels
      return v
    })
    .filter((v) => v.title)
}
async function sync(now) {
  const c = config()
  if (!c)
    throw Error(
      'Connect Playd with scripts/connect-playd.sh or the CleanYourTV Playd card'
    )
  const answers = []
  // First window ends on the receiver's today; a day of slack for a clock or zone gap.
  let from = shift(localDay(now || Date.now()), -364),
    to = '',
    empty = 0
  while (from >= '2012-01-01' && empty < 3) {
    const r = await request(
      c,
      '/v1/plays?from=' + from + (to ? '&to=' + to : '')
    )
    if (!r || !Array.isArray(r.games) || !Array.isArray(r.days))
      throw Error('Unexpected Playd answer')
    answers.push(r)
    empty = r.games.length ? 0 : empty + 1
    to = shift(r.from || from, -1)
    from = shift(to, -365)
  }
  const rows = merge(answers, c)
  save(root + '/games.json', rows)
  if (!rows.length) throw Error('No games in Playd yet')
  return rows
}
module.exports = { sync, merge, config, artUrl }
