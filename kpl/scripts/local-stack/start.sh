#!/usr/bin/env bash
# Start a Supabase-compatible stack on plain binaries (no Docker):
#   PostgreSQL 16 :54322 · GoTrue :54331 · PostgREST :54330 · gateway :54321
# Requires: postgres server binaries, `postgrest` and Supabase `auth` binaries,
# and the Supabase Auth SQL migrations directory. Configure with:
#   PG_BIN, POSTGREST_BIN, GOTRUE_BIN, GOTRUE_MIGRATIONS, STACK_DIR
# If you have Docker, prefer `npx supabase start` instead (see README).
set -euo pipefail
cd "$(dirname "$0")/../.."
APP_DIR=$(pwd)
STACK_DIR=${STACK_DIR:-$APP_DIR/.local-stack}
PG_BIN=${PG_BIN:-/usr/lib/postgresql/16/bin}
POSTGREST_BIN=${POSTGREST_BIN:-postgrest}
GOTRUE_BIN=${GOTRUE_BIN:-auth}
GOTRUE_MIGRATIONS=${GOTRUE_MIGRATIONS:?set GOTRUE_MIGRATIONS to the supabase/auth migrations directory}
PG_PORT=54322
mkdir -p "$STACK_DIR/logs" "$STACK_DIR/storage"

if [ ! -f "$STACK_DIR/jwt_secret" ]; then
  head -c 48 /dev/urandom | base64 | tr -d '\n/+=' > "$STACK_DIR/jwt_secret"
fi
JWT_SECRET=$(cat "$STACK_DIR/jwt_secret")
export JWT_SECRET

PGDATA="$STACK_DIR/pgdata"
RUN_AS=""
if [ "$(id -u)" = "0" ]; then RUN_AS="runuser -u postgres --"; chown -R postgres "$STACK_DIR"; fi
if [ ! -d "$PGDATA" ]; then
  $RUN_AS "$PG_BIN/initdb" -D "$PGDATA" -U postgres --auth=trust -E UTF8 --locale=C.UTF-8 > "$STACK_DIR/logs/initdb.log"
fi
if ! $RUN_AS "$PG_BIN/pg_ctl" -D "$PGDATA" status > /dev/null 2>&1; then
  $RUN_AS "$PG_BIN/pg_ctl" -D "$PGDATA" -l "$STACK_DIR/logs/postgres.log" \
    -o "-p $PG_PORT -k /tmp -c listen_addresses=127.0.0.1 -c max_connections=200" start > /dev/null
fi
for i in $(seq 1 30); do "$PG_BIN/pg_isready" -h 127.0.0.1 -p $PG_PORT -q && break; sleep 0.5; done

PSQL="psql -h 127.0.0.1 -p $PG_PORT -U postgres -d postgres -v ON_ERROR_STOP=1 -q"
$PSQL -f scripts/local-stack/bootstrap.sql

start_bg() { # name, command...
  local name=$1; shift
  if [ -f "$STACK_DIR/$name.pid" ] && kill -0 "$(cat "$STACK_DIR/$name.pid")" 2>/dev/null; then return; fi
  nohup "$@" > "$STACK_DIR/logs/$name.log" 2>&1 &
  echo $! > "$STACK_DIR/$name.pid"
}

