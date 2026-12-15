#!/bin/sh
set -eu
dir=/media/developer/rewind
target=/usr/palm/applications/com.webos.app.screensaver/qml/main.qml
lock=/tmp/rewind-mount.lock
tries=0
while ! mkdir "$lock" 2>/dev/null; do
  tries=$((tries+1))
  [ "$tries" -lt 6 ] || exit 1
  sleep 1
done
trap 'rmdir "$lock"' EXIT
mounted() { grep -Fq " $target " /proc/mounts; }
if [ "$1" = on ]; then
  test -s "$dir/deck.json"
  test -f "$target"
  test ! -e /media/developer/cleanyourtv/SCREENSAVER-ON
  test -s "$dir/current/main.qml"
fi
if mounted; then
  test -e "$dir/mounted.qml" && test "$target" -ef "$dir/mounted.qml" || { echo "Another screensaver is active" >&2; exit 1; }
  if [ "$1" = on ] && cmp -s "$dir/current/main.qml" "$target"; then exit 0; fi
  umount "$target"
fi
rm -f "$dir/mounted.qml"
if [ "$1" = on ]; then
  cp "$dir/current/main.qml" "$dir/mounted.qml"
  mount --bind "$dir/mounted.qml" "$target"
fi
