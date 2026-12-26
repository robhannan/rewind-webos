#!/bin/sh
# Gives Rewind on the TV the address and receiver token of Playd (play-tracker), for its games.
# Usage: TV_HOST=<tv-ip> PLAYD_URL=http://<playd-host>:8473 [TV_KEY=~/.ssh/key] scripts/connect-playd.sh
#        [PLAYD_TOKEN_FILE=<file>] [PLAYD_ONLY=ps5,switch2] [PLAYD_EXCLUDE=android]
#        TV_HOST=<tv-ip> scripts/connect-playd.sh remove
# The token is read from PLAYD_TOKEN_FILE, else the Mac Keychain (service play-tracker, account receiver.token, where the
# Playd Mac agent keeps it). It goes to the TV on stdin, never on a command line, and is never printed. On the TV it is kept
# in /media/developer/rewind/playd.json (mode 600). Without that file Rewind uses CleanYourTV's Playd card config, if any.
set -eu
TV=${TV_HOST:?set TV_HOST to the TV address}
KEYOPT=""; [ -n "${TV_KEY:-}" ] && KEYOPT="-i $TV_KEY -o IdentitiesOnly=yes"
tv() { ssh $KEYOPT -o BatchMode=yes -o ConnectTimeout=8 -o LogLevel=ERROR root@"$TV" "$@"; }
F=/media/developer/rewind/playd.json
if [ "${1:-}" = remove ]; then
  tv "rm -f $F" && echo "removed"
  exit 0
fi
URL=${PLAYD_URL:?set PLAYD_URL to the Playd receiver, e.g. http://192.168.1.40:8473}
if [ -n "${PLAYD_TOKEN_FILE:-}" ]; then TOKEN=$(cat "$PLAYD_TOKEN_FILE")
else TOKEN=$(security find-generic-password -s play-tracker -a receiver.token -w 2>/dev/null || true)
fi
[ -n "$TOKEN" ] || { echo "connect-playd: no receiver token (PLAYD_TOKEN_FILE or the Keychain)" >&2; exit 2; }
printf '%s' "$TOKEN" | PLAYD_URL="$URL" node -e '
  const e = process.env, list = s => (s ? s.split(",").map(x => x.trim()).filter(Boolean) : []);
  let t = "";
  process.stdin.on("data", d => (t += d)).on("end", () => {
    t = t.trim();
    if (!/^https?:\/\/[A-Za-z0-9.-]+(:\d{1,5})?\/?$/.test(e.PLAYD_URL)) { console.error("connect-playd: bad PLAYD_URL"); process.exit(2); }
    if (!/^[A-Za-z0-9_-]{16,256}$/.test(t)) { console.error("connect-playd: the token does not look like a receiver token"); process.exit(2); }
    process.stdout.write(JSON.stringify({ url: e.PLAYD_URL, token: t, only: list(e.PLAYD_ONLY), exclude: list(e.PLAYD_EXCLUDE) }));
  });' | tv "mkdir -p /media/developer/rewind && (umask 077 && cat > $F.tmp) && mv $F.tmp $F"
unset TOKEN
echo "Playd connected. In Rewind, turn on Games from Playd (or choose Refresh memories if it is on)."
