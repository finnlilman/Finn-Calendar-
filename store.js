/* Planner storage + sync.
   - Saves everything on this device (IndexedDB), right after every change.
   - Optional sync: an encrypted file in the hidden app folder of the person's Google Drive.
     Only this app can see that folder, and the file is locked with the sync password. */
(function () {
  'use strict';
  const C = window.PlannerCore, A = () => window.PlannerApp;
  const CFG = window.PLANNER_CONFIG || {};
  const FILE = 'planner-data.enc.json', IDX_FILE = 'planner-index.enc.json';
  const fileName = id => id === 'main' ? FILE : 'planner-cal-' + id + '.enc.json';
  const docKey = id => id === 'main' ? 'doc' : 'doc:' + id;
  const DAY = 864e5, KEEP_DELETED = 4 * DAY;
  const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const LS = {
    get: k => { try { return localStorage.getItem('planner.' + k); } catch (e) { return null; } },
    set: (k, v) => { try { v == null ? localStorage.removeItem('planner.' + k) : localStorage.setItem('planner.' + k, v); } catch (e) {} }
  };

  /* ---------- IndexedDB ---------- */
  let dbp = null;
  function db() {
    if (!dbp) dbp = new Promise((res, rej) => {
      const r = indexedDB.open('planner', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  const MEM = new Map(); let memOnly = false;   // fallback when this browser blocks storage
  async function get(k) { if (memOnly) return MEM.get(k); let d; try { d = await db(); } catch (e) { memOnly = true; return MEM.get(k); } return new Promise((res, rej) => { const q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }
  async function put(k, v) { if (memOnly) { MEM.set(k, v); return; } let d; try { d = await db(); } catch (e) { memOnly = true; MEM.set(k, v); return; } return new Promise((res, rej) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); }
  async function del(k) { if (memOnly) { MEM.delete(k); return; } let d; try { d = await db(); } catch (e) { memOnly = true; MEM.delete(k); return; } return new Promise((res, rej) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').delete(k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); }

  /* ---------- State ---------- */
  const S = {
    doc: null, clock: null, ready: false,
    key: null, salt: null, token: null, tokenExp: 0, fileId: null,
    lastSync: 0, status: 'local', msg: '', syncing: false, again: false, timer: null, saveT: null,
    remoteExists: null, panel: false, step: null, err: '',
    cal: 'main', idx: null, cfAuth: null
  };
  /* Two ways to sync: your own Cloudflare Worker (cf), or Google Drive (needs a Google client id) */
  const cfUrl = () => (LS.get('cfUrl') || '').replace(/\/+$/, '');
  const CF = () => !!cfUrl();
  const configured = () => CF() || !!CFG.googleClientId;
  const tokenOk = () => CF() ? !!S.cfAuth : (S.token && Date.now() < S.tokenExp);
  const place = () => CF() ? 'your Cloudflare sync' : 'Google Drive';
  const unsynced = () => S.doc && C.maxStamp(S.doc) > (S.doc.base || '');
  let bc = null;
  try { bc = new BroadcastChannel('planner'); } catch (e) {}

  /* ---------- Saving on this device ---------- */
  function changed() {
    if (!S.ready) return;
    clearTimeout(S.saveT);
    S.saveT = setTimeout(save, 250);
  }
  async function save() {
    if (!S.ready) return false;
    const ch = C.commit(S.doc, A().state(), S.clock);
    if (ch) {
      const u = C.unflatten(S.doc); A().setTrash(u.trash); A().setWiped && A().setWiped(u.wiped);
      await put(docKey(S.cal), S.doc);
      if (bc) bc.postMessage({ t: 'doc', cal: S.cal });
      soon(4000);
    }
    status();
    return ch;
  }
  // Bring in a copy from elsewhere (cloud, another tab, a backup file) and show it.
  function absorb(other, base) {
    C.commit(S.doc, A().state(), S.clock); // keep anything typed a moment ago
    const before = S.doc;
    S.doc = C.merge(S.doc, other, base);
    S.clock.seen(C.maxStamp(S.doc));
    const diff = !C.sameDoc(before, S.doc);
    if (diff) A().load(C.unflatten(S.doc));
    else A().setTrash(C.unflatten(S.doc).trash);
    return diff;
  }
  /* ---------- Calendars (the list is its own small synced document) ---------- */
  const IK = (id, f) => 'c|' + id + '|' + f;
  function setIdx(id, f, v) { S.idx.vals[IK(id, f)] = v == null ? null : String(v); S.idx.clk[IK(id, f)] = S.clock.now(); }
  function calendars(all) {
    const m = {};
    Object.keys(S.idx.vals).forEach(k => {
      const p = k.split('|'); if (p[0] !== 'c' || S.idx.vals[k] == null) return;
      (m[p[1]] = m[p[1]] || { id: p[1] })[p[2]] = S.idx.vals[k];
    });
    const L = Object.values(m).filter(c => c.n).map(c => ({ id: c.id, name: c.n, ag: c.ag !== '0', nd: c.nd !== '0', hol: c.hol !== '0', k: +c.k || 0, del: c.del ? +c.del : 0, gone: c.gone === '1' }));
    L.sort((a, b) => (a.id === 'main' ? -1 : b.id === 'main' ? 1 : a.k - b.k));
    return all ? L : L.filter(c => !c.del);
  }
  const calOf = id => calendars(true).find(c => c.id === id);
  async function saveIdx() { await put('index', S.idx); if (bc) bc.postMessage({ t: 'idx' }); }
  function applyCal() {
    const c = calOf(S.cal) || { name: 'My calendar', ag: 1, nd: 1 };
    A().setFeatures({ ag: c.ag, nd: c.nd });
    const t = document.getElementById('calname'); if (t) t.textContent = c.name;
    document.title = c.name + ' · Planner';
  }
  async function seedHolidays() {
    const c = calOf(S.cal);
    if (!c || !c.hol || !A().holidays || Object.keys(S.doc.vals).some(k => k.startsWith('t|90000000000'))) return;
    const st = A().state();
    A().load({ X: st.X.concat(A().holidays()), AG: st.AG, IM: st.IM, YN: st.YN, trash: A().trash() });
    await save();
  }
  async function switchCal(id) {
    if (id === S.cal) return;
    clearTimeout(S.saveT); await save();
    S.cal = id; LS.set('cal', id);
    S.doc = (await get(docKey(id))) || C.newDoc(S.doc.dev);
    S.clock.seen(C.maxStamp(S.doc));
    const u = C.unflatten(S.doc);
    applyCal(); A().load(u); A().setWiped && A().setWiped(u.wiped);
    await seedHolidays();
    status(); soon(500);
  }
  async function newCal(name, o) {
    const id = Math.random().toString(36).slice(2, 10);
    setIdx(id, 'n', name); setIdx(id, 'ag', o.ag ? 1 : 0); setIdx(id, 'nd', o.nd ? 1 : 0); setIdx(id, 'hol', o.hol ? 1 : 0); setIdx(id, 'k', Date.now());
    await saveIdx(); await switchCal(id); return id;
  }
  async function renameCal(id, name) { if (!name.trim()) return; setIdx(id, 'n', name.trim()); await saveIdx(); applyCal(); soon(1500); }
  async function deleteCal(id) {
    if (calendars().length < 2) return false;
    setIdx(id, 'del', Date.now()); await saveIdx();
    if (id === S.cal) await switchCal(calendars()[0].id);
    soon(1500); return true;
  }
  async function restoreCal(id) { setIdx(id, 'del', null); await saveIdx(); soon(1500); }
  async function loadDoc(id) { return id === S.cal ? (C.commit(S.doc, A().state(), S.clock), S.doc) : ((await get(docKey(id))) || C.newDoc(S.doc.dev)); }
  // "Delete all tasks": everything except the built-in holidays, restorable for 4 days
  async function wipeCal(id) {
    const doc = await loadDoc(id), u = C.unflatten(doc);
    const keep = u.X.filter(x => x.hol), recs = [...u.X.filter(x => !x.hol).map(x => 't|' + x.id), ...u.AG.map(a => 'a|' + a.id), ...u.IM.map(m => 'i|' + m.id)];
    if (!recs.length) return 0;
    C.commit(doc, { X: keep, AG: [], IM: [], YN: u.YN }, S.clock);
    const k = 'g|wp|' + Date.now(); doc.vals[k] = JSON.stringify(recs); doc.clk[k] = S.clock.now();
    await put(docKey(id), doc);
    if (id === S.cal) { const v = C.unflatten(doc); A().load(v); A().setWiped && A().setWiped(v.wiped); }
    soon(1500); return recs.length;
  }
  async function restoreWipe(id, key) {
    const doc = await loadDoc(id), u = C.unflatten(doc), b = u.wiped.find(w => w.key === key);
    if (!b) return;
    const st = { X: u.X.slice(), AG: u.AG.slice(), IM: u.IM.slice(), YN: u.YN };
    b.items.forEach(r => { (r.type === 't' ? st.X : r.type === 'a' ? st.AG : st.IM).push(r.obj); });
    C.commit(doc, st, S.clock); doc.vals[key] = null; doc.clk[key] = S.clock.now();
    await put(docKey(id), doc);
    if (id === S.cal) { const v = C.unflatten(doc); A().load(v); A().setWiped && A().setWiped(v.wiped); }
    soon(1500);
  }
  async function wipedOf(id) { return C.unflatten(await loadDoc(id)).wiped; }
  // calendars deleted more than 4 days ago: remove their data here and from Drive
  async function purgeCals() {
    for (const c of calendars(true)) {
      if (!c.del || c.gone || Date.now() - c.del < KEEP_DELETED) continue;
      await del(docKey(c.id));
      if (configured() && S.key && tokenOk() && navigator.onLine) {
        try { for (const f of await listFiles(fileName(c.id))) await removeFile(f.id); } catch (e) { continue; }
      }
      setIdx(c.id, 'gone', 1); setIdx(c.id, 'n', null);
      await saveIdx();
    }
  }
  if (bc) bc.onmessage = async e => {
    if (!S.ready || !e.data) return;
    if (e.data.t === 'idx') { const d = await get('index'); if (d) { S.idx = C.merge(S.idx, d, '~'); applyCal(); calMenu(); } return; }
    if (e.data.t !== 'doc' || e.data.cal !== S.cal) return;
    if (A().busy()) { setTimeout(() => bc.onmessage(e), 3000); return; }
    const d = await get(docKey(S.cal));
    if (d) { const keepBase = S.doc.base; absorb(d, '~'); S.doc.base = d.base > keepBase ? d.base : keepBase; await put(docKey(S.cal), S.doc); status(); }
  };

  /* ---------- Google sign-in (redirect, no pop-ups: works in installed apps on phones too) ---------- */
  const redirectUri = () => location.origin + location.pathname;
  async function signIn(silent) {
    await save();
    const st = Math.random().toString(36).slice(2);
    LS.set('oauthState', st);
    if (silent) LS.set('silentAt', String(Date.now()));
    const p = new URLSearchParams({ client_id: CFG.googleClientId, redirect_uri: redirectUri(), response_type: 'token', scope: SCOPE, include_granted_scopes: 'true', state: st });
    if (silent) p.set('prompt', 'none');
    location.href = 'https://accounts.google.com/o/oauth2/v2/auth?' + p.toString();
  }
  async function readRedirect() {
    if (!location.hash || !/access_token=|error=/.test(location.hash)) return;
    const h = new URLSearchParams(location.hash.slice(1));
    history.replaceState(null, '', location.pathname + location.search);
    const st = LS.get('oauthState'); LS.set('oauthState', null);
    if (!st || h.get('state') !== st) return;
    if (h.get('access_token')) {
      S.token = h.get('access_token');
      S.tokenExp = Date.now() + (parseInt(h.get('expires_in') || '3600', 10) - 120) * 1000;
      await put('token', { t: S.token, exp: S.tokenExp });
      LS.set('signedIn', '1');
      if (!S.key) { S.panel = true; }
    } else {
      const e = h.get('error');
      if (h.get('prompt') !== 'none' && !/interaction_required|login_required|consent_required|account_selection_required/.test(e)) S.err = 'Google sign-in didn’t finish (' + e + ').';
      S.status = 'auth';
    }
  }

  /* ---------- Google Drive (hidden app folder only) ---------- */
  async function api(method, url, body, headers) {
    let r;
    try { r = await fetch(url, { method, headers: Object.assign({ Authorization: 'Bearer ' + S.token }, headers || {}), body }); }
    catch (e) { const err = new Error('offline'); err.offline = true; throw err; }
    if (r.status === 401) { S.token = null; S.tokenExp = 0; await del('token'); const err = new Error('auth'); err.auth = true; throw err; }
    if (r.status === 404) { const err = new Error('missing'); err.missing = true; throw err; }
    if (!r.ok) throw new Error('Google Drive said ' + r.status);
    return r;
  }
  async function cfApi(method, path, body, headers) {
    let r;
    try { r = await fetch(cfUrl() + path, { method, headers: Object.assign({ 'X-Planner-Auth': S.cfAuth || '' }, headers || {}), body }); }
    catch (e) { const err = new Error('offline'); err.offline = true; throw err; }
    if (r.status === 401) { const err = new Error('auth'); err.cfauth = true; throw err; }
    if (r.status === 409) { const err = new Error('retry'); err.retry = true; throw err; }
    if (r.status === 404) { const err = new Error('missing'); err.missing = true; throw err; }
    if (!r.ok) throw new Error('Your Cloudflare sync said ' + r.status);
    return r;
  }
  async function cfAuthFor(pw) {   // access code for the Worker, made from the sync password (never the password itself)
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode('planner-cloudflare-access'), iterations: 200000 }, base, 256);
    return [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  const cfCache = {};
  async function listFiles(name) {
    if (CF()) {
      try { const r = await cfApi('GET', '/f/' + name); const t = await r.text(); cfCache[name] = t; return [{ id: name, version: r.headers.get('X-Planner-Version') || '0', modifiedTime: '' }]; }
      catch (e) { if (e.missing) return []; throw e; }
    }
    const q = encodeURIComponent("name='" + name + "' and trashed=false");
    const r = await api('GET', 'https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&pageSize=20&fields=files(id,modifiedTime,version)&q=' + q);
    const f = (await r.json()).files || [];
    f.sort((a, b) => (a.modifiedTime < b.modifiedTime ? 1 : a.modifiedTime > b.modifiedTime ? -1 : a.id < b.id ? -1 : 1));
    if (name === FILE || name === IDX_FILE) S.remoteExists = S.remoteExists || f.length > 0;
    return f;
  }
  const findFile = async () => { S.remoteExists = false; return (await listFiles(FILE)).length > 0 || (await listFiles(IDX_FILE)).length > 0; };
  const getText = async id => CF() ? (cfCache[id] != null ? cfCache[id] : (await cfApi('GET', '/f/' + id)).text()) : (await api('GET', 'https://www.googleapis.com/drive/v3/files/' + id + '?alt=media')).text();
  const removeFile = id => CF() ? cfApi('DELETE', '/f/' + id) : api('DELETE', 'https://www.googleapis.com/drive/v3/files/' + id);
  async function version(fid) {
    const r = await api('GET', 'https://www.googleapis.com/drive/v3/files/' + fid + '?fields=version');
    return String((await r.json()).version);
  }
  async function upload(name, text, ver, fid) {
    if (CF()) { await cfApi('PUT', '/f/' + name, text, { 'Content-Type': 'application/json', 'X-Planner-Version': fid ? String(ver) : '0' }); return; }
    if (fid) {
      // another device saved in the meantime: start over so nothing it sent gets overwritten
      if (ver != null && (await version(fid)) !== ver) { const e = new Error('retry'); e.retry = true; throw e; }
      await api('PATCH', 'https://www.googleapis.com/upload/drive/v3/files/' + fid + '?uploadType=media', text, { 'Content-Type': 'application/json' });
      return;
    }
    const b = 'plannerboundary' + Math.random().toString(36).slice(2);
    const body = '--' + b + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify({ name, parents: ['appDataFolder'] }) +
      '\r\n--' + b + '\r\nContent-Type: application/json\r\n\r\n' + text + '\r\n--' + b + '--';
    await api('POST', 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', body, { 'Content-Type': 'multipart/related; boundary=' + b });
  }

  /* ---------- Sync ---------- */
  function soon(ms) { clearTimeout(S.timer); S.timer = setTimeout(sync, ms); }
  async function sync(all) {
    clearTimeout(S.timer);
    if (!S.ready || !configured() || !S.key || !tokenOk()) { status(); return false; }
    if (!navigator.onLine) { S.status = 'offline'; status(); return false; }
    if (A().busy()) { soon(5000); return false; }   // wait until typing/dragging/editing is finished
    if (S.syncing) { S.again = true; return false; }
    S.syncing = true; S.status = 'syncing'; status();
    let ok = false;
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          await save();
          if (await syncFile(IDX_FILE, null) === false) break;
          if (await syncFile(fileName(S.cal), S.cal) === false) break;
          if (all) for (const c of calendars()) if (c.id !== S.cal && await syncFile(fileName(c.id), c.id) === false) break;
          await purgeCals();
          S.lastSync = Date.now(); LS.set('lastSync', String(S.lastSync));
          S.status = 'ok'; S.err = ''; ok = true; break;
        } catch (e) {
          if (e.retry && attempt < 4) { await new Promise(r => setTimeout(r, 300 + Math.random() * 900)); continue; }
          if (e.cfauth) { S.cfAuth = null; await del('cfAuth'); await lockedOut('Your Cloudflare sync no longer accepts this password. Enter your current sync password.'); break; }
          S.status = e.auth ? 'auth' : e.offline ? 'offline' : 'error';
          if (!e.auth && !e.offline) S.err = e.retry ? 'Another device kept saving at the same moment. It will try again shortly.' : String(e.message || e);
          break;
        }
      }
    } finally {
      S.syncing = false;
      status();
      if (S.again) { S.again = false; soon(1500); }
    }
    return ok;
  }
  async function lockedOut(msg) { S.key = null; await del('key'); S.status = 'password'; S.err = msg; S.panel = true; return false; }
  // one encrypted file: the calendar list (cal = null) or one calendar
  async function syncFile(name, cal) {
    const cur = cal === S.cal;
    let doc = cal == null ? S.idx : cur ? S.doc : ((await get(docKey(cal))) || C.newDoc(S.doc.dev));
    const files = await listFiles(name);
    const main = files[0], ver = main ? String(main.version) : null;
    let remote = null;
    const merged = new Set();
    for (const f of files) {              // normally one file; two only if two devices created it at the same moment
      const text = await getText(f.id);
      if (C.fileSalt(text) !== S.salt) {
        if (f === main) return lockedOut('Your sync password was changed on another device. Enter the current one.');
        continue;
      }
      let d;
      try { d = await C.open(text, S.key); }
      catch (e) { if (f === main) return lockedOut('Your sync password no longer unlocks the file. Enter the current one.'); continue; }
      if (cur && A().busy()) { S.again = true; return false; }
      if (f === main) remote = d;
      if (cur) { absorb(d, S.doc.base || ''); doc = S.doc; }
      else { doc = C.merge(doc, d, doc.base || ''); S.clock.seen(C.maxStamp(doc)); }
      merged.add(f.id);
    }
    C.prune(doc);
    if (!remote || !C.sameDoc(remote, doc) || files.length > 1) await upload(name, await C.seal(doc, S.key, S.salt), ver, main && main.id);
    for (const f of files.slice(1)) if (merged.has(f.id)) { try { await removeFile(f.id); } catch (e) {} }
    doc.base = C.maxStamp(doc);
    if (cal == null) { S.idx = doc; await saveIdx(); applyCal(); calMenu(); if (!calOf(S.cal) || calOf(S.cal).del) { const c = calendars()[0]; if (c) await switchCal(c.id); } }
    else { await put(docKey(cal), doc); if (cur) { S.doc = doc; if (bc) bc.postMessage({ t: 'doc', cal }); } }
    return true;
  }

  /* ---------- Sync password ---------- */
  async function unlock(pw) {
    S.err = '';
    if (CF()) { S.cfAuth = await cfAuthFor(pw); try { await cfApi('GET', '/files'); } catch (e) { S.cfAuth = null; S.err = e.cfauth ? 'That password didn’t unlock your synced planner. Try again.' : 'Couldn’t reach your Cloudflare sync. Check the link and your connection.'; return false; } await put('cfAuth', S.cfAuth); }
    let files = await listFiles(FILE);
    if (!files.length) files = await listFiles(IDX_FILE);
    if (!files.length) { S.remoteExists = false; return createPw(pw, pw); }
    const text = await getText(files[0].id);
    const salt = C.fileSalt(text);
    const key = await C.deriveKey(pw, salt);
    try { await C.open(text, key); } catch (e) { S.err = 'That password didn’t unlock your synced planner. Try again.'; return false; }
    S.key = key; S.salt = salt; await put('key', key); await put('salt', salt);
    await sync(true); return true;
  }
  async function createPw(pw, pw2) {
    S.err = '';
    if (pw.length < 8) { S.err = 'Use at least 8 characters.'; return false; }
    if (pw !== pw2) { S.err = 'The two passwords don’t match.'; return false; }
    if (CF() && !S.cfAuth) { S.cfAuth = await cfAuthFor(pw); try { await cfApi('GET', '/files'); } catch (e) { S.cfAuth = null; S.err = e.cfauth ? 'This Cloudflare sync is already set up with a different password. Enter that one instead.' : 'Couldn’t reach your Cloudflare sync. Check the link and your connection.'; return false; } await put('cfAuth', S.cfAuth); }
    if ((await findFile())) { S.err = 'A synced planner already exists. Enter its password instead.'; return false; }
    const salt = C.newSalt();
    const key = await C.deriveKey(pw, salt);
    S.key = key; S.salt = salt; await put('key', key); await put('salt', salt);
    await sync(); return true;
  }
  async function turnOff() {
    S.key = S.salt = S.token = S.cfAuth = null; S.tokenExp = 0; S.remoteExists = null;
    await Promise.all(['key', 'salt', 'token', 'fileId', 'cfAuth'].map(del));
    LS.set('signedIn', null); LS.set('cfUrl', null);
    S.status = 'local'; S.err = ''; status();
  }

  /* ---------- Backup file ---------- */
  async function exportBackup() {
    await save();
    const cals = {};
    for (const c of calendars()) { const d = c.id === S.cal ? S.doc : await get(docKey(c.id)); if (d) cals[c.id] = { vals: d.vals, clk: d.clk }; }
    const blob = new Blob([JSON.stringify({ app: 'planner-backup', v: 2, exported: new Date().toISOString(), index: { vals: S.idx.vals, clk: S.idx.clk }, cals })], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    const d = new Date();
    a.download = 'planner-backup-' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  async function importBackup(file) {
    try {
      const d = JSON.parse(await file.text());
      if (d.app !== 'planner-backup') throw new Error('bad');
      if (d.v >= 2 && d.index && d.cals) {
        S.idx = C.merge(S.idx, d.index, '~'); S.clock.seen(C.maxStamp(S.idx)); await saveIdx();
        for (const id of Object.keys(d.cals)) {
          if (id === S.cal) absorb(d.cals[id], '~');
          else { const cur = (await get(docKey(id))) || C.newDoc(S.doc.dev); await put(docKey(id), C.merge(cur, d.cals[id], '~')); }
        }
        await put(docKey(S.cal), S.doc); applyCal(); calMenu();
        A().toast('Backup added: ' + Object.keys(d.cals).length + ' calendar' + (Object.keys(d.cals).length > 1 ? 's' : '') + '. Anything missing was brought back.');
      } else {
        if (!d.vals || !d.clk) throw new Error('bad');
        absorb({ vals: d.vals, clk: d.clk }, '~');
        await put(docKey(S.cal), S.doc);
        A().toast('Backup added to this calendar. Anything missing was brought back.');
      }
      if (bc) bc.postMessage({ t: 'doc', cal: S.cal });
      soon(1000);
    } catch (e) { A().toast('That file isn’t a planner backup.'); }
  }

  /* ---------- Status button + panel ---------- */
  const ago = t => { const m = Math.round((Date.now() - t) / 6e4); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.floor(m / 60) + 'h ago' : Math.floor(m / 1440) + 'd ago'; };
  function label() {
    if (!configured()) return ['cloud-off', 'Saved on this device · sync off', ''];
    if (!CF() && !LS.get('signedIn') && !S.key) return ['cloud-off', 'Sync off', ''];
    if (!S.key) return ['lock', 'Sync paused · password needed', 'warn'];
    if (S.status === 'syncing') return ['refresh', 'Syncing…', ''];
    if (!navigator.onLine || S.status === 'offline') return ['cloud-off', 'Offline · saved on this device', ''];
    if (!tokenOk() || S.status === 'auth') return ['alert-triangle', 'Sync paused · tap to reconnect', 'warn'];
    if (S.status === 'error') return ['alert-triangle', 'Sync problem · tap for details', 'warn'];
    if (S.lastSync) return ['cloud-check', 'Synced ' + ago(S.lastSync), ''];
    return ['cloud', 'Sync on', ''];
  }
  function status() {
    const b = $('syncb'); if (!b) return;
    const [ic, tx, cls] = label();
    b.innerHTML = '<i class="ti ti-' + ic + '" aria-hidden="true"></i> ' + esc(tx);
    b.classList.toggle('warn', cls === 'warn');
    if (S.panel) panel();
  }
  function panel() {
    const p = $('syncp'); if (!p) return;
    p.style.display = S.panel ? 'block' : 'none';
    if (!S.panel) return;
    const keepFocus = document.activeElement && p.contains(document.activeElement) && document.activeElement.tagName === 'INPUT';
    if (keepFocus) return; // don't wipe a password being typed
    let h = '<div style="display:flex;align-items:center;gap:8px"><span class="hd" style="flex:1"><i class="ti ti-cloud" aria-hidden="true"></i> Sync &amp; backup</span><span class="ib" role="button" tabindex="0" data-sp="close" aria-label="Close"><i class="ti ti-x" aria-hidden="true"></i></span></div>';
    h += '<div class="pl">Your planner is saved on this device and works offline.</div>';
    if (!configured()) {
      h += '<div class="pl">Keep your phone, Chromebook and laptop the same. Your planner is locked with your sync password before it leaves this device, then stored in your own Cloudflare sync.</div>';
      h += '<div class="pl"><b style="font-weight:500;color:var(--text-primary)">Paste your Cloudflare sync link</b> (it ends in <code>.workers.dev</code>).</div>';
      h += '<div class="sprow"><input id="cfurl" type="url" inputmode="url" autocomplete="off" placeholder="https://planner-sync.yourname.workers.dev" aria-label="Cloudflare sync link"><button class="pri" data-sp="cfconnect">Connect</button></div>';
    } else if (CF() && !S.key && S.remoteExists === null) {
      h += '<div class="pl">Checking your Cloudflare sync…</div>'; checkRemote();
    } else if (!CF() && !S.key && !(tokenOk() || LS.get('signedIn'))) {
      h += '<div class="pl">Sync keeps your phone, Chromebook and laptop the same. Your planner is locked with a password before it leaves this device, then stored in a hidden folder in your Google Drive that only this app can see.</div>';
      h += '<div class="sprow"><button class="pri" data-sp="signin"><i class="ti ti-key" aria-hidden="true"></i> Sign in with Google</button></div>';
    } else if (!CF() && !S.key && !tokenOk()) {
      h += '<div class="pl">Reconnect to Google to continue setting up sync.</div><div class="sprow"><button class="pri" data-sp="signin"><i class="ti ti-key" aria-hidden="true"></i> Reconnect</button></div>';
    } else if (!S.key) {
      if (S.remoteExists === null) { h += '<div class="pl">Checking ' + place() + '…</div>'; checkRemote(); }
      else if (S.remoteExists) {
        h += '<div class="pl"><b style="font-weight:500;color:var(--text-primary)">Enter your sync password</b> to bring in the planner from your other devices. Anything already on this device is kept and combined with it.</div>';
        h += '<div class="sprow"><input type="password" id="spw" autocomplete="current-password" aria-label="Sync password" placeholder="Sync password"><button class="pri" data-sp="unlock">Unlock</button></div>';
      } else {
        h += '<div class="pl"><b style="font-weight:500;color:var(--text-primary)">Choose a sync password</b> (at least 8 characters). You’ll enter it once on each device.</div>';
        h += '<div class="sprow"><input type="password" id="spw" autocomplete="new-password" aria-label="New sync password" placeholder="Sync password"><input type="password" id="spw2" autocomplete="new-password" aria-label="Repeat sync password" placeholder="Repeat it"><button class="pri" data-sp="create">Turn on sync</button></div>';
        h += '<div class="cf" style="margin-top:6px"><b style="font-weight:500">Write this password down.</b> If it’s forgotten, the synced copy can’t be opened by anyone, including you. The copy on each device still works, and you can save a backup file below.</div>';
      }
    } else {
      const [, tx] = label();
      h += '<div class="pl">' + esc(tx) + (unsynced() && S.status !== 'syncing' ? ' · some changes are waiting to sync' : '') + '</div>';
      h += '<div class="sprow">' + (tokenOk() ? '<button data-sp="now"><i class="ti ti-refresh" aria-hidden="true"></i> Sync now</button>' : '<button class="pri" data-sp="signin"><i class="ti ti-key" aria-hidden="true"></i> Reconnect</button>') + '<button data-sp="off"><i class="ti ti-logout" aria-hidden="true"></i> Turn off sync on this device</button></div>';
    }
    if (S.err) h += '<div class="cf" role="alert">' + esc(S.err) + '</div>';
    h += '<div class="th">Backup file</div><div class="sprow"><button data-sp="export"><i class="ti ti-download" aria-hidden="true"></i> Save a backup of all calendars</button><button data-sp="import"><i class="ti ti-upload" aria-hidden="true"></i> Add from a backup file</button><input type="file" id="spfile" accept="application/json,.json" style="display:none"></div>';
    h += '<div class="sub">The backup file isn’t password-protected, so keep it somewhere private.</div>';
    const tr = A().trash();
    h += '<div class="th">Recently deleted (' + tr.length + ')</div>';
    h += tr.length ? tr.map((r, i) => '<div class="it"><span style="flex:1">' + esc(r.name) + ' <span class="sub">· ' + (r.type === 't' ? 'Task' : r.type === 'a' ? 'Personal agenda' : 'Important date') + ' · deleted ' + ago(r.when) + '</span></span><button data-sp="restore" data-i="' + i + '"><i class="ti ti-restore" aria-hidden="true"></i> Restore</button></div>').join('') + '<div class="sub" style="margin-top:4px">Kept for 30 days, on every synced device.</div>'
      : '<div class="sub" style="padding:4px 0">Nothing deleted in the last 30 days.</div>';
    p.innerHTML = h;
  }
  async function checkRemote() {
    if (CF()) {
      try { const r = await fetch(cfUrl() + '/'); const j = await r.json(); if (j.app !== 'planner-sync') throw 0; S.remoteExists = !!j.hasData; }
      catch (e) { S.remoteExists = null; S.err = 'Couldn’t reach your Cloudflare sync. Check the link and your connection.'; }
      panel(); return;
    }
    try { await findFile(); } catch (e) { S.remoteExists = null; S.err = e.auth ? '' : 'Couldn’t reach Google Drive. Check your connection.'; if (e.auth) S.status = 'auth'; }
    panel();
  }
  function bindUI() {
    $('syncb').addEventListener('click', () => {
      if (!CF() && S.key && configured() && !tokenOk() && navigator.onLine) { signIn(false); return; }
      S.panel = !S.panel; S.err = S.err || ''; panel();
      if (S.panel) $('syncp').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    $('syncp').addEventListener('click', async e => {
      const b = e.target.closest('[data-sp]'); if (!b) return;
      const a = b.dataset.sp;
      if (a === 'close') { S.panel = false; panel(); }
      else if (a === 'signin') signIn(false);
      else if (a === 'cfconnect') {
        let u = ($('cfurl').value || '').trim().replace(/\/+$/, '');
        if (u && !/^https?:\/\//.test(u)) u = 'https://' + u;
        b.disabled = true; b.textContent = 'Checking…';
        try { const r = await fetch(u + '/'); const j = await r.json(); if (j.app !== 'planner-sync') throw 0; LS.set('cfUrl', u); S.remoteExists = !!j.hasData; S.err = ''; }
        catch (e) { S.err = j0(u); }
        document.activeElement && document.activeElement.blur && document.activeElement.blur();
        status(); panel();
      }
      else if (a === 'now') { S.err = ''; await sync(); }
      else if (a === 'off') { if (confirmOff(b)) await turnOff(); }
      else if (a === 'export') exportBackup();
      else if (a === 'import') $('spfile').click();
      else if (a === 'restore') { const r = A().trash()[+b.dataset.i]; if (r) A().restore(r); setTimeout(panel, 400); }
      else if (a === 'unlock' || a === 'create') {
        const pw = $('spw').value, pw2 = $('spw2') ? $('spw2').value : pw;
        b.disabled = true; b.textContent = 'Working…';
        const ok = a === 'unlock' ? await unlock(pw) : await createPw(pw, pw2);
        if (ok) A().toast(a === 'unlock' ? 'Sync is on. Your devices are combined.' : 'Sync is on. Do the same on your other devices.');
        document.activeElement && document.activeElement.blur && document.activeElement.blur();
        panel();
      }
    });
    $('syncp').addEventListener('keydown', e => {
      if (e.key === 'Enter' && e.target.id === 'cfurl') { const b = $('syncp').querySelector('[data-sp="cfconnect"]'); if (b) b.click(); }
      if (e.key === 'Enter' && e.target.matches('#spw,#spw2')) { const b = $('syncp').querySelector('[data-sp="unlock"],[data-sp="create"]'); if (b) b.click(); }
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.ib')) { e.preventDefault(); e.target.click(); }
    });
    $('syncp').addEventListener('change', e => { if (e.target.id === 'spfile' && e.target.files[0]) importBackup(e.target.files[0]).then(panel); });
  }
  const j0 = u => !u ? 'Paste the link first.' : 'That link didn’t answer like a planner sync. Check that it’s your Worker’s link and that it was deployed with the planner code and a D1 database named DB.';
  let offArm = 0;
  function confirmOff(b) {
    if (Date.now() - offArm < 6000) return true;
    offArm = Date.now();
    b.innerHTML = 'Tap again to turn off. Your planner stays on this device.';
    return false;
  }

  /* ---------- Start ---------- */
  async function init() {
    bindUI(); bindCalUI();
    let main = null, idx = null;
    try { main = await get('doc'); idx = await get('index'); } catch (e) {}
    const dev = main ? main.dev : Math.random().toString(36).slice(2, 8);
    S.clock = C.makeClock(dev + Math.random().toString(36).slice(2, 4));
    S.idx = idx || C.newDoc(dev); S.clock.seen(C.maxStamp(S.idx));
    if (!S.idx.vals[IK('main', 'n')] && !S.idx.vals[IK('main', 'gone')]) {   // the first calendar (also: planners made before calendars existed)
      setIdx('main', 'n', 'My calendar'); setIdx('main', 'ag', 1); setIdx('main', 'nd', 1); setIdx('main', 'hol', 1); setIdx('main', 'k', 0);
      await saveIdx();
    }
    const want = LS.get('cal'), live = calendars();
    S.cal = live.some(c => c.id === want) ? want : (live[0] ? live[0].id : 'main');
    let doc = null;
    try { doc = await get(docKey(S.cal)); } catch (e) {}
    S.doc = doc || C.newDoc(dev);
    S.clock.seen(C.maxStamp(S.doc));
    S.lastSync = parseInt(LS.get('lastSync') || '0', 10);
    try {
      S.key = (await get('key')) || null; S.salt = (await get('salt')) || null; S.cfAuth = (await get('cfAuth')) || null;
      const t = await get('token'); if (t && t.exp > Date.now()) { S.token = t.t; S.tokenExp = t.exp; }
    } catch (e) {}
    applyCal();
    const u = C.unflatten(S.doc); A().load(u); A().setWiped && A().setWiped(u.wiped);
    S.ready = true;
    if (!doc && S.cal === 'main' && typeof window.PLANNER_DEMO === 'function') { A().load(window.PLANNER_DEMO()); await save(); }
    await seedHolidays();   // fixed ids, so two devices doing this end up with the same ones
    await readRedirect();
    if (!doc) { try { await put(docKey(S.cal), S.doc); } catch (e) { memOnly = true; } }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    status(); if (S.panel) panel(); calMenu();
    await purgeCals();
    if (!CF() && configured() && S.key && !tokenOk() && navigator.onLine && LS.get('signedIn') &&
        Date.now() - parseInt(LS.get('silentAt') || '0', 10) > 10 * 60e3) { signIn(true); return; }
    sync();
    setInterval(() => { if (!document.hidden) sync(); else status(); }, 60e3);
    window.addEventListener('online', () => sync());
    window.addEventListener('offline', () => { S.status = 'offline'; status(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { save().then(() => { if (tokenOk() && S.key) sync(); }); } else sync(); });
    window.addEventListener('pagehide', () => { C.commit(S.doc, A().state(), S.clock); put(docKey(S.cal), S.doc); });
  }

  /* ---------- Calendar menu, New calendar and Delete data windows ---------- */
  let menuOpen = false, renaming = null, modal = null, delOpen = new Set(), delAsk = null;
  const syncReady = () => configured() && S.key;
  function calMenu() {
    const m = $('calmenu'); if (!m || !S.idx) return;
    const b = $('calbtn'); if (b) b.setAttribute('aria-expanded', menuOpen);
    m.style.display = menuOpen ? 'block' : 'none';
    if (!menuOpen) return;
    const L = calendars();
    m.innerHTML = `<div class="cmi" role="menuitem" tabindex="0" data-cm="save"><i class="ti ti-cloud-check" aria-hidden="true"></i> Save all calendars to Drive</div>
<div class="cmi" role="menuitem" tabindex="0" data-cm="new"><i class="ti ti-plus" aria-hidden="true"></i> New calendar</div>
<div class="cmi" role="menuitem" tabindex="0" data-cm="del"><i class="ti ti-trash" aria-hidden="true"></i> Delete data</div>
<div class="cmh">Your calendars</div>` + L.map(c => renaming === c.id
      ? `<div class="cml"><input id="cmren" value="${esc(c.name)}" aria-label="New name for ${esc(c.name)}"><span class="ib" role="button" tabindex="0" data-cm="rsave" aria-label="Save name"><i class="ti ti-check" aria-hidden="true"></i></span></div>`
      : `<div class="cml${c.id === S.cal ? ' on' : ''}"><span class="cmn" role="menuitem" tabindex="0" data-cm="go" data-id="${c.id}">${c.id === S.cal ? '<i class="ti ti-check" aria-hidden="true"></i>' : '<span class="cmsp"></span>'}${esc(c.name)}</span><span class="ib" role="button" tabindex="0" data-cm="ren" data-id="${c.id}" aria-label="Rename ${esc(c.name)}" title="Rename"><i class="ti ti-edit" aria-hidden="true"></i></span></div>`).join('') +
      `<div class="sub" style="padding:4px 8px 2px">${syncReady() ? 'Calendars on this device and in your Google Drive.' : 'Calendars on this device. Turn on sync to keep them in your Google Drive too.'}</div>`;
    if (renaming) { const i = $('cmren'); if (i) { i.focus(); i.select(); } }
  }
  function openModal(kind) { modal = kind; menuOpen = false; calMenu(); drawModal(); }
  function closeModal() { modal = null; delAsk = null; $('modal').style.display = 'none'; }
  async function drawModal() {
    const w = $('modal'), box = $('modalbox');
    if (!modal) { w.style.display = 'none'; return; }
    w.style.display = 'flex';
    if (modal === 'new') {
      box.innerHTML = `<div class="mdh"><span class="hd">New calendar</span><span class="ib" role="button" tabindex="0" data-md="x" aria-label="Close"><i class="ti ti-x" aria-hidden="true"></i></span></div>
<label class="fl" for="ncname">Name</label><input id="ncname" style="width:100%" placeholder="For example: School, Work, Family">
<div class="ncopts"><label><input type="checkbox" id="ncag" checked> <span class="sw" style="background:#FBEAF0;border:0.5px solid #72243E;margin:0"></span> Personal agenda</label>
<label><input type="checkbox" id="ncnd" checked> <span class="sw" style="background:#F4C0D1;border:0.5px solid #4B1528;margin:0"></span> Need to do</label>
<label><input type="checkbox" id="nchol" checked> <span class="sw" style="background:#FFE566;border:0.5px solid #3D3200;margin:0"></span> US holidays</label></div>
<div class="sub">Personal agenda and Need to do can't be changed after the calendar is made. Unticked ones are left out of this calendar completely.</div>
<div class="cmsg" id="ncmsg"></div><div class="sprow"><button class="pri" data-md="create">Create calendar</button><button data-md="x">Cancel</button></div>`;
      setTimeout(() => $('ncname') && $('ncname').focus(), 0);
    } else if (modal === 'del') {
      const L = calendars(), gone = calendars(true).filter(c => c.del && !c.gone && Date.now() - c.del < KEEP_DELETED);
      let h = `<div class="mdh"><span class="hd">Delete data</span><span class="ib" role="button" tabindex="0" data-md="x" aria-label="Close"><i class="ti ti-x" aria-hidden="true"></i></span></div><div class="sub" style="margin-bottom:6px">Anything deleted here can be restored for 4 days.</div>`;
      for (const c of L) {
        const op = delOpen.has(c.id), wp = op ? await wipedOf(c.id) : [];
        h += `<div class="dlc"><div class="dlh" role="button" tabindex="0" data-md="tog" data-id="${c.id}" aria-expanded="${op}"><i class="ti ti-chevron-${op ? 'down' : 'right'}" aria-hidden="true"></i> ${esc(c.name)}${c.id === S.cal ? ' <span class="sub">· open now</span>' : ''}</div>`;
        if (op) {
          h += `<div class="dlb">`;
          if (delAsk && delAsk.id === c.id) h += `<div class="cf">${delAsk.what === 'tasks' ? `<b style="font-weight:500">Delete every task in “${esc(c.name)}”?</b> Holidays and year notes stay.` : `<b style="font-weight:500">Delete the calendar “${esc(c.name)}”?</b> Its tasks go with it.`} You can restore it here for 4 days.<br><button class="dang" data-md="yes">Yes, delete</button> <button data-md="no">Cancel</button></div>`;
          else h += `<div class="sprow"><button data-md="ask" data-w="tasks" data-id="${c.id}"><i class="ti ti-trash" aria-hidden="true"></i> Delete all tasks</button>${L.length > 1 ? `<button class="dang" data-md="ask" data-w="cal" data-id="${c.id}"><i class="ti ti-trash" aria-hidden="true"></i> Delete calendar</button>` : '<span class="sub">Your only calendar can’t be deleted.</span>'}</div>`;
          h += wp.map(b => `<div class="it"><span style="flex:1">${b.items.length} task${b.items.length > 1 ? 's' : ''} deleted ${ago(b.at)} <span class="sub">· restorable for ${Math.max(1, Math.ceil((b.at + KEEP_DELETED - Date.now()) / DAY))} more day${Math.ceil((b.at + KEEP_DELETED - Date.now()) / DAY) > 1 ? 's' : ''}</span></span><button data-md="unwipe" data-id="${c.id}" data-k="${b.key}"><i class="ti ti-restore" aria-hidden="true"></i> Restore</button></div>`).join('');
          h += `</div>`;
        }
        h += `</div>`;
      }
      if (gone.length) h += `<div class="th">Deleted calendars</div>` + gone.map(c => `<div class="it"><span style="flex:1">${esc(c.name)} <span class="sub">· restorable for ${Math.max(1, Math.ceil((c.del + KEEP_DELETED - Date.now()) / DAY))} more day(s)</span></span><button data-md="uncal" data-id="${c.id}"><i class="ti ti-restore" aria-hidden="true"></i> Restore</button></div>`).join('');
      box.innerHTML = h;
    }
  }
  function bindCalUI() {
    document.addEventListener('click', e => { if (menuOpen && e.target.isConnected && !e.target.closest('#calmenu,#calbtn')) { menuOpen = false; renaming = null; calMenu(); } });
    $('calbtn').addEventListener('click', () => { menuOpen = !menuOpen; renaming = null; calMenu(); });
    $('calmenu').addEventListener('click', async e => {
      const b = e.target.closest('[data-cm]'); if (!b) return;
      const a = b.dataset.cm;
      if (a === 'new') openModal('new');
      else if (a === 'del') openModal('del');
      else if (a === 'go') { menuOpen = false; calMenu(); await switchCal(b.dataset.id); }
      else if (a === 'ren') { renaming = b.dataset.id; calMenu(); }
      else if (a === 'rsave') { const id = renaming; renaming = null; await renameCal(id, $('cmren').value); calMenu(); }
      else if (a === 'save') {
        menuOpen = false; calMenu();
        if (!syncReady()) { A().toast('Sync isn’t on yet, so everything is saved on this device only. Open Sync at the top to connect it.'); S.panel = true; panel(); return; }
        if (!tokenOk()) { if (CF()) { S.panel = true; panel(); } else signIn(false); return; }
        A().toast('Saving all calendars…');
        const ok = await sync(true);
        A().toast(ok ? 'All ' + calendars().length + ' calendars are saved to ' + (CF() ? 'your Cloudflare sync' : 'Drive') + '.' : 'Couldn’t finish saving to Drive. ' + (S.err || 'Check your connection and try again.'));
      }
    });
    $('calmenu').addEventListener('keydown', async e => {
      if (e.target.id === 'cmren') { if (e.key === 'Enter') { const id = renaming; renaming = null; await renameCal(id, e.target.value); calMenu(); } else if (e.key === 'Escape') { renaming = null; calMenu(); } return; }
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-cm]')) { e.preventDefault(); e.target.click(); }
    });
    $('modal').addEventListener('click', async e => {
      if (e.target.id === 'modal') { closeModal(); return; }
      const b = e.target.closest('[data-md]'); if (!b) return;
      const a = b.dataset.md;
      if (a === 'x') closeModal();
      else if (a === 'create') {
        const n = $('ncname').value.trim();
        if (!n) { $('ncmsg').textContent = 'Give the calendar a name first'; $('ncname').focus(); return; }
        const o = { ag: $('ncag').checked, nd: $('ncnd').checked, hol: $('nchol').checked };
        closeModal(); await newCal(n, o); A().toast('Made “' + n + '” and switched to it.');
      }
      else if (a === 'tog') { const id = b.dataset.id; delOpen.has(id) ? delOpen.delete(id) : delOpen.add(id); delAsk = null; drawModal(); }
      else if (a === 'ask') { delAsk = { id: b.dataset.id, what: b.dataset.w }; drawModal(); }
      else if (a === 'no') { delAsk = null; drawModal(); }
      else if (a === 'yes') {
        const { id, what } = delAsk; delAsk = null; const name = (calOf(id) || {}).name;
        if (what === 'tasks') { const n = await wipeCal(id); A().toast(n ? 'Deleted ' + n + ' task' + (n > 1 ? 's' : '') + ' from “' + name + '”. Restorable for 4 days in Delete data.' : 'There were no tasks to delete.'); }
        else { await deleteCal(id); delOpen.delete(id); A().toast('Deleted the calendar “' + name + '”. Restorable for 4 days in Delete data.'); }
        drawModal(); calMenu();
      }
      else if (a === 'unwipe') { await restoreWipe(b.dataset.id, b.dataset.k); A().toast('Tasks restored.'); drawModal(); }
      else if (a === 'uncal') { await restoreCal(b.dataset.id); A().toast('Calendar restored.'); drawModal(); calMenu(); }
    });
    $('modal').addEventListener('keydown', e => {
      if (e.key === 'Escape') closeModal();
      if (e.key === 'Enter' && e.target.id === 'ncname') { const c = $('modalbox').querySelector('[data-md="create"]'); if (c) c.click(); }
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.ib,.dlh')) { e.preventDefault(); e.target.click(); }
    });
  }

  window.PlannerStore = { changed, sync, save, _S: S, _saveIdx: saveIdx, _signIn: signIn, switchCal, newCal, renameCal, deleteCal, restoreCal, wipeCal, restoreWipe, calendars };
  init();
})();
