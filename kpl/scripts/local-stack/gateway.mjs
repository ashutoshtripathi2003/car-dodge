// Local Supabase-compatible gateway for development and automated tests
// without Docker. Routes:
//   /rest/v1/*    -> PostgREST
//   /auth/v1/*    -> Supabase Auth (GoTrue)
//   /storage/v1/* -> a small Storage API emulator (files on disk, bucket limits
//                    and storage.objects RLS policies enforced through Postgres)
//   /realtime/v1  -> not available (the app falls back to polling)
//
// NOT used in production: deployments talk to a real Supabase project.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import pg from 'pg';

const PORT = Number(process.env.GATEWAY_PORT || 54321);
const REST = `http://127.0.0.1:${process.env.POSTGREST_PORT || 54330}`;
const AUTH = `http://127.0.0.1:${process.env.GOTRUE_PORT || 54331}`;
const SECRET = process.env.JWT_SECRET;
const STORAGE_DIR = process.env.STORAGE_DIR;
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5 });

if (!SECRET || !STORAGE_DIR || !process.env.DATABASE_URL) {
  console.error('JWT_SECRET, STORAGE_DIR and DATABASE_URL are required');
  process.exit(1);
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS,HEAD',
  'access-control-allow-headers':
    'authorization,apikey,content-type,x-client-info,prefer,range,accept-profile,content-profile,x-upsert,cache-control,x-metadata,x-supabase-api-version,accept',
  'access-control-expose-headers': 'content-range,content-length,x-total-count',
};

function send(res, status, body, headers = {}) {
  const isBuf = Buffer.isBuffer(body);
  res.writeHead(status, {
    ...CORS,
    ...(isBuf ? {} : { 'content-type': 'application/json' }),
    ...headers,
  });
  res.end(isBuf ? body : JSON.stringify(body));
}

function fail(res, status, message) {
  send(res, status, { statusCode: String(status), error: http.STATUS_CODES[status], message });
}

function proxy(req, res, target, prefix) {
  const url = new URL(target + req.url.slice(prefix.length));
  const headers = { ...req.headers, host: url.host };
  const p = http.request(url, { method: req.method, headers }, (up) => {
    res.writeHead(up.statusCode || 502, { ...up.headers, ...CORS });
    up.pipe(res);
  });
  p.on('error', (e) => fail(res, 502, `upstream unavailable: ${e.message}`));
  req.pipe(p);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function claimsFrom(req) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : req.headers.apikey;
  if (!token) return null;
  try {
    return jwt.verify(token, SECRET);
  } catch {
    return null;
  }
}

async function bucket(id) {
  const { rows } = await pool.query('select * from storage.buckets where id = $1', [id]);
  return rows[0];
}

