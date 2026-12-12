// Creates a fresh `kpl_test` database from the migrations on a local Postgres.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

export const ADMIN_URL = process.env.TEST_DATABASE_ADMIN_URL || 'postgres://postgres@127.0.0.1:54322/postgres';
export const TEST_URL = ADMIN_URL.replace(/\/[^/]+$/, '/kpl_test');

export async function createTestDatabase() {
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`select pg_terminate_backend(pid) from pg_stat_activity where datname = 'kpl_test' and pid <> pg_backend_pid()`);
  await admin.query('drop database if exists kpl_test');
  await admin.query('create database kpl_test');
  await admin.end();

  const root = path.resolve(import.meta.dirname, '../..');
  const files = [
    path.join(root, 'scripts/local-stack/bootstrap.sql'),
    path.join(root, 'tests/db/auth-stub.sql'),
    ...fs.readdirSync(path.join(root, 'supabase/migrations')).sort().map((f) => path.join(root, 'supabase/migrations', f)),
  ];
  for (const f of files) {
    execFileSync('psql', [TEST_URL, '-v', 'ON_ERROR_STOP=1', '-q', '-1', '-f', f], { stdio: ['ignore', 'ignore', 'pipe'] });
  }
}
