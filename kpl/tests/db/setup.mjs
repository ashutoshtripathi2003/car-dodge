// Creates a fresh `kpl_test` database from the migrations on a local Postgres.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { buildSetupSql } from '../../scripts/build-setup-sql.mjs';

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
  // The schema is built from supabase/setup.sql, the single file people paste
  // into the Supabase SQL Editor, so every test also proves that file works.
  const setup = path.join(root, 'supabase/setup.sql');
  if (!fs.existsSync(setup) || fs.readFileSync(setup, 'utf8') !== buildSetupSql()) {
    throw new Error('supabase/setup.sql is out of date with supabase/migrations. Run: npm run db:setup-sql');
  }
  for (const f of [path.join(root, 'scripts/local-stack/bootstrap.sql'), path.join(root, 'tests/db/auth-stub.sql')]) {
    execFileSync('psql', [TEST_URL, '-v', 'ON_ERROR_STOP=1', '-q', '-1', '-f', f], { stdio: ['ignore', 'ignore', 'pipe'] });
  }
  // setup.sql has its own BEGIN/COMMIT, so it is not wrapped in -1.
  execFileSync('psql', [TEST_URL, '-v', 'ON_ERROR_STOP=1', '-q', '-f', setup], { stdio: ['ignore', 'ignore', 'pipe'] });
}
