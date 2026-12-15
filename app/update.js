'use strict'
const fs = require('fs'),
  crypto = require('crypto'),
  path = require('path')
const { app, saver, download, root, read } = require('./core')
const luna = require('./luna')
const base = 'https://github.com/robhannan/rewind-webos/releases/'
function newer(a, b) {
  if (!/^\d+\.\d+\.\d+$/.test(a)) return false
  const x = a.split('.'),
    y = b.split('.')
  for (let i = 0; i < 3; i++) if (+x[i] !== +y[i]) return +x[i] > +y[i]
  return false
}
function verify(m, key) {
  if (
    !m ||
    m.id !== app ||
    !/^\d+\.\d+\.\d+$/.test(m.version) ||
    !m.ipkHash ||
    !/^[0-9a-f]{64}$/.test(m.ipkHash.sha256) ||
    m.ipkUrl !== base + 'download/v' + m.version + '/rewind.ipk'
  )
    return false
  const signed = [app, m.version, m.ipkUrl, m.ipkHash.sha256].join('\n')
  return crypto
    .createVerify('RSA-SHA256')
    .update(signed)
    .verify(key, m.signature, 'base64')
}
async function check() {
  const file = root + '/remote.json'
  await download(base + 'latest/download/manifest.json', file)
  const m = read(file, null)
  if (!verify(m, fs.readFileSync(path.join(__dirname, 'release.pem'))))
    throw Error('Release verification failed')
  if (!newer(m.version, require('./appinfo.json').version)) return 'Up to date'
  const r = await luna('com.webos.applicationManager/running')
  if (!r.running || r.running.some((a) => a.id === saver || a.id === app))
    return 'Deferred until idle'
  await luna('org.webosbrew.hbchannel.service/install', {
    ipkUrl: m.ipkUrl,
    ipkHash: m.ipkHash.sha256,
    subscribe: true,
  })
  return 'Installed'
}
module.exports = { verify, newer, check }
