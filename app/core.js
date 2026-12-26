'use strict'
const fs = require('fs'),
  path = require('path'),
  cp = require('child_process')
const root = process.env.REWIND_DATA || '/media/developer/rewind'
const cache = root + '/cache',
  sc = '/media/developer/tv-scrobbler'
const app = 'io.github.robhannan.rewind',
  saver = 'com.webos.app.screensaver'
function read(file, def) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (_) {
    return def
  }
}
function save(file, data) {
  fs.writeFileSync(file + '.tmp', JSON.stringify(data), { mode: 0o600 })
  fs.renameSync(file + '.tmp', file)
}
function setup() {
  ;[root, cache].forEach((p) => {
    if (!fs.existsSync(p)) fs.mkdirSync(p, 0o755)
  })
}
function settings() {
  return Object.assign(
    {
      enabled: false,
      updates: false,
      midnight: 30,
      every: 5,
      trakt: true,
      playd: false,
    },
    read(root + '/settings.json', {})
  )
}
function run(cmd, args) {
  return new Promise((res, rej) =>
    cp.execFile(
      cmd,
      args,
      { timeout: 900000, maxBuffer: 4 * 1024 * 1024 },
      (e, out) =>
        e ? rej(new Error(path.basename(cmd) + ' failed ' + e.code)) : res(out)
    )
  )
}
function download(url, file) {
  return run('curl', [
    '-fsSL',
    '--proto',
    '=https',
    '--max-time',
    '55',
    '--max-filesize',
    '12582912',
    '-o',
    file,
    url,
  ])
}
module.exports = {
  root,
  cache,
  sc,
  app,
  saver,
  read,
  save,
  setup,
  settings,
  run,
  download,
}
