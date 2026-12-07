/* Planner core: turns the planner's data into flat key/value pairs, stamps every change
   with a clock, and merges two copies field by field (the "option 4" rules).
   Works in the browser (window.PlannerCore) and in Node (module.exports) for tests. */
(function (root) {
  'use strict';
  const SEP = '|';
  const enc = s => encodeURIComponent(String(s));
  const dec = s => decodeURIComponent(s);
  const J = v => JSON.stringify(v);
  const TRASH_DAYS = 30, WIPE_DAYS = 4;
  const wipes = doc => Object.keys(doc.vals).filter(k => k.startsWith('g|wp|') && doc.vals[k] != null).map(k => ({ at: Number(k.slice(5)), key: k, recs: JSON.parse(doc.vals[k]) }));

  /* ---------- Hybrid logical clock ----------
     A stamp is "<13-digit ms>-<4-digit counter>-<device id>", so plain string comparison
     orders stamps. The counter keeps order right even when a device's clock is behind. */
  function makeClock(id) {
    let l = 0, c = 0;
    const pad = (n, w) => String(n).padStart(w, '0');
    return {
      id,
      now() {
        const ms = Date.now();
        if (ms > l) { l = ms; c = 0; } else { c++; }
        return pad(l, 13) + '-' + pad(c, 4) + '-' + id;
      },
      seen(stamp) {
        if (!stamp || stamp === '~') return;
        const ms = parseInt(stamp.slice(0, 13), 10), cc = parseInt(stamp.slice(14, 18), 10);
        if (ms > l) { l = ms; c = cc; } else if (ms === l && cc > c) { c = cc; }
      }
    };
  }
  const dayKey = n => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const stampMs = s => (s ? parseInt(s.slice(0, 13), 10) : 0);

  /* ---------- Flatten ----------
     Records: t = calendar task, a = personal agenda item, i = important date.
     Keys look like  t|<id>|f.n  (a field),  t|<id>|dd|2026-12-02  (a crossed-off day), ...
     Values are strings; a missing key and the value null both mean "not set". */
  const TASK_FIELDS = ['c', 'n', 'd', 't', 'i', 'h', 'g', 'im', 'ps', 'src', 'md', 'rule', 'hol', 'det', 'w', 'u', 'r', 'done', 'at', 'k'];
  function flatTask(x, put) {
    const p = 't' + SEP + x.id + SEP;
    TASK_FIELDS.forEach(f => { if (x[f] != null && x[f] !== '' && !((f === 'g' || f === 'im' || f === 'ps' || f === 'hol') && !x[f]) && !(f === 'done' && !x[f])) put(p + 'f.' + f, J(x[f])); });
    (x.skip || []).forEach(d => put(p + 'sk' + SEP + d, '1'));
    (x.skipW || []).forEach(w => put(p + 'sw' + SEP + w, '1'));
    (x.dd || []).forEach(d => put(p + 'dd' + SEP + d, J((x.da || {})[d] || 1)));
    Object.keys(x.I || {}).forEach(w => (x.I[w] || []).forEach((it, ix) => {
      const q = p + 'I' + SEP + w + SEP + ix + SEP;
      if (it.d) put(q + 'd', J(it.d));
      if (it.dn) put(q + 'dn', J(it.at || 1));
      if (it.fh) put(q + 'fh', J(it.fh));
    }));
    if (x.conf && x.conf.det != null) put(p + 'cf.det', J(x.conf.det));
  }
  function flatAgenda(a, put) {
    const p = 'a' + SEP + a.id + SEP;
    put(p + 'f.n', J(a.n));
    if (a.k) put(p + 'f.k', J(a.k));
    if (a.p != null) put(p + 'f.p', J(a.p));
    if (a.ps) put(p + 'f.ps', '1');
    (a.pl || []).forEach(d => put(p + 'pl' + SEP + d, '1'));
    (a.dd || []).forEach(d => put(p + 'dd' + SEP + d, J((a.da || {})[d] || 1)));
    (a.cats || []).forEach((c, ci) => {
      const q = p + 'c' + SEP + c.id + SEP;
      put(q + 'n', J(c.n));
      if (c.d) put(q + 'd', J(c.d));
      put(q + 'o', J(c.o != null ? c.o : ci));
      const seen = {};
      String(c.t || '').split('\n').forEach((line, li) => {
        if (!line.trim()) return;
        const n = seen[line] = (seen[line] || 0) + 1;
        put(q + 'L' + SEP + enc(line) + SEP + n, J(li + 1));
      });
    });
  }
  function flatImp(m, put) {
    const p = 'i' + SEP + m.id + SEP;
    put(p + 'f.d', J(m.d)); put(p + 'f.n', J(m.n));
    if (m.k) put(p + 'f.k', J(m.k));
  }
  function flatten(state) {
    const out = {};
    const put = (k, v) => { out[k] = v; };
    (state.X || []).forEach(x => flatTask(x, put));
    (state.AG || []).forEach(a => flatAgenda(a, put));
    (state.IM || []).forEach(m => flatImp(m, put));
    Object.keys(state.YN || {}).forEach(y => { if (state.YN[y]) put('y' + SEP + y + SEP + 'f.t', J(state.YN[y])); });
    return out;
  }
  const recOf = k => { const i = k.indexOf(SEP, 2); return k[0] === 'g' ? null : k.slice(0, i); };
  const DEL = '_del';

  /* ---------- Unflatten ---------- */
  function unflatten(doc) {
    const recs = {};
    Object.keys(doc.vals).forEach(k => {
      const v = doc.vals[k];
      if (v == null) return;
      const r = recOf(k);
      if (!r) return;
      (recs[r] = recs[r] || {})[k.slice(r.length + 1)] = v;
    });
    const X = [], AG = [], IM = [], trash = [], YN = {}, delObj = {};
    const WB = wipes(doc), inWipe = new Set();
    WB.forEach(b => b.recs.forEach(r => inWipe.add(r)));
    const P = v => JSON.parse(v);
    Object.keys(recs).forEach(r => {
      const f = recs[r], type = r[0], id = Number(r.slice(2));
      const deleted = f[DEL] === '1';
      let obj;
      if (type === 't') {
        const x = { id };
        TASK_FIELDS.forEach(n => { if (f['f.' + n] != null) x[n] = P(f['f.' + n]); });
        Object.keys(f).forEach(k => {
          const parts = k.split(SEP);
          if (parts[0] === 'sk') (x.skip = x.skip || []).push(parts[1]);
          else if (parts[0] === 'sw') (x.skipW = x.skipW || []).push(Number(parts[1]));
          else if (parts[0] === 'dd') { (x.dd = x.dd || []).push(parts[1]); const at = P(f[k]); if (at > 1) (x.da = x.da || {})[parts[1]] = at; }
          else if (parts[0] === 'I') {
            x.I = x.I || {};
            const arr = x.I[parts[1]] = x.I[parts[1]] || [];
            const ix = Number(parts[2]);
            while (arr.length <= ix) arr.push({ d: null, dn: 0 });
            if (parts[3] === 'd') arr[ix].d = P(f[k]);
            else if (parts[3] === 'fh') arr[ix].fh = P(f[k]);
            else if (parts[3] === 'dn') { arr[ix].dn = 1; const at = P(f[k]); if (at > 1) arr[ix].at = at; }
          }
          else if (k === 'cf.det') x.conf = { det: P(f[k]) };
        });
        if (x.skip) x.skip.sort();
        if (x.dd) x.dd.sort();
        if (!x.c || !x.n) return; // incomplete record (only partial keys arrived)
        obj = x; if (!deleted) X.push(x);
      } else if (type === 'a') {
        const a = { id, n: f['f.n'] != null ? P(f['f.n']) : '', pl: [], dd: [], cats: [] };
        if (f['f.k'] != null) a.k = P(f['f.k']);
        if (f['f.p'] != null) a.p = P(f['f.p']);
        if (f['f.ps'] != null) a.ps = 1;
        const cats = {};
        Object.keys(f).forEach(k => {
          const parts = k.split(SEP);
          if (parts[0] === 'pl') a.pl.push(parts[1]);
          else if (parts[0] === 'dd') { a.dd.push(parts[1]); const at = P(f[k]); if (at > 1) (a.da = a.da || {})[parts[1]] = at; }
          else if (parts[0] === 'c') {
            const c = cats[parts[1]] = cats[parts[1]] || { id: Number(parts[1]), n: '', d: '', lines: [] };
            if (parts[2] === 'n') c.n = P(f[k]);
            else if (parts[2] === 'd') c.d = P(f[k]);
            else if (parts[2] === 'o') c.o = P(f[k]);
            else if (parts[2] === 'L') c.lines.push([P(f[k]), dec(parts[3]), Number(parts[4])]);
          }
        });
        a.pl.sort(); a.dd.sort();
        a.cats = Object.values(cats).filter(c => c.n).sort((p, q) => (p.o - q.o) || (p.id - q.id)).map(c => {
          c.lines.sort((p, q) => (p[0] - q[0]) || (p[1] < q[1] ? -1 : p[1] > q[1] ? 1 : p[2] - q[2]));
          const out = { id: c.id, n: c.n, d: c.d, t: c.lines.map(l => l[1]).join('\n') };
          if (c.o != null) out.o = c.o;
          return out;
        });
        if (!a.n) return;
        obj = a; if (!deleted) AG.push(a);
      } else if (type === 'y') {
        if (!deleted && f['f.t'] != null) YN[id] = P(f['f.t']);
        return;
      } else if (type === 'i') {
        if (f['f.d'] == null || f['f.n'] == null) return;
        const m = { id, d: P(f['f.d']), n: P(f['f.n']) };
        if (f['f.k'] != null) m.k = P(f['f.k']);
        obj = m; if (!deleted) IM.push(m);
      }
      if (deleted && obj) delObj[r] = { type, id, rec: r, name: obj.n, obj };
      if (deleted && obj && inWipe.has(r)) return;   // part of a "delete all tasks": listed with that instead
      if (deleted && obj) {
        const when = stampMs(doc.clk[r + SEP + DEL]);
        if (Date.now() - when < TRASH_DAYS * 864e5) trash.push({ type, id, rec: r, name: obj.n, when, obj });
      }
    });
    // personal agenda order: each item has its own position, so a reorder on one device and
    // a new item on another both survive; the newest move of the same item wins
    AG.sort((p, q) => ((p.p != null ? p.p : 1e15) - (q.p != null ? q.p : 1e15)) || (p.k || 0) - (q.k || 0) || p.id - q.id);
    X.sort((p, q) => (p.k || 0) - (q.k || 0) || p.id - q.id);
    IM.sort((p, q) => p.d.localeCompare(q.d));
    trash.sort((p, q) => q.when - p.when);
    const wiped = WB.filter(b => Date.now() - b.at < WIPE_DAYS * 864e5).map(b => ({ at: b.at, key: b.key, items: b.recs.map(r => delObj[r]).filter(Boolean) })).filter(b => b.items.length);
    return { X, AG, IM, trash, YN, wiped };
  }

  /* ---------- Record local edits ----------
     Compares the current planner data with the stored copy and stamps every key that changed. */
  function newDoc(dev) { return { v: 1, dev, vals: {}, clk: {}, base: '' }; }
  function commit(doc, state, clock) {
    const flat = flatten(state);
    const live = new Set();
    Object.keys(flat).forEach(k => { const r = recOf(k); if (r) live.add(r); });
    let changed = false;
    const set = (k, v) => {
      if (doc.vals[k] === v) return;
      const prev = doc.clk[k] || '', st = clock.now();
      doc.vals[k] = v; doc.clk[k] = st; changed = true;
      // remember which version the details replaced, so a merge can tell an overwrite from a clash
      if (/\|f\.det$/.test(k)) { doc.vals[k + '~p'] = prev; doc.clk[k + '~p'] = st; }
    };
    Object.keys(flat).forEach(k => set(k, flat[k]));
    const known = new Set();
    Object.keys(doc.vals).forEach(k => {
      const r = recOf(k);
      if (!r) return;
      known.add(r);
      if (live.has(r) && !(k in flat) && k !== r + SEP + DEL && !k.endsWith('~p') && doc.vals[k] != null) set(k, null);
    });
    known.forEach(r => {
      const dk = r + SEP + DEL, isDel = doc.vals[dk] === '1';
      if (live.has(r) && isDel) set(dk, null);             // restored
      else if (!live.has(r) && !isDel) set(dk, '1');        // deleted
    });
    return changed;
  }

  /* ---------- Merge two copies ----------
     Every key: the newer stamp wins. Crossed-off copies, list lines and skipped days are
     separate keys, so changes from both devices survive. If the details text of one task was
     changed on two devices without either seeing the other's change, the newer one wins and
     the other is kept in cf.det so the person can pick. base '~' = never flag (backups, tabs). */
  function merge(local, remote, base) {
    const out = { v: 1, dev: local.dev, vals: {}, clk: {}, base: local.base };
    const keys = new Set([...Object.keys(local.vals), ...Object.keys(remote.vals)]);
    const confl = [];
    keys.forEach(k => {
      const lc = local.clk[k] || '', rc = remote.clk[k] || '';
      const win = rc > lc ? remote : local, wc = rc > lc ? rc : lc;
      out.vals[k] = win.vals[k] === undefined ? null : win.vals[k];
      out.clk[k] = wc;
      if (base !== '~' && /\|f\.det$/.test(k) && lc && rc && lc !== rc && local.vals[k] !== remote.vals[k]) {
        const W = rc > lc ? remote : local, losec = rc > lc ? lc : rc;
        const seen = W.vals[k + '~p'] || '';   // the version the newer edit was made on top of
        if (seen >= losec) return;             // it had already seen the older one: a normal overwrite
        const lose = rc > lc ? local.vals[k] : remote.vals[k];
        if (lose != null && lose !== '') confl.push([k.replace(/f\.det$/, 'cf.det'), lose, wc]);
      }
    });
    confl.forEach(([k, v, c]) => {
      if ((out.clk[k] || '') < c) { out.vals[k] = v; out.clk[k] = c; }
    });
    return out;
  }
  const maxStamp = doc => Object.values(doc.clk).reduce((m, c) => (c > m ? c : m), '');
  function sameDoc(a, b) {
    const ka = Object.keys(a.clk), kb = Object.keys(b.clk);
    if (ka.length !== kb.length) return false;
    return ka.every(k => b.clk[k] === a.clk[k] && b.vals[k] === a.vals[k]);
  }
  /* Drop the contents of records deleted more than 30 days ago (the small deleted marker
     stays so an old device can't bring them back). */
  function prune(doc) {
    const old = new Set();
    Object.keys(doc.vals).forEach(k => {
      if (k.endsWith(SEP + DEL) && doc.vals[k] === '1' && Date.now() - stampMs(doc.clk[k]) > TRASH_DAYS * 864e5) old.add(k.slice(0, -DEL.length - 1));
    });
    wipes(doc).forEach(b => { if (Date.now() - b.at > WIPE_DAYS * 864e5) b.recs.forEach(r => old.add(r)); });
    if (!old.size) return false;
    Object.keys(doc.vals).forEach(k => { const r = recOf(k); if (r && old.has(r) && !k.endsWith(SEP + DEL)) { delete doc.vals[k]; delete doc.clk[k]; } });
    return true;
  }

  /* ---------- Encryption (password -> AES-GCM key) ---------- */
  const ITER = 600000;
  const b64 = buf => { let s = ''; const a = new Uint8Array(buf); for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  async function deriveKey(password, saltB64, subtle) {
    subtle = subtle || crypto.subtle;
    const base = await subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
    return subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(saltB64), iterations: ITER }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  const newSalt = () => b64(crypto.getRandomValues(new Uint8Array(16)));
  async function gz(bytes, mode) {
    const cs = mode === 'c' ? new CompressionStream('gzip') : new DecompressionStream('gzip');
    const s = new Blob([bytes]).stream().pipeThrough(cs);
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  async function seal(doc, key, salt) {
    let bytes = new TextEncoder().encode(JSON.stringify({ vals: doc.vals, clk: doc.clk }));
    const z = typeof CompressionStream !== 'undefined';
    if (z) bytes = await gz(bytes, 'c');
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes);
    return JSON.stringify({ app: 'planner', v: 1, kdf: 'PBKDF2-SHA256-' + ITER, salt, z: z ? 1 : 0, iv: b64(iv), ct: b64(ct) });
  }
  async function open(text, key) {
    const f = JSON.parse(text);
    let bytes = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(f.iv) }, key, unb64(f.ct)));
    if (f.z) bytes = await gz(bytes, 'd');
    const d = JSON.parse(new TextDecoder().decode(bytes));
    return { vals: d.vals, clk: d.clk };
  }
  const fileSalt = text => { try { return JSON.parse(text).salt; } catch (e) { return null; } };

  const api = { WIPE_DAYS, makeClock, flatten, unflatten, newDoc, commit, merge, maxStamp, sameDoc, prune, deriveKey, newSalt, seal, open, fileSalt, stampMs, TRASH_DAYS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PlannerCore = api;
})(typeof self !== 'undefined' ? self : this);
