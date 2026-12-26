'use strict'
// Syncs each source that is on. One failing keeps the others and its own last copy.
const { setup, root, save, read, settings } = require('./core')
setup()
const opt = settings(),
  sources = [
    ['trakt', () => require('./trakt').sync()],
    ['playd', () => require('./playd').sync()],
  ].filter((s) => opt[s[0]])
async function main() {
  const state = read(root + '/sources.json', {})
  let ok = 0
  for (const [name, sync] of sources) {
    try {
      const rows = await sync()
      console.log(name + ':', rows.length, 'titles')
      state[name] = { time: Date.now(), count: rows.length, error: '' }
      ok++
    } catch (e) {
      console.error(name + ': ' + e.message)
      state[name] = Object.assign({}, state[name], {
        error: String(e.message).slice(0, 160),
      })
    }
  }
  save(root + '/sources.json', state)
  if (!sources.length) throw Error('Turn on Trakt or Playd')
  if (!ok) throw Error('Every source failed')
  save(root + '/sync.json', { time: Date.now() })
}
main().catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})
