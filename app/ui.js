'use strict'
var el = function (id) {
    return document.getElementById(id)
  },
  enabled = false,
  pending = null
function say(msg) {
  el('message').textContent = msg
}
function status(r) {
  var o = r.settings
  enabled = o.enabled
  el('enable').textContent = enabled
    ? 'Disable and restore LG screensaver'
    : 'Enable Rewind'
  el('trakt').innerHTML =
    'Films and series from Trakt <span>' + (o.trakt ? 'On' : 'Off') + '</span>'
  el('playd').innerHTML =
    'Games from Playd <span>' + (o.playd ? 'On' : 'Off') + '</span>'
  el('updates').innerHTML =
    'Automatic updates <span>' + (o.updates ? 'On' : 'Off') + '</span>'
  el('every').innerHTML =
    'Group memories <span>Every ' + Number(o.every) + ' slides</span>'
  el('midnight').innerHTML =
    'Midnight mode <span>After ' + Number(o.midnight) + ' minutes</span>'
  var from = []
  if (o.trakt)
    from.push(r.source === 'Not connected' ? 'Trakt not connected' : r.source)
  if (o.playd)
    from.push(r.playd === 'Not connected' ? 'Playd not connected' : r.playd)
  el('state').textContent =
    from.join(' + ') +
    '  ·  ' +
    r.cards +
    ' slides ready' +
    (r.busy ? '  ·  Refreshing…' : '')
  if (r.code) say('Visit trakt.tv/activate and enter ' + r.code)
  else if (r.error) say(r.error)
  else if (r.busy) say('Refreshing your library in the background.')
  else if (o.playd && r.playd === 'Not connected')
    say('Connect Playd from a computer with scripts/connect-playd.sh.')
  else if (!r.cards)
    say('Connect Trakt or Playd and refresh your memories before enabling.')
  else
    say(
      enabled
        ? 'Ready for the next idle period.'
        : 'LG’s screensaver is active.'
    )
}
function call(action) {
  if (pending) return
  var bridge = (pending = new WebOSServiceBridge())
  bridge.onservicecallback = function (msg) {
    pending = null
    try {
      var r = JSON.parse(msg)
      if (!r.returnValue) {
        say(
          r.stderrString ||
            r.errorText ||
            'Homebrew Channel could not apply this setting.'
        )
        return
      }
      if (action === 'status') status(JSON.parse(r.stdoutString))
      else
        setTimeout(function () {
          call('status')
        }, 450)
    } catch (e) {
      say('Could not read the response from Homebrew Channel.')
    }
  }
  bridge.call(
    'luna://org.webosbrew.hbchannel.service/exec',
    JSON.stringify({
      command:
        'cd /media/developer/apps/usr/palm/applications/io.github.robhannan.rewind && node manage.js ' +
        action,
    })
  )
}
function controls() {
  return Array.prototype.filter.call(
    document.querySelectorAll('button,input'),
    function (n) {
      return n.offsetHeight > 0
    }
  )
}
controls().forEach(function (b) {
  b.onclick = function () {
    if (b.id === 'signin') {
      el('pair').hidden = !el('pair').hidden
      if (!el('pair').hidden) el('client').focus()
      return
    }
    call(b.id === 'enable' && enabled ? 'disable' : b.id)
  }
})
el('submit').onclick = function () {
  var id = el('client').value.trim()
  if (!/^[A-Za-z0-9_-]{20,120}$/.test(id))
    return say('Enter a public Trakt app client ID.')
  call('pair ' + id)
  el('pair').hidden = true
  el('signin').focus()
}
document.onkeydown = function (e) {
  if (e.keyCode === 461) {
    window.close()
    return
  }
  if (e.keyCode === 38 || e.keyCode === 40) {
    e.preventDefault()
    var list = controls()
    list[
      (list.indexOf(document.activeElement) +
        (e.keyCode === 38 ? -1 : 1) +
        list.length) %
        list.length
    ].focus()
  }
}
el('enable').focus()
if (window.WebOSServiceBridge) {
  call('status')
  setInterval(function () {
    if (!document.hidden) call('status')
  }, 9000)
} else say('Open on a rooted LG TV with Homebrew Channel installed.')
