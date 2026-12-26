'use strict'
function group(map, key, item) {
  if (key) (map[key] || (map[key] = [])).push(item)
}
function pad(n) {
  return ('0' + n).slice(-2)
}
const months =
  'January February March April May June July August September October November December'.split(
    ' '
  )
function day(s) {
  const d = new Date(s)
  return !s || isNaN(d.getTime()) || d.getFullYear() < 2012
    ? ''
    : d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
}
const words = ',,,three,four,five,six,seven,eight,nine,ten'.split(',')
function dateLabel(s) {
  return (
    Number(s.slice(8)) + ' ' + months[+s.slice(5, 7) - 1] + ' ' + s.slice(0, 4)
  )
}
function hours(m) {
  return m >= 90
    ? Math.round(m / 60) + ' hours'
    : m > 0
      ? m + (m === 1 ? ' minute' : ' minutes')
      : ''
}
function shuffle(list, random) {
  list = list.slice()
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const x = list[i]
    list[i] = list[j]
    list[j] = x
  }
  return list
}
function plan(rows, settings, now, random) {
  random = random || Math.random
  const today = day(now),
    counts = {},
    byYear = {},
    byMonth = {},
    byDay = {},
    decades = {},
    gameMonths = {},
    gameYears = {},
    people = new Map(),
    seasonal = [],
    duos = new Map()
  const films = rows.filter((v) => v.key[0] === 'm'),
    shows = rows.filter((v) => v.key[0] === 's'),
    // A game with no picture at all would only be dropped by the build.
    games = rows.filter(
      (v) => v.key[0] === 'g' && v.art && (v.art.backdrop || v.art.poster)
    ),
    // Strips and walls are posters; a game without one can only be a single.
    boxed = games.filter((v) => v.art && v.art.poster)
  films.forEach((v) =>
    v.dates.forEach((s) => {
      const d = day(s)
      if (d) counts[d] = (counts[d] || 0) + 1
    })
  )
  function credit(key, v, map) {
    if (!map.has(key)) map.set(key, new Set())
    map.get(key).add(v)
  }
  rows.forEach((v) => {
    v.days = v.dates
      .map(day)
      // Film imports land many on one day; games come from Playd day by day.
      .filter((d) => d && d <= today && !(v.key[0] !== 'g' && counts[d] > 6))
      .sort()
    v.last = v.days[v.days.length - 1] || ''
    if (v.key[0] === 'g' && v.art && v.art.poster) {
      new Set(v.days.map((d) => d.slice(0, 7))).forEach((m) =>
        group(gameMonths, m, v)
      )
      new Set(v.days.map((d) => d.slice(0, 4))).forEach((y) =>
        group(gameYears, y, v)
      )
    }
    if (v.key[0] !== 'm') return
    group(decades, Math.floor(v.year / 10) * 10, v)
    const seen = new Set(),
      years = new Set()
    v.days.forEach((d) => {
      group(byDay, d, v)
      if (!seen.has(d.slice(0, 7))) group(byMonth, d.slice(0, 7), v)
      if (!years.has(d.slice(0, 4))) group(byYear, d.slice(0, 4), v)
      seen.add(d.slice(0, 7))
      years.add(d.slice(0, 4))
    })
    if (
      Array.from(seen).filter((m) => m.slice(5) === today.slice(5, 7)).length >
      1
    )
      seasonal.push(v)
    const actors = v.actors || []
    actors.forEach((a, i) => {
      credit('Cast · ' + a, v, people)
      actors
        .slice(i + 1)
        .forEach((b) => credit([a, b].sort().join(' & '), v, duos))
    })
    ;(v.directors || []).forEach((d) => credit('Directed by ' + d, v, people))
  })
  const groups = []
  const collections = {}
  films.forEach((v) => {
    if (v.series) group(collections, v.series, v)
  })
  const collection = shuffle(
    Object.keys(collections).filter((k) => collections[k].length >= 3),
    random
  )[0]
  if (collection)
    strips(collections[collection], collection, 'From your collection')
  function strips(list, title, caption) {
    if (list.length >= 3)
      groups.push({
        type: 'strips',
        title,
        caption,
        items: shuffle(list, random).slice(0, 3),
      })
  }
  strips(
    films.filter((v) => v.favorite || v.rating === 10),
    'Your film favourites',
    'Three films you loved'
  )
  strips(
    shows.filter((v) => v.favorite || v.rating === 10),
    'Your TV favourites',
    'Three shows you loved'
  )
  strips(
    boxed.filter((v) => v.favorite || v.rating === 10),
    'Your gaming favourites',
    'Three games you loved'
  )
  strips(
    boxed
      .filter((v) => v.minutes > 0)
      .sort((a, b) => b.minutes - a.minutes)
      .slice(0, 6),
    'Most played',
    'The games you lost hours to'
  )
  strips(
    films.filter((v) => v.dates.length > 1),
    'On repeat',
    'Films you came back to'
  )
  strips(seasonal, months[now.getMonth()] + ' rewatches', 'Seasonal traditions')
  const decade = shuffle(
    Object.keys(decades).filter((k) => +k > 1900 && decades[k].length >= 3),
    random
  )[0]
  if (decade)
    strips(decades[decade], 'The ' + decade + 's', 'Through the decades')
  ;[people, duos].forEach((map, i) =>
    shuffle(
      Array.from(map.keys()).filter((k) => map.get(k).size >= 3),
      random
    )
      .slice(0, 2)
      .forEach((k) =>
        strips(
          Array.from(map.get(k)),
          k,
          i ? 'On screen together' : 'Three films in your collection'
        )
      )
  )
  const dates = Object.keys(byDay).sort(),
    runs = []
  dates.forEach((d, i) => {
    if (!i || Date.parse(d) - Date.parse(dates[i - 1]) !== 86400000)
      runs.push([])
    runs[runs.length - 1].push(d)
  })
  for (const run of shuffle(
    runs.filter((r) => r.length >= 3),
    random
  )) {
    const part = run.slice(0, 5)
    const shared = byDay[part[0]]
      .map((v) => v.series)
      .find((s) => s && part.every((d) => byDay[d].some((v) => v.series === s)))
    const items = part.map((d) =>
      shared ? byDay[d].find((v) => v.series === shared) : byDay[d][0]
    )
    if (new Set(items.map((v) => v.key)).size !== part.length) continue
    groups.push({
      type: 'strips',
      items,
      title: part.length + ' days of ' + (shared || 'film'),
      caption: dateLabel(part[0]) + ' – ' + dateLabel(part[part.length - 1]),
    })
    break
  }
  function wall(map, year, noun) {
    const keys = shuffle(
      Object.keys(map).filter(
        (k) =>
          map[k].length >= (year ? 14 : 6) && k < today.slice(0, year ? 4 : 7)
      ),
      random
    )
    const key =
      keys.find((k) => !year && k.slice(5) === today.slice(5, 7)) || keys[0]
    if (!key) return
    const items = map[key].sort((a, b) =>
      a.days
        .find((d) => d.indexOf(key) === 0)
        .localeCompare(b.days.find((d) => d.indexOf(key) === 0))
    )
    groups.push({
      type: 'wall',
      annual: year,
      cols: year ? Math.min(7, Math.floor(Math.sqrt(items.length * 1.6))) : 3,
      title: year ? key : months[+key.slice(5) - 1] + ' ' + key.slice(0, 4),
      caption: items.length + ' ' + (noun || 'films watched'),
      items,
      duration: year ? 25000 : 18000,
    })
  }
  wall(byMonth, false)
  wall(byYear, true)
  wall(gameMonths, false, 'games played')
  wall(gameYears, true, 'games played')
  const milestone = shuffle(
    shows.filter((v) => v.complete),
    random
  )[0]
  if (milestone)
    groups.push({
      type: 'single',
      title: milestone.title,
      caption: 'From pilot to finale',
      note: 'All ' + milestone.aired + ' episodes',
      items: [milestone],
    })
  const decks = [films, shows, games]
    .filter((l) => l.length)
    .map((list) => {
      const bag = shuffle(list, random),
        newest = bag
          .filter((v) => v.last)
          .sort((a, b) => b.last.localeCompare(a.last))
      const anniversary = bag.filter((v) =>
        v.days.some(
          (d) =>
            d.slice(5) === today.slice(5) && d.slice(0, 4) !== today.slice(0, 4)
        )
      )
      const choices = [
        anniversary,
        newest.slice(0, 4),
        bag.filter((v) => v.favorite || v.rating === 10),
        bag.filter(
          (v) => v.last && +v.last.slice(0, 4) < now.getFullYear() - 2
        ),
        bag,
      ]
      const unique = new Set()
      for (let j = 0; j < 5; j++)
        for (const c of choices) if (c.length) unique.add(c.shift())
      return Array.from(unique)
        .concat(bag)
        .filter((v, i, all) => all.indexOf(v) === i)
    })
  // Singles take turns between the sources' kinds: films, series and games.
  let extras = shuffle(groups, random),
    deck = [],
    side = Math.floor(random() * Math.max(1, decks.length))
  const used = new Set()
  while (deck.length < 48 && decks.some((d) => d.length)) {
    if ((deck.length + 1) % settings.every === 0 && extras.length) {
      deck.push(extras.shift())
      continue
    }
    while (!decks[side % decks.length].length) side++
    const v = decks[side++ % decks.length].shift()
    if (used.has(v.key)) continue
    used.add(v.key)
    const ann = v.days.find((d) => d.slice(5) === today.slice(5) && d < today)
    const game = v.key[0] === 'g'
    const caption = game
      ? (v.platforms || [])
          .slice(0, 3)
          .concat(hours(v.minutes) || [])
          .join('  ·  ')
      : v.ep
        ? 'Season ' + pad(v.ep.s) + '    /    Episode ' + pad(v.ep.n)
        : String(v.year || '')
    const note = ann
      ? 'On this day in ' + ann.slice(0, 4)
      : v.last
        ? (game ? 'Played ' : 'Watched ') + dateLabel(v.last)
        : v.favorite || v.rating === 10
          ? 'One of your favourites'
          : ''
    deck.push({
      type: 'single',
      title: v.title,
      subtitle: v.ep && v.ep.title,
      caption,
      note,
      items: [v],
    })
  }
  return {
    deck: deck.length ? deck : extras,
    stats: [
      [films, 'films'],
      [shows, 'series'],
      [games, 'games'],
    ]
      .filter((x) => x[0].length)
      .map((x) => x[0].length + ' ' + x[1] + ' in your history')
      .concat(
        shuffle(
          games.filter(
            (v) =>
              v.minutes >= 600 && v.days.length >= 3 && v.title.length <= 32
          ),
          random
        )
          .slice(0, 2)
          .map(
            (v) =>
              v.title +
              '\n' +
              hours(v.minutes) +
              ' across ' +
              v.days.length +
              ' days'
          )
      )
      .concat(
        // Night stamps: a specific rewatch reads as a memory; a bare count of them doesn't.
        shuffle(
          films.filter((v) => v.days.length >= 3 && v.title.length <= 32),
          random
        )
          .slice(0, 4)
          .map((v) => {
            const from = v.days[0].slice(0, 4),
              to = v.last.slice(0, 4)
            return (
              v.title +
              '\nwatched ' +
              (words[v.days.length] || v.days.length) +
              ' times ' +
              (from === to ? 'in ' + from : 'from ' + from + ' to ' + to)
            )
          })
      ),
  }
}
module.exports = { plan, day, dateLabel }
