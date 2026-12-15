'use strict'
var cp = require('child_process')
function luna(uri, body) {
  return new Promise((resolve, reject) => {
    const install = uri.indexOf('hbchannel.service/install') !== -1
    const child = cp.spawn(
      'luna-send',
      ['-n'].concat(install ? ['10000'] : ['1'], [
        '-w',
        install ? '120000' : '6000',
        'luna://' + uri,
        JSON.stringify(body || {}),
      ])
    )
    let out = '',
      done = false
    const timer = setTimeout(
      () => finish(new Error('Luna timeout')),
      install ? 125000 : 9000
    )
    function finish(err, r) {
      if (done) return
      done = true
      clearTimeout(timer)
      child.kill()
      if (err) reject(err)
      else resolve(r)
    }
    child.on('error', finish)
    child.stdout.on('data', (chunk) => {
      out += chunk
      let lines = out.split('\n')
      out = lines.pop()
      for (const line of lines) {
        let r
        try {
          r = JSON.parse(line)
        } catch (_) {
          continue
        }
        if (r.errorCode || r.returnValue === false)
          finish(new Error(r.errorText || 'Luna failed'))
        else if (!install || r.finished) finish(null, r)
      }
    })
    child.on('close', () => {
      if (!done) finish(new Error('Incomplete Luna response'))
    })
  })
}
module.exports = luna
if (require.main === module)
  luna(process.argv[2], JSON.parse(process.argv[3] || '{}'))
    .then((r) => console.log(JSON.stringify(r)))
    .catch((e) => {
      console.error(e.message)
      process.exitCode = 1
    })
