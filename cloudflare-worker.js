// Planner sync – Cloudflare Worker
// Stores the planner's files, already encrypted on your devices, in a D1 database.
// Needs one D1 database binding named DB. Nothing here can read your planner.
//
// The first device to connect sets the access code (made from your sync password);
// after that, only requests with the same code are accepted.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Planner-Auth, X-Planner-Version',
  'Access-Control-Expose-Headers': 'X-Planner-Version',
  'Access-Control-Max-Age': '86400'
};
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

async function setup(db) {
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS files (name TEXT PRIMARY KEY, ver INTEGER NOT NULL, body TEXT NOT NULL, updated INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)')
  ]);
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (!env.DB) return json({ error: 'No database connected. Add a D1 binding named DB.' }, 500);
    const db = env.DB;
    await setup(db);
    const url = new URL(request.url);
    if (url.pathname === '/' || url.pathname === '') {
      const has = await db.prepare('SELECT v FROM meta WHERE k = ?').bind('auth').first('v');
      return json({ app: 'planner-sync', ok: true, hasData: !!has });
    }

    // access code: first one wins, later ones must match
    const auth = request.headers.get('X-Planner-Auth') || '';
    if (!/^[0-9a-f]{64}$/.test(auth)) return json({ error: 'auth' }, 401);
    await db.prepare('INSERT OR IGNORE INTO meta (k, v) VALUES (?, ?)').bind('auth', auth).run();
    const saved = await db.prepare('SELECT v FROM meta WHERE k = ?').bind('auth').first('v');
    if (saved !== auth) return json({ error: 'auth' }, 401);

    if (url.pathname === '/files') {
      const { results } = await db.prepare('SELECT name, ver, updated FROM files ORDER BY name').all();
      return json({ files: results });
    }
    const m = url.pathname.match(/^\/f\/([A-Za-z0-9._-]{1,120})$/);
    if (!m) return json({ error: 'not found' }, 404);
    const name = m[1];

    if (request.method === 'GET') {
      const row = await db.prepare('SELECT ver, body FROM files WHERE name = ?').bind(name).first();
      if (!row) return json({ error: 'missing' }, 404);
      return new Response(row.body, { headers: { ...CORS, 'Content-Type': 'application/json', 'X-Planner-Version': String(row.ver) } });
    }
    if (request.method === 'PUT') {
      const body = await request.text();
      if (body.length > 1900000) return json({ error: 'too big' }, 413);
      const expect = parseInt(request.headers.get('X-Planner-Version') || '0', 10);
      const now = Date.now();
      // only save if nobody else saved since this device last read it
      const r = expect === 0
        ? await db.prepare('INSERT OR IGNORE INTO files (name, ver, body, updated) VALUES (?, 1, ?, ?)').bind(name, body, now).run()
        : await db.prepare('UPDATE files SET body = ?, ver = ver + 1, updated = ? WHERE name = ? AND ver = ?').bind(body, now, name, expect).run();
      if (!r.meta.changes) return json({ error: 'changed' }, 409);
      return json({ ver: expect + 1 });
    }
    if (request.method === 'DELETE') {
      await db.prepare('DELETE FROM files WHERE name = ?').bind(name).run();
      return json({ ok: true });
    }
    return json({ error: 'method' }, 405);
  }
};
