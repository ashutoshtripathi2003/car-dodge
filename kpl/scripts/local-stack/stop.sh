#!/usr/bin/env bash
set -uo pipefail
cd "$(dirname "$0")/../.."
STACK_DIR=${STACK_DIR:-$(pwd)/.local-stack}
PG_BIN=${PG_BIN:-/usr/lib/postgresql/16/bin}
for n in gateway postgrest gotrue; do
  [ -f "$STACK_DIR/$n.pid" ] && kill "$(cat "$STACK_DIR/$n.pid")" 2>/dev/null; rm -f "$STACK_DIR/$n.pid"
done
RUN_AS=""; [ "$(id -u)" = "0" ] && RUN_AS="runuser -u postgres --"
$RUN_AS "$PG_BIN/pg_ctl" -D "$STACK_DIR/pgdata" stop -m fast > /dev/null 2>&1 || true
echo "stopped"
