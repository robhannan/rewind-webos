#!/bin/sh
set -eu
app=/media/developer/apps/usr/palm/applications/io.github.robhannan.rewind
[ -f "$app/manage.js" ] || exit 0
cd "$app"
nohup node manage.js worker </dev/null >/tmp/rewind-worker.log 2>&1 &
