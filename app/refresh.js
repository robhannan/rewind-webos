'use strict'
const { setup, root, save } = require('./core')
setup()
require('./trakt')
  .sync()
  .then((rows) => {
    console.log(
      'History:',
      rows.length,
      'titles',
      rows.filter((v) => v.ep).length,
      'episode captions'
    )
    save(root + '/sync.json', { time: Date.now() })
  })
  .catch((e) => {
    console.error(e.message)
    process.exitCode = 1
  })
