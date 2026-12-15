import fs from 'node:fs'
import crypto from 'node:crypto'
const { id, version, title, appDescription, type } = JSON.parse(
  fs.readFileSync('app/appinfo.json')
)
const sourceUrl = 'https://github.com/robhannan/rewind-webos'
const base = sourceUrl + '/releases/download/v' + version + '/'
const ipkUrl = base + 'rewind.ipk',
  iconUri = base + 'largeIcon.png'
const file = fs.readFileSync('dist/rewind.ipk')
const sha256 = crypto.createHash('sha256').update(file).digest('hex')
const message = [id, version, ipkUrl, sha256].join('\n')
const key = process.env.REWIND_SIGNING_KEY || fs.readFileSync(process.argv[2])
const signature = crypto
  .sign('sha256', Buffer.from(message), key)
  .toString('base64')
if (
  !crypto.verify(
    'sha256',
    Buffer.from(message),
    fs.readFileSync('app/release.pem'),
    Buffer.from(signature, 'base64')
  )
)
  throw Error('Signing key mismatch')
const manifest = {
  id,
  version,
  title,
  appDescription,
  type,
  sourceUrl,
  iconUri,
  rootRequired: true,
  ipkUrl,
  ipkHash: { sha256 },
  ipkSize: file.length,
  signature,
}
const packages = [
  {
    id,
    title,
    iconUri,
    manifest,
    manifestUrl: base + 'manifest.json',
    pool: 'main',
    category: 'entertainment',
    shortDescription: appDescription,
    requirements: { webosRelease: '>=5.0' },
  },
]
for (const [name, data] of Object.entries({
  manifest,
  apps: {
    paging: {
      page: 1,
      count: 1,
      maxPage: 1,
      itemsTotal: 1,
      nextUrl: null,
      prevUrl: null,
    },
    packages,
  },
}))
  fs.writeFileSync(
    'dist/' + name + '.json',
    JSON.stringify(data, null, 2) + '\n'
  )
fs.copyFileSync('app/largeIcon.png', 'dist/largeIcon.png')