// Run a statement on storage.objects as the caller so RLS policies apply.
async function asCaller(claims, sql, params) {
  const client = await pool.connect();
  try {
    await client.query('begin');
    if (claims.role !== 'service_role') {
      await client.query(`select set_config('role', $1, true), set_config('request.jwt.claims', $2, true)`, [
        claims.role === 'authenticated' ? 'authenticated' : 'anon',
        JSON.stringify(claims),
      ]);
    }
    const r = await client.query(sql, params);
    await client.query('commit');
    return r;
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

const filePath = (b, name) => {
  const p = path.join(STORAGE_DIR, b, name);
  if (!p.startsWith(path.join(STORAGE_DIR, b) + path.sep)) throw new Error('bad path');
  return p;
};

async function extractUpload(req, raw) {
  const ct = req.headers['content-type'] || 'application/octet-stream';
  if (ct.startsWith('multipart/form-data')) {
    const form = await new Request('http://x', { method: 'POST', headers: { 'content-type': ct }, body: raw }).formData();
    for (const [, v] of form.entries()) {
      if (typeof v !== 'string') {
        return { data: Buffer.from(await v.arrayBuffer()), mime: v.type || 'application/octet-stream' };
      }
    }
    throw new Error('no file in form');
  }
  return { data: raw, mime: ct.split(';')[0] };
}

async function storeObject(res, b, name, req, raw, claims, upsert) {
  const bk = await bucket(b);
  if (!bk) return fail(res, 404, 'Bucket not found');
  const { data, mime } = await extractUpload(req, raw);
  if (bk.file_size_limit && data.length > Number(bk.file_size_limit)) {
    return fail(res, 413, 'The object exceeded the maximum allowed size');
  }
  if (bk.allowed_mime_types && bk.allowed_mime_types.length && !bk.allowed_mime_types.includes(mime)) {
    return fail(res, 415, `mime type ${mime} is not supported`);
  }
  const meta = { size: data.length, mimetype: mime, eTag: crypto.createHash('md5').update(data).digest('hex') };
  try {
    await asCaller(
      claims,
      `insert into storage.objects (bucket_id, name, owner, metadata) values ($1, $2, $3, $4)
       on conflict (bucket_id, name) do ${upsert ? 'update set metadata = excluded.metadata, updated_at = now()' : 'nothing'}
       returning id`,
      [b, name, claims.sub || null, meta],
    ).then((r) => {
      if (!r.rowCount) throw Object.assign(new Error('The resource already exists'), { status: 409 });
    });
  } catch (e) {
    if (e.status === 409) return fail(res, 409, e.message);
    return fail(res, 403, 'new row violates row-level security policy');
  }
  const fp = filePath(b, name);
  fs.mkdirSync(path.dirname(fp), { recursive: true });
  fs.writeFileSync(fp, data);
  send(res, 200, { Key: `${b}/${name}`, Id: crypto.randomUUID() });
}

async function canRead(claims, b, name) {
  if (claims.role === 'service_role') return true;
  const r = await asCaller(claims, 'select 1 from storage.objects where bucket_id = $1 and name = $2', [b, name]);
  return r.rowCount > 0;
}

function serveFile(res, b, name) {
  const fp = filePath(b, name);
  if (!fs.existsSync(fp)) return fail(res, 404, 'Object not found');
  const metaRow = fs.existsSync(fp) ? fs.readFileSync(fp) : null;
  pool
    .query('select metadata from storage.objects where bucket_id = $1 and name = $2', [b, name])
    .then(({ rows }) => send(res, 200, metaRow, { 'content-type': rows[0]?.metadata?.mimetype || 'application/octet-stream' }));
}

async function storage(req, res) {
  const u = new URL(req.url, 'http://x');
  const parts = u.pathname.replace(/^\/storage\/v1\//, '').split('/').map(decodeURIComponent);
  const raw = await readBody(req);
  const json = () => (raw.length ? JSON.parse(raw.toString()) : {});
  const claims = claimsFrom(req);

  // Token-authorised routes (no role needed)
  if (parts[0] === 'object' && parts[1] === 'upload' && parts[2] === 'sign' && req.method === 'PUT') {
    const [b, ...rest] = parts.slice(3);
    const name = rest.join('/');
    try {
      const t = jwt.verify(u.searchParams.get('token') || '', SECRET);
      if (t.url !== `${b}/${name}` || t.kind !== 'upload') throw new Error();
    } catch {
      return fail(res, 400, 'invalid signature');
    }
    return storeObject(res, b, name, req, raw, { role: 'service_role' }, false);
  }
  if (parts[0] === 'object' && parts[1] === 'sign' && req.method === 'GET') {
    const [b, ...rest] = parts.slice(2);
    const name = rest.join('/');
    try {
      const t = jwt.verify(u.searchParams.get('token') || '', SECRET);
      if (t.url !== `${b}/${name}` || t.kind !== 'download') throw new Error();
    } catch {
      return fail(res, 400, 'invalid signature');
    }
    return serveFile(res, b, name);
  }
  if (parts[0] === 'object' && parts[1] === 'public' && req.method === 'GET') {
    const [b, ...rest] = parts.slice(2);
    const bk = await bucket(b);
    if (!bk || !bk.public) return fail(res, 400, 'Bucket is not public');
    return serveFile(res, b, rest.join('/'));
  }

  if (!claims) return fail(res, 401, 'Invalid JWT');

  if (parts[0] === 'object' && parts[1] === 'upload' && parts[2] === 'sign' && req.method === 'POST') {
    if (claims.role !== 'service_role') return fail(res, 403, 'service role required in local emulator');
    const [b, ...rest] = parts.slice(3);
    const name = rest.join('/');
    const token = jwt.sign({ url: `${b}/${name}`, kind: 'upload' }, SECRET, { expiresIn: 7200 });
    return send(res, 200, { url: `/object/upload/sign/${b}/${name}?token=${token}`, token });
  }
  if (parts[0] === 'object' && parts[1] === 'sign' && req.method === 'POST') {
    const body = json();
    const b = parts[2];
    const sign = (name) =>
      `/object/sign/${b}/${name}?token=${jwt.sign({ url: `${b}/${name}`, kind: 'download' }, SECRET, {
        expiresIn: Number(body.expiresIn || 60),
      })}`;
    if (parts.length === 3) {
      const out = [];
      for (const p of body.paths || []) {
        const ok = (await canRead(claims, b, p)) && fs.existsSync(filePath(b, p));
        out.push({ path: p, signedURL: ok ? sign(p) : null, error: ok ? null : 'Either the object does not exist or you do not have access to it' });
      }
      return send(res, 200, out);
    }
    const name = parts.slice(3).join('/');
    if (!(await canRead(claims, b, name)) || !fs.existsSync(filePath(b, name))) return fail(res, 404, 'Object not found');
    return send(res, 200, { signedURL: sign(name) });
  }
  if (parts[0] === 'object' && parts[1] === 'info' && req.method === 'GET') {
    const [b, ...rest] = parts.slice(2);
    const name = rest.join('/');
    if (!(await canRead(claims, b, name))) return fail(res, 404, 'Object not found');
    const { rows } = await pool.query('select * from storage.objects where bucket_id = $1 and name = $2', [b, name]);
    if (!rows[0]) return fail(res, 404, 'Object not found');
    const o = rows[0];
    return send(res, 200, {
      id: o.id, name: o.name, bucket_id: b, size: o.metadata?.size, content_type: o.metadata?.mimetype,
      etag: o.metadata?.eTag, metadata: o.metadata, created_at: o.created_at, last_modified: o.updated_at,
    });
  }
  if (parts[0] === 'object' && parts[1] === 'list' && req.method === 'POST') {
    const b = parts[2];
    const body = json();
    const prefix = (body.prefix || '').replace(/\/$/, '');
    const r = await asCaller(
      claims,
      `select id, name, metadata, created_at, updated_at from storage.objects
        where bucket_id = $1 and name like $2 order by name limit $3 offset $4`,
      [b, prefix ? `${prefix}/%` : '%', body.limit || 100, body.offset || 0],
    );
    return send(res, 200, r.rows.map((o) => ({ ...o, name: prefix ? o.name.slice(prefix.length + 1) : o.name })));
  }
  if (parts[0] === 'object' && parts[1] === 'move' && req.method === 'POST') {
    const { bucketId, sourceKey, destinationKey } = json();
    const r = await asCaller(
      claims,
      'update storage.objects set name = $3 where bucket_id = $1 and name = $2 returning id',
      [bucketId, sourceKey, destinationKey],
    ).catch(() => ({ rowCount: 0 }));
    if (!r.rowCount) return fail(res, 404, 'Object not found');
    const to = filePath(bucketId, destinationKey);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.renameSync(filePath(bucketId, sourceKey), to);
    return send(res, 200, { message: 'Successfully moved' });
  }
  if (parts[0] === 'object' && req.method === 'DELETE' && parts.length === 2) {
    const b = parts[1];
    const { prefixes = [] } = json();
    const r = await asCaller(
      claims,
      'delete from storage.objects where bucket_id = $1 and name = any($2) returning name',
      [b, prefixes],
    ).catch(() => ({ rows: [] }));
    for (const { name } of r.rows) fs.rmSync(filePath(b, name), { force: true });
    return send(res, 200, r.rows.map(({ name }) => ({ name, bucket_id: b })));
  }
  if (parts[0] === 'object' && (req.method === 'POST' || req.method === 'PUT')) {
    const [b, ...rest] = parts.slice(1);
    const upsert = req.method === 'PUT' || req.headers['x-upsert'] === 'true';
    return storeObject(res, b, rest.join('/'), req, raw, claims, upsert);
  }
  if (parts[0] === 'object' && req.method === 'GET') {
    const segs = parts[1] === 'authenticated' ? parts.slice(2) : parts.slice(1);
    const [b, ...rest] = segs;
    const name = rest.join('/');
    if (!(await canRead(claims, b, name))) return fail(res, 404, 'Object not found');
    return serveFile(res, b, name);
  }
  return fail(res, 404, `route not emulated: ${req.method} ${u.pathname}`);
}

http
  .createServer((req, res) => {
    if (req.method === 'OPTIONS') return send(res, 204, Buffer.alloc(0));
    if (req.url.startsWith('/rest/v1')) return proxy(req, res, REST, '/rest/v1');
    if (req.url.startsWith('/auth/v1')) return proxy(req, res, AUTH, '/auth/v1');
    if (req.url.startsWith('/storage/v1')) {
      return storage(req, res).catch((e) => {
        console.error(e);
        fail(res, 500, e.message);
      });
    }
    fail(res, 404, 'not available in the local stack');
  })
  .on('upgrade', (req, socket) => socket.destroy())
  .listen(PORT, '127.0.0.1', () => console.log(`gateway on http://127.0.0.1:${PORT}`));
