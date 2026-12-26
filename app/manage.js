'use strict'
const fs = require('fs'),
  cp = require('child_process')
const {
  root,
  read,
  save,
  settings,
  setup,
  run,
  cache,
  sc,
  saver,
} = require('./core')
const luna = require('./luna')
const hook = '/var/lib/webosbrew/init.d/84-rewind'
const pid = root + '/worker.pid'
const target = '/usr/palm/applications/' + saver + '/qml/main.qml'
const mount = (mode) => run('sh', [__dirname + '/mount.sh', mode])
const cfg = root + '/settings.json'
const day = 86400000
function link(dest, src) {
  const temp = dest + '.next'
  if (fs.existsSync(temp)) fs.unlinkSync(temp)
  fs.symlinkSync(src, temp)
  fs.renameSync(temp, dest)
}
function workerRunning() {
  const id = read(pid, 0)
  if (!Number.isInteger(id) || id < 2) return false
  try {
    return (
      fs
        .readFileSync('/proc/' + id + '/cmdline', 'utf8')
        .split('\0')
        .slice(1, 3)
        .join(' ') === 'manage.js worker'
    )
  } catch (e) {
    return false
  }
}
function boot() {
  if (!workerRunning()) cp.execFileSync('sh', [__dirname + '/start.sh'])
}
function spawn(action, arg) {
  const child = cp.spawn(process.execPath, ['manage.js', action, arg || ''], {
    detached: true,
    stdio: 'ignore',
    cwd: __dirname,
  })
  child.unref()
}
function activate() {
  fs.chmodSync(__dirname, 0o755)
  const version = require('./appinfo.json').version
  const dir = root + '/v' + version
  if (!fs.existsSync(dir)) fs.mkdirSync(dir)
  for (const name of ['main.qml', 'Cinzel.ttf', 'Serif.ttf', 'Italic.ttf'])
    fs.copyFileSync(__dirname + '/' + name, dir + '/' + name)
  let last
  try {
    last = fs.readlinkSync(root + '/current')
  } catch (e) {}
  if (last && last !== dir) link(root + '/previous', last)
  link(root + '/current', dir)
}
// A package update replaces the app files but leaves the running worker and
// the mounted renderer on the old version, so apply it whenever they differ.
async function current() {
  const opt = settings()
  if (!opt.enabled || opt.pinned || !fs.existsSync(root + '/deck.json')) return
  const dir = root + '/v' + require('./appinfo.json').version
  let live
  try {
    live = fs.readlinkSync(root + '/current')
  } catch (e) {}
  if (live === dir) return
  activate()
  await mount('on')
}
async function refresh() {
  const lock = root + '/busy.json'
  if (Date.now() - read(lock, 0) < 1200000) return
  save(lock, Date.now())
  try {
    await run(process.execPath, [__dirname + '/refresh.js'])
    await run(process.execPath, [__dirname + '/build.js'])
    // One source can fail while the other keeps the deck fresh: still say so.
    save(root + '/error.json', failures())
  } catch (e) {
    save(
      root + '/error.json',
      'Sync failed. ' + (failures() || 'Check sign-in and network.')
    )
    throw e
  } finally {
    fs.unlinkSync(lock)
  }
}
// What went wrong per source, for the settings screen.
function failures() {
  const opt = settings(),
    state = read(root + '/sources.json', {})
  const names = { trakt: 'Trakt', playd: 'Playd' }
  const out = Object.keys(names)
    .filter((k) => opt[k] && state[k] && state[k].error)
    .map((k) => names[k] + ': ' + state[k].error.replace(/\.?$/, '.'))
  return out.join(' ')
}
async function work() {
  if (workerRunning()) return
  save(pid, process.pid)
  if (settings().enabled) {
    if (!settings().pinned) activate()
    if (fs.existsSync(root + '/deck.json') && settings().enabled)
      await mount('on')
  }
  async function cycle() {
    try {
      const opt = settings()
      if (opt.updates && Date.now() - read(root + '/checked.json', 0) > day) {
        const state = await require('./update').check()
        if (state === 'Installed') {
          fs.unlinkSync(pid)
          cp.execFileSync('sh', [
            '/media/developer/apps/usr/palm/applications/' +
              require('./core').app +
              '/start.sh',
          ])
          return
        }
        if (state === 'Up to date') save(root + '/checked.json', Date.now())
      }
    } catch (e) {
      console.error(e.message)
    }
    try {
      if (
        Date.now() - read(root + '/sync.json', {}).time > day / 4 ||
        !read(root + '/sync.json', {}).time ||
        !fs.existsSync(root + '/deck.json')
      )
        await refresh()
      if (
        settings().enabled &&
        !fs.readFileSync('/proc/mounts', 'utf8').includes(' ' + target + ' ')
      )
        await mount('on')
    } catch (e) {
      console.error(e.message)
    }
    setTimeout(cycle, 1800000)
  }
  setTimeout(cycle, 25000)
}
async function main(action, arg) {
  setup()
  if (action !== 'disable' && action !== 'rollback')
    await current().catch((e) => console.error(e.message))
  const opt = settings()
  switch (action) {
    case 'worker':
      return work()
    case 'refresh':
      return refresh()
    case 'login':
      await require('./trakt').login(arg)
      return refresh()
    case 'pair':
      spawn('login', arg)
      return
    case 'sync':
      spawn('refresh')
      return
    case 'enable':
      if (!fs.existsSync(root + '/deck.json'))
        throw Error('Refresh memories before enabling')
      if (!opt.pinned) activate()
      await mount('on')
      opt.enabled = true
      link(hook, __dirname + '/start.sh')
      break
    case 'disable':
      opt.enabled = false
      save(cfg, opt)
      if (
        fs.existsSync(hook) &&
        fs.readlinkSync(hook) === __dirname + '/start.sh'
      )
        fs.unlinkSync(hook)
      if (workerRunning()) process.kill(read(pid, 0))
      await mount('off')
      break
    case 'preview':
      if (!opt.enabled) throw Error('Enable Rewind first')
      await luna('com.webos.applicationManager/launch', { id: saver })
      return
    case 'updates':
      opt.updates = !opt.updates
      if (opt.updates) opt.pinned = false
      break
    case 'midnight':
      opt.midnight = { 10: 20, 20: 30, 30: 10 }[opt.midnight] || 30
      if (read(root + '/deck.json', null)) {
        const d = read(root + '/deck.json')
        d.midnight = opt.midnight
        save(root + '/deck.json', d)
        fs.chmodSync(root + '/deck.json', 0o644)
      }
      break
    case 'trakt':
    case 'playd':
      opt[action] = !opt[action]
      if (!opt.trakt && !opt.playd) throw Error('Keep Trakt or Playd on')
      save(cfg, opt)
      save(root + '/error.json', '')
      // A source turned on needs its history; one turned off only leaves the deck.
      spawn(
        opt[action] &&
          !fs.existsSync(
            root + (action === 'trakt' ? '/history.json' : '/games.json')
          )
          ? 'refresh'
          : 'rebuild'
      )
      break
    case 'every':
      opt.every = { 3: 5, 5: 8, 8: 3 }[opt.every] || 5
      spawn('rebuild')
      break
    case 'rebuild':
      return require('./build')()
    case 'clear':
      if (opt.enabled || read(root + '/busy.json', 0))
        throw Error('Disable Rewind and wait for sync first')
      fs.readdirSync(cache).forEach((n) => fs.unlinkSync(cache + '/' + n))
      if (fs.existsSync(root + '/deck.json')) fs.unlinkSync(root + '/deck.json')
      return
    case 'rollback':
      if (!fs.existsSync(root + '/previous')) throw Error('No earlier renderer')
      link(root + '/current', fs.readlinkSync(root + '/previous'))
      opt.pinned = true
      opt.updates = false
      if (opt.enabled) await mount('on')
      break
    case 'status':
      const pair = read(root + '/pair.json', {}),
        state = read(root + '/sources.json', {}),
        playd = require('./playd').config()
      console.log(
        JSON.stringify({
          settings: opt,
          code: pair.until > Date.now() ? pair.code : null,
          busy: !!read(root + '/busy.json', 0),
          cards: read(root + '/deck.json', { cards: [] }).cards.length,
          error: read(root + '/error.json', ''),
          source: fs.existsSync(root + '/account.json')
            ? 'Trakt'
            : fs.existsSync(sc + '/token.json')
              ? 'TV scrobbler'
              : 'Not connected',
          playd: playd ? playd.from : 'Not connected',
          sources: state,
        })
      )
      return
    default:
      throw Error('Unsupported action')
  }
  save(cfg, opt)
  if (opt.enabled) boot()
}
main(process.argv[2], process.argv[3]).catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})
