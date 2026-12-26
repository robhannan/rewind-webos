'use strict'
const https = require('https')
const { root, sc, read, save } = require('./core')
const file = root + '/account.json'
function request(route, client, token, body) {
  const data = body ? JSON.stringify(body) : null
  const headers = {
    'User-Agent': 'Rewind-webOS/0.1',
    'trakt-api-version': '2',
    'trakt-api-key': client,
  }
  if (token) headers.Authorization = 'Bearer ' + token
  if (data) {
    headers['Content-Type'] = 'application/json'
    headers['Content-Length'] = Buffer.byteLength(data)
  }
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: 'api.trakt.tv',
        path: route,
        headers,
        method: data ? 'POST' : 'GET',
      },
      (r) => {
        let text = ''
        r.setEncoding('utf8')
        r.on('data', (s) => (text += s))
        r.on('error', reject)
        r.on('end', () => {
          if (r.statusCode !== 200)
            return reject(
              Object.assign(new Error('Trakt HTTP ' + r.statusCode), {
                status: r.statusCode,
              })
            )
          try {
            resolve({
              body: JSON.parse(text),
              pages: Number(r.headers['x-pagination-page-count'] || 1),
            })
          } catch (e) {
            reject(e)
          }
        })
      }
    )
    req.setTimeout(25000, () => req.destroy(new Error('Trakt timeout')))
    req.on('error', reject)
    req.end(data)
  })
}
async function login(client) {
  if (!/^[a-zA-Z0-9_-]{20,120}$/.test(client))
    throw Error('Enter your Trakt public client ID')
  const d = (
    await request('/oauth/device/code', client, null, { client_id: client })
  ).body
  save(root + '/pair.json', {
    code: d.user_code,
    until: Date.now() + d.expires_in * 1000,
  })
  let wait = d.interval || 5
  for (let t = 0; t < d.expires_in; t += wait) {
    await new Promise((r) => setTimeout(r, wait * 1000))
    try {
      const token = (
        await request('/oauth/device/token', client, null, {
          client_id: client,
          code: d.device_code,
        })
      ).body
      save(file, { client, token })
      save(root + '/pair.json', {})
      return
    } catch (e) {
      if (e.status === 429) wait += 5
      else if (e.status !== 400) throw e
    }
  }
  throw Error('Sign-in expired')
}
async function account() {
  let a = read(file, null)
  if (a) {
    if (
      (a.token.created_at + a.token.expires_in) * 1000 <
      Date.now() + 3600000
    ) {
      a.token = (
        await request('/oauth/token', a.client, null, {
          grant_type: 'refresh_token',
          client_id: a.client,
          refresh_token: a.token.refresh_token,
          redirect_uri: 'urn:ietf:wg:oauth:2.0:oob',
        })
      ).body
      save(file, a)
    }
    return a
  }
  // The scrobbler owns its refresh token. Never refresh a copied token.
  const config = read(sc + '/config.json', {}),
    token = read(sc + '/token.json', null)
  if (!config.clientId || !token) throw Error('Sign in to Trakt in Rewind')
  return { client: config.clientId, token }
}
async function sync() {
  const a = await account()
  async function get(route) {
    return request(route, a.client, a.token.access_token)
  }
  async function all(route, stop) {
    let items = []
    for (let page = 1; page <= 500; page++) {
      const r = await get(
        route + (route.indexOf('?') < 0 ? '?' : '&') + 'limit=250&page=' + page
      )
      if (!Array.isArray(r.body)) throw Error('Unexpected response')
      items = items.concat(r.body)
      if (page >= r.pages || (stop && stop(r.body))) return items
    }
    throw Error('History exceeds pagination limit')
  }
  const movies = await all('/sync/history/movies')
  const shows = await all('/sync/watched/shows?extended=full')
  const recent = await all('/sync/history/episodes?extended=images', () => true)
  const ratings = (await all('/sync/ratings/movies')).concat(
    await all('/sync/ratings/shows')
  )
  const favorites = new Set()
  for (const type of ['movies', 'shows']) {
    const fav = await all('/sync/favorites/' + type)
    fav.forEach((r) => {
      const v = r.movie || r.show
      if (v) favorites.add((r.movie ? 'm' : 's') + v.ids.trakt)
    })
  }
  const scores = {}
  ratings.forEach((r) => {
    const v = r.movie || r.show
    if (v) scores[(r.movie ? 'm' : 's') + v.ids.trakt] = r.rating
  })
  const titles = {}
  function add(v, type) {
    const key = type + v.ids.trakt
    return (
      titles[key] ||
      (titles[key] = {
        key,
        title: v.title,
        year: v.year,
        favorite: favorites.has(key),
        rating: scores[key] || 0,
        dates: [],
      })
    )
  }
  movies.forEach((m) => {
    if (m.movie && m.watched_at) add(m.movie, 'm').dates.push(m.watched_at)
  })
  shows.forEach((r) => {
    let v = add(r.show, 's')
    v.dates = [r.last_watched_at]
    v.aired = r.show.aired_episodes
    v.ended = r.show.status === 'ended'
  })
  recent.forEach((r) => {
    if (!r.show || !r.episode) return
    let v = add(r.show, 's')
    if (!v.ep) {
      v.ep = {
        s: r.episode.season,
        n: r.episode.number,
        title: r.episode.title,
        still: ((r.episode.images || {}).screenshot || [])[0] || '',
      }
      v.dates = [r.watched_at]
    }
  })
  const progress = read(root + '/progress.json', {})
  const ended = Object.keys(titles)
    .filter(
      (k) =>
        titles[k].ended &&
        (!progress[k] || progress[k].date !== titles[k].dates[0])
    )
    .sort((a, b) => titles[b].rating - titles[a].rating)
  for (const k of ended.slice(0, 6)) {
    try {
      const r = (
        await get(
          '/shows/' +
            k.slice(1) +
            '/progress/watched?hidden=false&specials=false'
        )
      ).body
      progress[k] = {
        date: titles[k].dates[0],
        complete:
          r.aired > 0 && r.aired === r.completed && r.aired === titles[k].aired,
      }
    } catch (e) {
      break
    }
  }
  save(root + '/progress.json', progress)
  const meta = read(root + '/credits.json', {})
  // Rotate credits requests across syncs instead of hammering the API on boot.
  const pool = Object.keys(titles)
    .filter((k) => k[0] === 'm' && !meta[k])
    .sort((x, y) => titles[y].rating - titles[x].rating)
  for (let k of pool.slice(0, 10)) {
    try {
      const r = (await get('/movies/' + k.slice(1) + '/people')).body
      meta[k] = {
        actors: r.cast.slice(0, 12).map((p) => p.person.name),
        directors: (r.crew.directing || [])
          .filter((p) => p.job === 'Director')
          .map((p) => p.person.name),
      }
    } catch (e) {
      break
    }
  }
  save(root + '/credits.json', meta)
  const result = Object.keys(titles).map((k) => {
    const v = Object.assign(titles[k], meta[k])
    if (v.ended && progress[k] && progress[k].date === v.dates[0])
      v.complete = progress[k].complete
    if (k[0] === 'm' && v.title) {
      const prefix = v.title
        .split(':')[0]
        .replace(/\s+(?:[0-9]+|II|III|IV|V|VI)$/, '')
        .replace(/^The Amazing /, '')
      if (prefix.length >= 4) v.series = prefix
    }
    return v
  })
  if (!result.length) throw Error('Empty history')
  save(root + '/history.json', result)
  return result
}
module.exports = { sync, login, account, request }