# Supabase Auth (runs its own migrations into the auth schema)
export GOTRUE_API_HOST=127.0.0.1 PORT=54331 API_EXTERNAL_URL=http://127.0.0.1:54321/auth/v1
export GOTRUE_DB_DRIVER=postgres DATABASE_URL="postgres://supabase_auth_admin:auth-admin-local@127.0.0.1:$PG_PORT/postgres?search_path=auth&sslmode=disable"
export GOTRUE_DB_MIGRATIONS_PATH="$GOTRUE_MIGRATIONS" GOTRUE_SITE_URL=${SITE_URL:-http://localhost:3000}
export GOTRUE_JWT_SECRET="$JWT_SECRET" GOTRUE_JWT_EXP=3600 GOTRUE_JWT_AUD=authenticated
export GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated GOTRUE_JWT_ADMIN_ROLES=service_role
export GOTRUE_DISABLE_SIGNUP=true GOTRUE_EXTERNAL_EMAIL_ENABLED=true GOTRUE_MAILER_AUTOCONFIRM=true
export GOTRUE_MFA_TOTP_ENROLL_ENABLED=true GOTRUE_MFA_TOTP_VERIFY_ENABLED=true GOTRUE_MFA_MAX_ENROLLED_FACTORS=10
export GOTRUE_RATE_LIMIT_TOKEN_REFRESH=1000 GOTRUE_RATE_LIMIT_VERIFY=1000 GOTRUE_LOG_LEVEL=warn
export GOTRUE_SMTP_ADMIN_EMAIL=admin@localhost GOTRUE_SMTP_HOST=127.0.0.1 GOTRUE_SMTP_PORT=2500
start_bg gotrue "$GOTRUE_BIN"
for i in $(seq 1 60); do curl -sf http://127.0.0.1:54331/health > /dev/null && break; sleep 0.5; done
curl -sf http://127.0.0.1:54331/health > /dev/null || { echo "GoTrue failed — see $STACK_DIR/logs/gotrue.log"; exit 1; }
unset PORT DATABASE_URL

# App migrations (tracked so re-runs are idempotent)
$PSQL -c "create table if not exists public._local_migrations (name text primary key, applied_at timestamptz default now())"
$PSQL -c "revoke all on public._local_migrations from anon, authenticated"
for f in supabase/migrations/*.sql; do
  n=$(basename "$f")
  if [ -z "$($PSQL -tAc "select 1 from public._local_migrations where name = '$n'")" ]; then
    echo "applying $n"
    $PSQL -1 -f "$f"
    $PSQL -c "insert into public._local_migrations (name) values ('$n')"
  fi
done
if [ "${SEED_DEV_DATA:-0}" = "1" ] && [ -z "$($PSQL -tAc "select 1 from public._local_migrations where name = 'seed.dev.sql'")" ]; then
  echo "applying development seed data"
  $PSQL -1 -f supabase/seed.dev.sql
  $PSQL -c "insert into public._local_migrations (name) values ('seed.dev.sql')"
fi

cat > "$STACK_DIR/postgrest.conf" <<CONF
db-uri = "postgres://authenticator:authenticator-local@127.0.0.1:$PG_PORT/postgres"
db-schemas = "public"
db-anon-role = "anon"
db-extra-search-path = "public, extensions"
jwt-secret = "$JWT_SECRET"
server-host = "127.0.0.1"
server-port = 54330
db-pool = 20
CONF
start_bg postgrest "$POSTGREST_BIN" "$STACK_DIR/postgrest.conf"
$PSQL -c "notify pgrst, 'reload schema'"

DATABASE_URL="postgres://postgres@127.0.0.1:$PG_PORT/postgres" STORAGE_DIR="$STACK_DIR/storage" \
  start_bg gateway node scripts/local-stack/gateway.mjs
for i in $(seq 1 40); do curl -s -o /dev/null http://127.0.0.1:54330/ && break; sleep 0.5; done
sleep 1

ANON=$(node -e "console.log(require('jsonwebtoken').sign({role:'anon',iss:'kpl-local'},process.env.JWT_SECRET,{expiresIn:'10y'}))")
SERVICE=$(node -e "console.log(require('jsonwebtoken').sign({role:'service_role',iss:'kpl-local'},process.env.JWT_SECRET,{expiresIn:'10y'}))")
cat > "$STACK_DIR/env" <<ENV
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_ANON_KEY=$ANON
SUPABASE_SERVICE_ROLE_KEY=$SERVICE
SUPABASE_JWT_SECRET=$JWT_SECRET
DATABASE_URL=postgres://postgres@127.0.0.1:$PG_PORT/postgres
NEXT_PUBLIC_SITE_URL=${SITE_URL:-http://localhost:3000}
ENV
echo "Local stack ready. Environment written to $STACK_DIR/env"
