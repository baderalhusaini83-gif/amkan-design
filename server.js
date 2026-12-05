// Amkan design & pricing — company server.
// No outside packages: needs Node.js 18 or newer. Serves the program from ./public and keeps
// users, projects and settings in ./data. Every permission is checked here, not only in the page.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = +process.env.PORT || 8080;
const HOST = process.env.HOST || '127.0.0.1'; // put Caddy/nginx with HTTPS in front; set HOST=0.0.0.0 only on a private network
const ROOT = __dirname;
const PUB = path.join(ROOT, 'public');
const DATA = path.join(ROOT, 'data');
const PROJ = path.join(DATA, 'projects');
const FILES = path.join(DATA, 'files'); // project attachments: data/files/<project>/<id> + index.json
fs.mkdirSync(PROJ, { recursive: true }); fs.mkdirSync(FILES, { recursive: true });

// ---------- tiny JSON store (atomic writes) ----------
const fileOf = n => path.join(DATA, n);
function readJSON(f, d) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return d; } }
function writeJSON(f, v) { const t = f + '.' + process.pid + '.tmp'; fs.writeFileSync(t, JSON.stringify(v)); fs.renameSync(t, f); }
const safeId = id => /^[A-Za-z0-9_.-]{1,80}$/.test(id) ? id : null;
const users = () => readJSON(fileOf('users.json'), []);
const saveUsers = u => writeJSON(fileOf('users.json'), u);

// ---------- roles (same table as the page) ----------
const ALL_P = Object.fromEntries(['editContract', 'newProject', 'deleteProject', 'seeAll', 'setStatus', 'finalDesign', 'fileNo', 'history', 'importExport', 'attach', 'design', 'editAll', 'convert', 'printShapes', 'prices', 'cost', 'quote', 'discount', 'm2Low', 'payments', 'store', 'po', 'poCost', 'poApprove', 'vendors', 'settings', 'rules', 'backup', 'users'].map(k => [k, 1]));
const ROLE_P = {
  admin: ALL_P,
  design: { newProject: 1, seeAll: 1, setStatus: 1, finalDesign: 1, fileNo: 1, history: 1, attach: 1, design: 1, editAll: 1, editContract: 1, convert: 1, printShapes: 1, store: 1 }, // the design department corrects the drawing after the site measurement, even after the contract (every change is flagged with the old and new value)
  sales: { newProject: 1, setStatus: 1, history: 1, attach: 1, design: 1, convert: 1, printShapes: 1, prices: 1, quote: 1, discount: 1, payments: 1, importExport: 1 },
  store: { seeAll: 1, history: 1, attach: 1, printShapes: 1, store: 1, po: 1, poCost: 1, vendors: 1, cost: 1 }, // purchasing: purchase costs only, no sale prices
  tech: { seeAll: 1, history: 1, attach: 1, printShapes: 1, store: 1 }, // technicians, execution, maintenance: drawings and cutting lists, no money
  acct: { seeAll: 1, history: 1, prices: 1, quote: 1, payments: 1 }, // accounting: prices and payments, no drawing
  viewer: { seeAll: 1, history: 1, printShapes: 1 } // read only
};
const permsOf = u => Object.assign({}, ROLE_P[u.role] || ROLE_P.sales, u.perms || {});
const can = (u, p) => u.role === 'admin' || !!permsOf(u)[p];
const pub = u => ({ id: u.id, name: u.name, username: u.username, role: u.role, perms: u.perms || {} });

// ---------- passwords & sessions ----------
function hashPw(pw, salt) { return crypto.scryptSync(String(pw), salt, 64).toString('base64'); }
function checkPw(u, pw) { const h = Buffer.from(hashPw(pw, u.salt), 'base64'), s = Buffer.from(u.hash || '', 'base64'); return h.length === s.length && crypto.timingSafeEqual(h, s); }
const SESS_F = fileOf('sessions.json');
const sessions = readJSON(SESS_F, {});
const TTL = 12 * 3600 * 1000;
function newSession(uid) { const t = crypto.randomBytes(32).toString('hex'); sessions[t] = { uid, exp: Date.now() + TTL }; writeJSON(SESS_F, sessions); return t; }
function userOf(req) {
  const m = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization || ''); if (!m) return null;
  const s = sessions[m[1]]; if (!s || s.exp < Date.now()) { if (s) { delete sessions[m[1]]; writeJSON(SESS_F, sessions); } return null; }
  return users().find(u => u.id === s.uid) || null;
}
const locks = {}; const LOCK_MS = 2 * 60 * 1000; // a lock lives 2 minutes after the last heartbeat (closed tab, sleeping laptop)
const lockOf = id => { const l = locks[id]; if (l && Date.now() - l.t > LOCK_MS) { delete locks[id]; return null; } return l || null; };
// ---------- single sign-on with the company sales system (Django on the same domain) ----------
// Set DJANGO_SSO=http://127.0.0.1:8000/amkan/ and AMKAN_KEY=<shared secret>. The browser's Django cookie reaches
// /design/ because both sit on the same host; we pass it to Django, which says who is signed in.
const DJ = (process.env.DJANGO_SSO || '').replace(/\/?$/, '/'), DJ_ON = DJ.length > 1, DJ_KEY = process.env.AMKAN_KEY || '';
const SSO_ONLY = process.env.SSO_ONLY === '1'; // no local PIN logins (except the first-time setup)
const DJ_ROLE = { admin: 'admin', manager: 'admin', design: 'design', designer: 'design', sales: 'sales', store: 'store', purchasing: 'store', tech: 'tech', acct: 'acct', viewer: 'viewer' };
async function djCall(req, p, o = {}) {
  if (!DJ_ON) return null;
  const c = new AbortController(), t = setTimeout(() => c.abort(), o.timeout || 6000);
  try { const r = await fetch(DJ + p, { method: o.method || 'GET', signal: c.signal, headers: Object.assign({ Cookie: req.headers.cookie || '', 'X-Amkan-Key': DJ_KEY, Accept: 'application/json' }, o.body ? { 'Content-Type': 'application/json' } : {}), body: o.body ? JSON.stringify(o.body) : undefined });
    return { status: r.status, json: r.status < 500 ? await r.json().catch(() => null) : null }; } catch (e) { return { status: 502, json: null }; } finally { clearTimeout(t); }
}
// send a project's line to the sales system and record the result on the project file (re-read, so a save made meanwhile is kept)
// the project's glass types (approval groups + the glass of each item): the sales system adds them to «خيارات بنود الزجاج» for the glass staff
const glassNames = p => { const out = [], seen = new Set(), add = n => { n = String(n || '').replace(/\s+/g, ' ').trim(); if (n && !seen.has(n.toLowerCase())) { seen.add(n.toLowerCase()); out.push(n.slice(0, 255)); } };
  ((p && p.gApp && Array.isArray(p.gApp.groups)) ? p.gApp.groups : []).forEach(g => add(g && (g.name || g.glass)));
  ((p && Array.isArray(p.items)) ? p.items : []).forEach(it => it && !it.del && add(it.glass)); return out.slice(0, 40); };
// the project's designer between the two programs: what the execution department picked here goes there once (designerSent = the pick's time);
// the one on the measurement request there comes back here when nothing new is waiting to go
const djUserOf = id => { const u = users().find(x => x.id === id); return u && /^dj:\d+$/.test(u.ext || '') ? +u.ext.slice(3) : null; };
const designerOut = p => p.designer && p.designer.t && p.designer.t !== p.designerSent && djUserOf(p.designer.id) ? { dj: djUserOf(p.designer.id) } : p.noDesigner && p.noDesigner.t && p.noDesigner.t !== p.designerSent ? { none: 1 } : null;
function designerIn(cur, d) { if (!d) return false;
  if (d.dj) { if (cur.designer && (cur.designer.dj === d.dj || djUserOf(cur.designer.id) === d.dj)) return false; const u = users().find(x => x.ext === 'dj:' + d.dj), t = Date.now();
    cur.designer = { id: u ? u.id : null, name: d.name || (u && (u.name || u.username)) || '', dj: d.dj, by: 'نظام المبيعات', t }; delete cur.noDesigner; cur.designerSent = t; return true; }
  if (d.none && !cur.noDesigner) { const t = Date.now(); cur.noDesigner = { by: 'نظام المبيعات', t }; delete cur.designer; cur.designerSent = t; return true; } return false; }
// «كتب الإضافات والتعديلات / القطع المتوقفة»: a copy goes to the sales system (shown with the design project on the customer's page)
const lettersOut = p => (Array.isArray(p.letters) ? p.letters : []).slice(-60).map(L => ({ id: L.id, no: L.no, type: L.type, aud: L.aud, to: Array.isArray(L.to) ? L.to.join('، ') : L.to, subject: L.subject, body: L.body, amt: L.amt, by: L.by, t: L.t,
  rows: (L.rows || []).filter(r => r && r.on).map(r => ({ num: r.num, name: r.name, size: r.size, qty: r.qty, what: r.what, when: r.when })) }));
function djLink(req, me, p) {
  const dOut = designerOut(p), dT = dOut ? (p.designer || p.noDesigner).t : null;
  const v = p.djV || 0, body = { designer: dOut, letters: lettersOut(p), project_id: p.id, title: p.name || ('المشروع ' + (p.number || '')), customer_id: p.dj.customer_id, contract_id: p.dj.contract_id || null, sales_project_id: p.dj.sales_project_id || null, old_contract_id: p.dj.old_contract_id || null, status: p.status || '', url: '/design/#p=' + p.id, v, number: p.number || '', paci: p.paci || '', address: p.address || '', glass: glassNames(p),
    // the glass difference charged at the glass approval: an addendum on the contract there (only for who sees prices)
    // drawing changes approved after the contract («اعتمد التعديل كملحق»): each one is an addendum there
    changes: can(me, 'prices') && p.contract && Array.isArray(p.contract.revs) ? p.contract.revs.filter(r => r && r.key && r.amt != null).map(r => ({ key: String(r.key), amt: +r.amt || 0, why: String(r.why || '').slice(0, 300), by: String(r.by || '').slice(0, 80), from: r.from, to: r.to })) : null,
    glass_diff: can(me, 'prices') && p.gApp && p.gApp.charge && p.contract ? { amt: +p.gApp.charge.amt || 0, lines: (p.gApp.charge.lines || []).slice(0, 30), confirm: p.gApp.charge.confirm || null, refund: p.gApp.charge.refund || null } : null, total: can(me, 'prices') && p.contract && p.contract.net != null ? p.contract.net : null,
    // the priced quote and the contract: the sales system makes its quotation / draft contract from them (only for who prices and quotes)
    qs: can(me, 'prices') && can(me, 'quote') && p.qs ? { sub: p.qs.sub, net: p.qs.net, lines: p.qs.lines, date: p.qs.date || '', valid: p.qs.valid || 7 } : null, contract: can(me, 'prices') && p.contract && p.contract.net != null ? { net: p.contract.net } : null,
    // who the owner shared the drawing with (sales-system accounts): the sales system gives them this customer and project there too
    shared: (Array.isArray(p.shared) ? p.shared : []).map(x => { const uu = users().find(z => z.id === x.id); return uu && /^dj:\d+$/.test(uu.ext || '') ? { id: +uu.ext.slice(3), level: x.level } : null; }).filter(Boolean) };
  return djCall(req, 'projects/link/', { method: 'POST', body }).then(r => {
    const ok = !!r && (r.status === 200 || r.status === 409); // 409 = the sales system already has a newer version
    const cur = readJSON(projFile(p.id), null); if (!cur || (cur.djV || 0) !== v) return; // a newer send owns the result
    if (ok && r.status === 200) { if (dT) cur.designerSent = dT; else if (r.json) designerIn(cur, r.json.designer); }
    cur.djSync = ok ? Object.assign({ ok: 1, t: Date.now(), v }, r.json && r.json.reference_number ? { q: r.json.reference_number } : {}, r.json && r.json.contract_number ? { c: r.json.contract_number } : {}, r.json && r.json.glass_addendum ? { g: r.json.glass_addendum } : {}, r.json && r.json.glass ? { gs: r.json.glass } : {}) : { ok: 0, t: Date.now(), v, err: r ? ((r.json && r.json.error) || ('HTTP ' + r.status)) : 'sso off' };
    writeJSON(projFile(p.id), cur);
  }).catch(() => {});
}
function ssoUser(d) { // find or create the local user that mirrors a Django account; role follows Django, extra perms stay local
  const all = users(), ext = 'dj:' + d.id; let u = all.find(x => x.ext === ext) || all.find(x => !x.ext && x.username === String(d.username));
  const role = DJ_ROLE[String(d.role || '').toLowerCase()] || (d.is_superuser ? 'admin' : 'sales');
  if (!u) { u = { id: 'u' + Date.now().toString(36) + crypto.randomBytes(2).toString('hex'), perms: {} }; all.push(u); }
  Object.assign(u, { ext, username: String(d.username), name: d.name || d.username, role, sso: 1, perms: d.perms && typeof d.perms === 'object' ? d.perms : (u.perms || {}),
    djShared: d.shared_projects && typeof d.shared_projects === 'object' ? d.shared_projects : (u.djShared || {}) }); /* djShared: design projects shared with him from the sales system (or mirrored from here) */ saveUsers(all); return u; // department and permissions come from the sales system's «صلاحيات التصميم» page
}
const fails = {}; // failed logins per address and per user name (a 4-digit PIN needs this lock)
const pinOk = v => /^\d{4}$/.test(String(v || ''));
// 5 wrong PINs lock that user name; an address needs 30 (a whole office shares one internet address, so one person's typos must not lock everyone out)
function tooMany(k) { const f = fails[k]; return f && f.n >= (k.startsWith('u:') ? 5 : 30) && Date.now() - f.t < 10 * 60 * 1000; }
function failed(ip) { const f = fails[ip] = fails[ip] && Date.now() - fails[ip].t < 10 * 60 * 1000 ? fails[ip] : { n: 0, t: Date.now() }; f.n++; }

// attachment folder operations, the same on this browser and on the company server: new folder, rename, move, delete folder
function attApply(list, op, who) {
  const clean = s => String(s || '').split('/').map(x => x.trim().replace(/[\\:*?"<>|]/g, '')).filter(x => x && x !== '.' && x !== '..').join('/').slice(0, 200);
  const under = (f, p) => (f.folder || '') === p || (f.folder || '').startsWith(p + '/');
  let gone = [];
  if (op.op === 'mkdir') { const p = clean(op.path); if (p && !list.some(f => under(f, p))) list.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), dir: 1, name: '', folder: p, size: 0, type: '', by: who || '', t: Date.now() }); }
  else if (op.op === 'rename') { const f = list.find(x => x.id === op.id && !x.dir), n = String(op.name || '').replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 200); if (f && n) f.name = n; }
  else if (op.op === 'move') { const p = clean(op.folder); list.forEach(f => { if ((op.ids || []).includes(f.id) && !f.dir) f.folder = p; }); }
  else if (op.op === 'renameDir') { const a = clean(op.from), b = clean(op.to); if (a && b && a !== b && !b.startsWith(a + '/')) list.forEach(f => { if (under(f, a)) f.folder = b + (f.folder || '').slice(a.length); }); }
  else if (op.op === 'rmdir') { const p = clean(op.path); if (p) { gone = list.filter(f => under(f, p)).map(f => f.id); list = list.filter(f => !under(f, p)); } }
  // drop a folder marker once real files sit in that folder
  list = list.filter(m => !m.dir || !list.some(f => !f.dir && under(f, m.folder)) || (gone.push(m.id), false));
  return { list, gone };
}

// ---------- projects ----------
const projFile = id => path.join(PROJ, id + '.json');
// projects are kept parsed in memory and read again only when their file changed (mtime/size) — thousands of projects stay fast
const PCACHE = new Map();
function projEntries() { const out = [];
  for (const f of fs.readdirSync(PROJ)) { if (!f.endsWith('.json')) continue; const fp = path.join(PROJ, f), id = f.slice(0, -5); let st; try { st = fs.statSync(fp); } catch (e) { continue; }
    let c = PCACHE.get(id); if (!c || c.m !== st.mtimeMs || c.n !== st.size) { const p = readJSON(fp, null); if (!p) continue; c = { m: st.mtimeMs, n: st.size, p }; PCACHE.set(id, c); } out.push(c); }
  if (PCACHE.size > out.length) { const live = new Set(out.map(c => c.p.id)); for (const k of PCACHE.keys()) if (!live.has(k)) PCACHE.delete(k); }
  return out; }
const ARCH = path.join(DATA, 'archive'); try { fs.mkdirSync(ARCH, { recursive: true }); } catch (e) {}
const ARCH_IDX = path.join(ARCH, '_index.json'); let ARCH_MEM = null;
const archNorm = t => String(t || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[ً-ْـ]/g, '').replace(/\s+/g, ' ').trim();
const archEntry = p => { const o = p.iwOwner || {}; return { id: p.id, src: String(p.iwSrc || ''), no: String(p.number || ''), name: String(p.name || ''), client: String(p.client || ''), phone: String(p.phone || p.mobile || ''),
  ox: o.ext || '', on: o.name || '', t: p.date || '', n: (p.items || []).length, k: archNorm([p.number, p.name, p.client, p.phone, p.mobile, p.address, o.name].join(' ')) }; };
function archIndex() { if (!ARCH_MEM) ARCH_MEM = readJSON(ARCH_IDX, []); return ARCH_MEM; }
function archSave(idx) { ARCH_MEM = idx; writeJSON(ARCH_IDX, idx); }
function allProjects() { return projEntries().map(c => JSON.parse(JSON.stringify(c.p))); }
const owns = (u, p) => !p.owner || p.owner === u.id;
const shareOf = (u, p) => (Array.isArray(p.shared) ? p.shared : []).find(x => x.id === u.id) // colleagues the owner shared the project with
  || (u.djShared && u.djShared[p.id] ? { id: u.id, name: u.name, level: u.djShared[p.id] === 'view' ? 'view' : 'edit', fromSales: 1 } : undefined); // … or shared with him from the sales system's project page
const sees = (u, p) => owns(u, p) || can(u, 'seeAll') || !!shareOf(u, p);
const limited = (u, p) => !owns(u, p) && !can(u, 'editAll') && u.role !== 'admin' && (shareOf(u, p) || {}).level === 'sales' && !!p.salesBase; // sales colleague after the design: fittings only
const edits = (u, p) => owns(u, p) || can(u, 'editAll') || (shareOf(u, p) || {}).level === 'edit' || limited(u, p);
let ENG = null; try { ENG = require(path.join(PUB, 'engine.js')); } catch (e) { console.error('engine.js not loaded: limited editing is not checked on the server'); }
const MONEY = ['saved', 'payments', 'discount', 'discAmt', 'winDisc', 'moneyLog', 'qs']; // qs: the priced quote kept for the sales system
const ACTIVE = ['عقد', 'قياسات الفني', 'التصميم', 'الاعتماد', 'التنفيذ النهائي', 'التسليم', 'تصميم نهائي', 'قيد التنفيذ', 'منتهي'];
// the project's stages follow its measurement request in the sales system (older names → the new ones)
const ST_OLD = { 'تصميم نهائي': 'الاعتماد', 'قيد التنفيذ': 'التنفيذ النهائي', 'منتهي': 'التسليم' };
const MR_ST = c => ['pending', 'needs_modification', 'assigned_technician', 'measurements_taken', 'files_uploaded', 'deferred'].includes(c) ? 'قياسات الفني'
  : ['sent_to_design', 'design_in_progress'].includes(c) ? 'التصميم' : ['design_completed', 'pending_sales_approval', 'pending_customer_files', 'rejected_by_sales'].includes(c) ? 'الاعتماد'
  : ['delivery', 'completed'].includes(c) ? 'التسليم' : c && c !== 'cancelled' ? 'التنفيذ النهائي' : '';
function stFollow(p, mr) { // a contract project takes its measurement request's stage; returns true when it changed
  if (!mr || !mr.code || !ACTIVE.includes(p.status)) return false; const st = MR_ST(mr.code); if (!st || st === p.status) return false;
  p.status = st; p.stT = Object.assign({}, p.stT || {}, { [st]: Date.now() }); p.stBy = 'طلب القياس ' + (mr.ref || ''); return true; }
// price settings: who has neither «prices» nor «cost» gets the settings without any cost or selling price in them
const seesMoney = u => can(u, 'prices') || can(u, 'cost');
const MONEY_KEYS = ['sale', 'pushAcc', 'priceTables', 'skyPr', 'decoRate', 'areaSale', 'erpBasis', 'erpLink', 'plise'], MONEY_PFX = /^(acc|cwp|glass|jumbo|khfp|part|pc|erpn):/;
const isMoneyKey = k => MONEY_KEYS.includes(k) || MONEY_PFX.test(k);
function noMoney(o) { const c = {}; for (const k in o) if (!isMoneyKey(k)) c[k] = o[k];
  const zero = a => Array.isArray(a) ? a.map(x => x && typeof x === 'object' ? Object.assign({}, x, { price: 0 }) : x) : a;
  if (c.extras) c.extras = zero(c.extras); if (c.customGlasses) c.customGlasses = zero(c.customGlasses); if (c.customProfiles) c.customProfiles = zero(c.customProfiles);
  if (c.pe) { c.pe = JSON.parse(JSON.stringify(c.pe)); for (const k in c.pe) if (c.pe[k]) delete c.pe[k].price; }
  if (c.khf) { c.khf = Object.assign({}, c.khf); delete c.khf.prices; }
  return c; }
function keepMoney(b, old) { b = Object.assign({}, b || {}); for (const k in old) if (isMoneyKey(k)) b[k] = old[k];
  const byId = (a, o) => Array.isArray(a) ? a.map(x => { const y = (o || []).find(z => z && x && (z.id || z.name) === (x.id || x.name)); return y && x && typeof x === 'object' ? Object.assign({}, x, { price: y.price }) : x; }) : a;
  for (const k of ['extras', 'customGlasses', 'customProfiles']) if (b[k]) b[k] = byId(b[k], old[k]);
  if (b.pe && old.pe) for (const k in b.pe) if (old.pe[k] && 'price' in old.pe[k]) b.pe[k] = Object.assign({}, b.pe[k], { price: old.pe[k].price });
  if (b.khf && old.khf && old.khf.prices) b.khf = Object.assign({}, b.khf, { prices: old.khf.prices });
  return b; }
// non-price users get no money: the signed contract's sale rules and price terms are stripped (the server keeps its own copy on save)
function forUser(u, p) { if (can(u, 'prices')) return p; const c = Object.assign({}, p); for (const k of MONEY) delete c[k]; if (c.contract) { c.contract = Object.assign({}, c.contract, { net: null }); delete c.contract.saleRules; delete c.contract.money; } if (c.contractChg) c.contractChg = Object.assign({}, c.contractChg, { net: null }); return c; }

// ---------- http helpers ----------
function send(res, code, obj) { const b = JSON.stringify(obj); res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(b); }
// issued purchase orders are an append-only log: nobody can delete or change one; a new order for goods already ordered is a re-order / extra order,
// it needs a reason and stays "pending" until someone with poApprove approves it. Names and times are set here, not by the page.
function issMerge(me, p, old, nw) {
  const approver = can(me, 'poApprove'), who = me.name || me.username, ids = new Set(old.map(r => r.id));
  const out = old.map(o => { const n = nw.find(x => x && x.id === o.id);
    if (n && o.st === 'pend' && approver && (n.st === 'ok' || n.st === 'rej')) { const note = String((n.ap && n.ap.note) || '').slice(0, 500); if (n.st === 'rej' && note.trim().length < 3) return o; return Object.assign({}, o, { st: n.st, ap: { by: who, t: Date.now(), note } }); }
    return o; });
  // the same part is matched by its item code + colour (not by the screen's line key, which a crafted request could rename to dodge the duplicate check)
  // glass is matched per pane size too (all panes of one glass type share a code); orders are compared only with orders of the same kind
  // (the paint shop order lists the same profiles as the aluminium order, and is not a re-order of it)
  const idOf = (l, sup) => (String(l.code || '').trim() || String(l.k)) + '|' + String(l.col || '').trim() + (sup === 'الزجاج' ? '|' + String(l.name || '').trim() : '');
  const prev = (l, sup) => out.filter(r => r.st !== 'rej' && String(r.sup || '') === String(sup || '')).reduce((a, r) => a + (r.lines || []).filter(x => idOf(x, sup) === idOf(l, sup)).reduce((b, x) => b + (+x.q || 0), 0), 0);
  for (const n of nw) {
    if (!n || !n.id || ids.has(n.id)) continue; ids.add(n.id);
    const lines = (Array.isArray(n.lines) ? n.lines : []).filter(l => l && l.k && +l.q > 0).map(l => ({ k: String(l.k), code: String(l.code || ''), name: String(l.name || ''), unit: String(l.unit || ''), col: String(l.col || ''), q: +l.q, need: l.need != null && isFinite(+l.need) ? +l.need : undefined, price: +l.price || 0, khf: l.khf ? 1 : 0, wt: +l.wt || 0, area: +l.area || 0 }));
    if (!lines.length) continue;
    const sup = String(n.sup || ''), kind = n.kind === 're' ? 're' : lines.some(l => prev(l, sup) > 0 || l.need === undefined || l.q > Math.max(0, l.need - prev(l, sup)) + 1e-6) ? 'add' : 'first' /* a first order must carry the drawing's need and stay within it */, reason = String(n.reason || '').trim().slice(0, 1000);
    if (kind !== 'first' && reason.length < 8) return { error: 'طلب مكرر: لازم تكتب السبب' };
    const t = Date.now(), rec = { id: String(n.id).slice(0, 40), no: `${String(p.number || p.id || '')}-${out.length + 1}` /* the full project number: the last 4 digits repeat between projects */, t, by: who, byId: me.id, sup: String(n.sup || ''), col: String(n.col || ''), mode: String(n.mode || ''), kind, st: kind === 'first' || approver ? 'ok' : 'pend', lines };
    if (kind !== 'first') { rec.rtype = String(n.rtype || '').slice(0, 100); rec.reason = reason; if (approver) rec.ap = { by: who, t, self: 1 }; }
    out.push(rec);
  }
  return out;
}
function body(req) {
  return new Promise((ok, bad) => { let n = 0; const ch = []; req.on('data', d => { n += d.length; if (n > 100 * 1024 * 1024) { const e = new Error('الملف كبير — الحد 100 ميغا'); e.code = 413; bad(e); req.removeAllListeners('data'); req.on('data', () => {}); } else ch.push(d); }); req.on('end', () => { try { ok(ch.length ? JSON.parse(Buffer.concat(ch).toString('utf8')) : {}); } catch (e) { bad(new Error('bad json')); } }); });
}
const TYPES = { '.wasm': 'application/wasm', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.css': 'text/css' };
function serveStatic(req, res) {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  const f = path.join(PUB, path.normalize(p).replace(/^(\.\.[/\\])+/, ''));
  if (!f.startsWith(PUB)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); return res.end('not found'); } res.writeHead(200, Object.assign({ 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' }, /\.(html|json|js)$/.test(f) ? { 'Cache-Control': 'no-cache' } : {})); res.end(d); }); // the page and its data are checked with the server every time, so an update is seen without clearing the cache
}

// ---------- API ----------
async function apiRoute(req, res, route) {
  let m0;
  const ip = req.headers['x-forwarded-for'] ? String(req.headers['x-forwarded-for']).split(',')[0].trim() : req.socket.remoteAddress;
  if (route === 'ping') return send(res, 200, { amkan: 1, setup: users().length === 0, sso: DJ_ON ? 1 : 0, ssoOnly: SSO_ONLY ? 1 : 0 });

  if (route === 'setup' && req.method === 'POST') {
    if (users().length) return send(res, 403, { error: 'الإعداد الأول خلص' });
    const b = await body(req); if (!b.username || !pinOk(b.password)) return send(res, 400, { error: 'اكتب اسم مستخدم وكلمة سر 4 أرقام' });
    const salt = crypto.randomBytes(16).toString('hex');
    saveUsers([{ id: 'u' + Date.now().toString(36), name: b.name || b.username, username: String(b.username), role: 'admin', perms: {}, salt, hash: hashPw(b.password, salt) }]);
    return send(res, 200, { ok: 1 });
  }
  if (route === 'sso') { // the page asks: am I already signed in to the sales system?
    if (!DJ_ON) return send(res, 404, { error: 'sso off' });
    const r = await djCall(req, 'me/'); if (!r || r.status !== 200 || !r.json || !r.json.id || r.json.is_active === false) return send(res, 401, { error: 'سجل دخول بنظام المبيعات', login: process.env.DJANGO_LOGIN || '/accounts/login/?next=/design/' });
    const u = ssoUser(r.json), t = newSession(u.id); sessions[t].sso = 1; sessions[t].chk = Date.now(); writeJSON(SESS_F, sessions); return send(res, 200, { token: t, user: pub(u), sso: 1 });
  }
  if (route === 'login' && req.method === 'POST' && SSO_ONLY) return send(res, 403, { error: 'الدخول من نظام المبيعات', login: process.env.DJANGO_LOGIN || '/accounts/login/?next=/design/' });
  if (route === 'login' && req.method === 'POST') {
    const b = await body(req), uk = 'u:' + String(b.username || '').toLowerCase();
    if (tooMany(ip) || tooMany(uk)) return send(res, 429, { error: 'محاولات كثيرة، جرب بعد 10 دقايق' }); const u = users().find(x => x.username === b.username);
    if (!u || !checkPw(u, b.password)) { failed(ip); failed(uk); return send(res, 401, { error: 'اسم المستخدم أو كلمة السر غلط' }); }
    delete fails[ip]; delete fails[uk]; return send(res, 200, { token: newSession(u.id), user: pub(u) });
  }

  const me = userOf(req);
  if (!me) return send(res, 401, { error: 'سجل دخول من جديد' });
  { const tk = (req.headers.authorization || '').slice(7), ss = sessions[tk]; // signed out of / disabled in the sales system → out here too (checked every 5 minutes)
    if (ss && ss.sso && Date.now() - (ss.chk || 0) > 5 * 60 * 1000) { const r = await djCall(req, 'me/');
      if (r && r.status !== 502 && (r.status !== 200 || !r.json || r.json.is_active === false || 'dj:' + r.json.id !== me.ext)) { delete sessions[tk]; writeJSON(SESS_F, sessions); return send(res, 401, { error: 'سجل دخول من جديد' }); }
      if (r && r.status === 200 && r.json) ssoUser(r.json); ss.chk = Date.now(); } } // a change made on the sales system's permissions page reaches here within 5 minutes
  // customers and contracts from the sales system — Django applies its own permissions to the forwarded cookie
  if (route === 'dj/mrs' && req.method === 'GET') { // each project's measurement request and its designer (sales system), for the project list
    if (!DJ_ON) return send(res, 200, { mrs: {} }); const ids = (new URL(req.url, 'http://x').searchParams.get('ids') || '').split(',').filter(x => /^[\w-]{1,64}$/.test(x)).slice(0, 300);
    if (!ids.length) return send(res, 200, { mrs: {} }); const r = await djCall(req, 'projects/mrs/?ids=' + encodeURIComponent(ids.join(',')), { timeout: 15000 });
    const j = (r && r.status === 200 && r.json) || { mrs: {} }, st = {};
    for (const pid in j.mrs || {}) { const f = projFile(safeId(pid) || '_'), p = readJSON(f, null); if (p && sees(me, p) && stFollow(p, j.mrs[pid])) { writeJSON(f, p); st[pid] = { status: p.status, stT: p.stT }; } }
    j.st = st; return send(res, 200, j); }
  if (route === 'pdf' && req.method === 'POST') { // «طباعة / PDF»: the print page → a real PDF made by the sales system (Chromium), sent back as base64
    if (!DJ_ON) return send(res, 409, { error: 'نظام المبيعات مو مربوط' });
    const b = await body(req); const html = String(b.html || ''); if (html.length < 50 || html.length > 15000000) return send(res, 400, { error: 'صفحة الطباعة فاضية أو كبيرة' });
    const r = await djCall(req, 'pdf/', { method: 'POST', timeout: 120000, body: Object.assign({ html, name: String(b.name || '').slice(0, 200) }, b.kind === 'quote' && b.project_id ? { kind: 'quote', project_id: String(b.project_id).slice(0, 64) } : {}) });
    return send(res, r ? r.status : 502, (r && r.json) || { error: 'نظام المبيعات ما رد' }); }
  if (route === 'dj/customers' && req.method === 'GET') { const q = new URL(req.url, 'http://x').searchParams.get('q') || ''; const r = await djCall(req, 'customers/?q=' + encodeURIComponent(q)); return send(res, r ? r.status : 404, r ? r.json || { error: 'نظام المبيعات ما رد' } : { error: 'sso off' }); }
  m0 = /^dj\/customers\/([^/]+)$/.exec(route);
  if (m0 && req.method === 'GET') { const r = await djCall(req, 'customers/' + encodeURIComponent(m0[1]) + '/'); return send(res, r ? r.status : 404, r ? r.json || { error: 'نظام المبيعات ما رد' } : { error: 'sso off' }); }

  if (route === 'logout') { const t = (req.headers.authorization || '').slice(7); delete sessions[t]; writeJSON(SESS_F, sessions); return send(res, 200, { ok: 1 }); }
  // ---------- «أرشيف iWinDoor»: the old projects, kept apart (never in the project list, so the list stays light) ----------
  // each salesman sees his own (by his sales-system account, even before his first login here); the manager and «يشوف كل المشاريع» see all
  if (route === 'archive' && req.method === 'GET') {
    const u = new URL(req.url, 'http://x').searchParams, q = archNorm(u.get('q') || ''), all = can(me, 'seeAll') || me.role === 'admin', mine = all ? null : me.ext || ('id:' + me.id);
    const idx = archIndex(), vis = all ? idx : idx.filter(e => e.ox === mine);
    const hit = (q ? vis.filter(e => e.k.includes(q)) : vis.slice()).sort((x, y) => String(y.t).localeCompare(String(x.t))); // newest first
    const off = Math.max(0, Math.min(hit.length, +u.get('off') || 0)); return send(res, 200, { total: vis.length, found: hit.length, off, rows: hit.slice(off, off + 80).map(e => ({ id: e.id, no: e.no, name: e.name, client: e.client, phone: e.phone, owner: /^المدير/.test(e.on) ? 'المدير' : e.on, t: e.t, n: e.n })) }); }
  if (route === 'archive/import' && req.method === 'POST') { // the manager loads an iWinDoor backup (converted in his browser): batches of projects
    if (me.role !== 'admin') return send(res, 403, { error: 'للمدير بس' });
    const b = await body(req), list = Array.isArray(b.projects) ? b.projects.slice(0, 300) : []; let n = 0, same = 0; const idx = archIndex(), have = new Set(idx.map(e => e.src));
    for (const p of list) { if (!p || !Array.isArray(p.items) || !p.items.length) continue; const src = String(p.iwSrc || '').slice(0, 120); if (src && have.has(src)) { same++; continue; }
      const id = 'a' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex'); p.id = id; writeJSON(path.join(ARCH, id + '.json'), p); have.add(src);
      idx.push(archEntry(p)); n++; }
    archSave(idx); return send(res, 200, { ok: 1, added: n, same, total: idx.length }); }
  { const am = /^archive\/([\w-]+)\/open$/.exec(route); if (am && req.method === 'POST') { // take it out of the archive into the project list, to work on it
    const id = safeId(am[1]), idx = archIndex(), e = id && idx.find(x => x.id === id); if (!e) return send(res, 404, { error: 'مو موجود بالأرشيف' });
    const all = can(me, 'seeAll') || me.role === 'admin'; if (!all && e.ox !== (me.ext || ('id:' + me.id))) return send(res, 403, { error: 'هالمشروع لموظف ثاني' });
    const p = readJSON(path.join(ARCH, id + '.json'), null); if (!p) return send(res, 404, { error: 'الملف ناقص' });
    const ou = users().find(x => x.ext && x.ext === e.ox) || me; // his salesman if he has logged in here, otherwise whoever opened it
    const np = Object.assign(p, { id: 'p' + Date.now() + crypto.randomBytes(2).toString('hex'), owner: ou.id, ownerName: ou.name || ou.username, updated: Date.now() }); delete np.iwOwner;
    writeJSON(projFile(np.id), np); try { fs.unlinkSync(path.join(ARCH, id + '.json')); } catch (x) {} archSave(idx.filter(x => x.id !== id));
    return send(res, 200, { ok: 1, project: np.id }); } }
  if (route === 'dj/link' && req.method === 'POST') { // tell the sales system that a design project belongs to its customer/contract (shows a link back on the customer record)
    const b = await body(req), p = readJSON(path.join(PROJ, String(b.project || '').replace(/[^\w-]/g, '') + '.json'), null); if (!p) return send(res, 404, { error: 'المشروع مو موجود' });
    const r = await djCall(req, 'projects/link/', { method: 'POST', body: { project_id: p.id, title: p.name || p.title || '', customer_id: b.customer_id || null, contract_id: b.contract_id || null, sales_project_id: b.sales_project_id || null, old_contract_id: b.old_contract_id || null, status: p.status || '', url: '/design/#p=' + p.id, total: can(me, 'prices') ? (b.total || null) : null } });
    return send(res, r ? r.status : 404, r ? r.json || {} : { error: 'sso off' }); }
  if (route === 'me') { const ss = sessions[(req.headers.authorization || '').slice(7)]; return send(res, 200, { user: pub(me), sso: ss && ss.sso ? 1 : 0 }); }
  if (route === 'me/password' && req.method === 'POST') { // a user changes their own PIN: old one + new one
    const b = await body(req), uk = 'u:' + String(me.username).toLowerCase();
    if (tooMany(uk)) return send(res, 429, { error: 'محاولات كثيرة، جرب بعد 10 دقايق' });
    const all = users(), rec = all.find(u => u.id === me.id);
    if (!rec || !checkPw(rec, String(b.old || ''))) { failed(uk); return send(res, 400, { error: 'كلمة السر القديمة غلط' }); }
    if (!pinOk(b.password)) return send(res, 400, { error: 'كلمة السر لازم 4 أرقام' });
    rec.salt = crypto.randomBytes(16).toString('hex'); rec.hash = hashPw(b.password, rec.salt); saveUsers(all); delete fails[uk];
    const cur = (req.headers.authorization || '').slice(7); for (const t in sessions) if (sessions[t].uid === me.id && t !== cur) delete sessions[t]; writeJSON(SESS_F, sessions); // sign out the other devices
    return send(res, 200, { ok: 1 });
  }

  if (route === 'erp') { // the company ERP item list (costs) — behind login, never in public/, and only for who may see costs or prices
    if (req.method === 'GET') return send(res, 200, can(me, 'cost') || can(me, 'settings') ? readJSON(fileOf('erp.json'), { items: [] }) : { items: [] }); // sales see prices but never need the purchase costs
    if (req.method === 'PUT') { if (!can(me, 'settings')) return send(res, 403, { error: 'ما عندك صلاحية تعديل الأسعار' }); const b = await body(req); if (!b || !Array.isArray(b.items)) return send(res, 400, { error: 'ملف غير صالح' }); writeJSON(fileOf('erp.json'), b); return send(res, 200, { ok: 1 }); }
  }
  if (route === 'overrides') {
    if (req.method === 'GET') { const o = readJSON(fileOf('overrides.json'), {}); return send(res, 200, { overrides: seesMoney(me) ? o : noMoney(o) }); }
    if (req.method === 'PUT') { if (!can(me, 'settings')) return send(res, 403, { error: 'ما عندك صلاحية تعديل الأسعار' }); let b = await body(req);
      if (!seesMoney(me)) { const old = readJSON(fileOf('overrides.json'), {}); b = keepMoney(b, old); } // someone who never got the prices must not wipe them when saving other settings
      writeJSON(fileOf('overrides.json'), b); return send(res, 200, { ok: 1 }); }
  }

  // ---------- purchase-order approvals: whoever has poApprove sees every pending re-order / extra order, in any project, and decides here ----------
  if (route === 'po/pending' && req.method === 'GET') {
    if (!can(me, 'poApprove')) return send(res, 200, { list: [] });
    const list = []; for (const p of allProjects()) for (const r of ((p.po || {}).iss || [])) if (r.st === 'pend') list.push({ pid: p.id, number: p.number || '', client: p.client || p.name || '', fileNo: p.fileNo || '', owner: p.ownerName || '', rec: r });
    return send(res, 200, { list: list.sort((a, b) => a.rec.t - b.rec.t) });
  }
  if (route === 'po/decide' && req.method === 'POST') {
    if (!can(me, 'poApprove')) return send(res, 403, { error: 'ما عندك صلاحية اعتماد طلبات الشراء' });
    const b = await body(req), p = readJSON(projFile(String(b.pid || '').replace(/[^\w.-]/g, '')), null), r = p && ((p.po || {}).iss || []).find(x => x.id === b.id);
    if (!r) return send(res, 404, { error: 'الطلب مو موجود' });
    if (r.st !== 'pend') return send(res, 409, { error: 'هالطلب انقرر قبل: ' + (r.st === 'ok' ? 'معتمد' : 'مرفوض') + (r.ap ? ' من ' + r.ap.by : '') });
    const note = String(b.note || '').trim().slice(0, 500); if (!b.yes && note.length < 3) return send(res, 400, { error: 'اكتب سبب الرفض' });
    r.st = b.yes ? 'ok' : 'rej'; r.ap = { by: me.name || me.username, t: Date.now(), note }; writeJSON(projFile(p.id), p); return send(res, 200, { ok: 1, rec: r });
  }
  if (route === 'projects' && req.method === 'GET') {
    // ?since=<server time> sends only the projects changed since then, plus the ids you can see (to drop deleted ones) and who has what open;
    // ?ids=a,b sends those projects; no query = everything (first load)
    const qs = new URL(req.url, 'http://x').searchParams, now = Date.now(), since = +qs.get('since') || 0, want = qs.get('ids'), ws = want ? new Set(want.split(',').slice(0, 5000)) : null;
    const vis = projEntries().filter(c => sees(me, c.p)), locksV = {};
    for (const c of vis) { const l = lockOf(c.p.id); if (l && l.uid !== me.id) locksV[c.p.id] = l.name; }
    const pick = ws ? vis.filter(c => ws.has(c.p.id)) : since ? vis.filter(c => c.m >= since - 3000) : vis;
    const list = pick.map(c => { const x = Object.assign({}, forUser(me, JSON.parse(JSON.stringify(c.p)))); if (locksV[x.id]) x._lock = locksV[x.id]; return x; });
    return send(res, 200, { projects: list, ids: vis.map(c => c.p.id), locks: locksV, now });
  }
  // ---------- project locks: one person works on a project at a time ----------
  let lk = /^projects\/([^/]+)\/(lock|po|fu|pay|designer|glassreq|djauto|djpull|pdsend|gasend|gstate|gapay|qwa|qsave|owner)$/.exec(route);
  if (lk) {
    const id = safeId(decodeURIComponent(lk[1])); if (!id) return send(res, 400, { error: 'رقم مشروع غلط' });
    let p = readJSON(projFile(id), null); if (!p) return send(res, 404, { error: 'المشروع مو موجود' });
    if (!sees(me, p)) return send(res, 403, { error: 'هالمشروع لموظف ثاني' });
    // the file is read again after the request body has arrived: another save may have landed while it was uploading (no lost purchase orders / contacts)
    const fresh = () => { p = readJSON(projFile(id), null) || p; };
    if (lk[2] === 'designer' && req.method === 'POST') { // the execution department picks the project's designer (or «no designer needed»), like on the measurement request in the sales system
      if (!can(me, 'assignDesigner')) return send(res, 403, { error: 'تعيين المصمم للموظف التنفيذي' });
      const b = await body(req); fresh(); const who = me.name || me.username, now = Date.now(), log = Array.isArray(p.dlog) ? p.dlog.slice(-99) : [];
      if (b.none) { p.noDesigner = { by: who, t: now }; delete p.designer; log.push({ t: now, by: who, none: 1 }); }
      else { const u = users().find(x => x.id === b.designer && x.role === 'design'); if (!u) return send(res, 400, { error: 'اختار مصمم من قسم التصميم' });
        p.designer = { id: u.id, name: u.name || u.username, by: who, t: now }; delete p.noDesigner; log.push({ t: now, by: who, to: u.id, name: u.name || u.username }); }
      p.dlog = log; if (DJ_ON && p.dj && p.dj.customer_id) p.djV = (p.djV || 0) + 1; writeJSON(projFile(id), p); if (DJ_ON && p.dj && p.dj.customer_id) djLink(req, me, p); // → the measurement request in the sales system
      return send(res, 200, { ok: 1, project: forUser(me, p) }); }
    if (lk[2] === 'gstate' && req.method === 'GET') { // «فرق الزجاج»: the contract, statement total, active glass difference and what was paid — from the sales system
      if (!DJ_ON || !p.dj || !p.dj.customer_id) return send(res, 200, { contract: null });
      const r = await djCall(req, 'glass/state/?project_id=' + encodeURIComponent(p.id), { timeout: 10000 }); return send(res, r && r.status === 200 ? 200 : 502, (r && r.json) || { error: 'نظام المبيعات ما رد' }); }
    if (lk[2] === 'gapay' && req.method === 'POST') { // «تسجيل دفعة فرق الزجاج» → a receipt in the sales system
      if (!DJ_ON || !p.dj || !p.dj.customer_id) return send(res, 409, { error: 'اربط المشروع بعميل من نظام المبيعات أول' });
      const b = await body(req); const r = await djCall(req, 'glass/pay/', { method: 'POST', timeout: 20000, body: { project_id: p.id, amount: b.amount, date: b.date, method: b.method, note: String(b.note || '').slice(0, 300) } });
      return send(res, r ? r.status : 502, (r && r.json) || { error: 'نظام المبيعات ما رد' }); }
    if (lk[2] === 'gasend' && req.method === 'POST') { // the glass approval sheet → a PDF on the measurement request in the sales system
      if (!DJ_ON || !p.dj || !p.dj.customer_id) return send(res, 409, { error: 'اربط المشروع بعميل من نظام المبيعات أول' });
      const b = await body(req); const r = await djCall(req, 'glass/upload/', { method: 'POST', timeout: 90000, body: { project_id: p.id, mr: b.mr || null, html: String(b.html || '').slice(0, 3000000) } });
      return send(res, r ? r.status : 502, (r && r.json) || { error: 'نظام المبيعات ما رد' }); }
    if (lk[2] === 'qwa' && req.method === 'POST') { // «إرسال للعميل واتساب»: the printed quotation → a PDF on the sales quotation, sent to the customer on WhatsApp
      if (!DJ_ON || !p.dj || !p.dj.customer_id) return send(res, 409, { error: 'اربط المشروع بعميل من نظام المبيعات أول' });
      const b = await body(req); const r = await djCall(req, 'quote/whatsapp/', { method: 'POST', timeout: 120000, body: { project_id: p.id, html: String(b.html || '').slice(0, 15000000) } });
      return send(res, r ? r.status : 502, (r && r.json) || { error: 'نظام المبيعات ما رد' }); }
    if (lk[2] === 'owner' && req.method === 'POST') { // «تغيير الموظف»: the manager gives the project to another employee
      if (me.role !== 'admin') return send(res, 403, { error: 'للمدير بس' });
      const b = await body(req), nu = users().find(x => x.id === String(b.uid || '')); if (!nu) return send(res, 404, { error: 'الموظف مو موجود' });
      fresh(); const from = p.ownerName || ''; p.owner = nu.id; p.ownerName = nu.name || nu.username; p.updated = Date.now();
      p.ownerLog = (Array.isArray(p.ownerLog) ? p.ownerLog : []).concat([{ t: Date.now(), by: me.name || me.username, from, to: p.ownerName }]).slice(-50);
      writeJSON(projFile(p.id), p); return send(res, 200, { ok: 1, owner: p.owner, ownerName: p.ownerName }); }
    if (lk[2] === 'qsave' && req.method === 'POST') { // «إنشاء عرض سعر»: the quotation as it stands → saved in the sales system (PDF + dated copy in the customer's files)
      if (!DJ_ON || !p.dj || !p.dj.customer_id) return send(res, 409, { error: 'اربط المشروع بعميل من نظام المبيعات أول' });
      const b = await body(req); const r = await djCall(req, 'quote/save/', { method: 'POST', timeout: 120000, body: { project_id: p.id, html: String(b.html || '').slice(0, 15000000), tpl: String(b.tpl || '').slice(0, 40), tpl_name: String(b.tpl_name || '').slice(0, 120) } });
      return send(res, r ? r.status : 502, (r && r.json) || { error: 'نظام المبيعات ما رد' }); }
    if (lk[2] === 'pdsend' && req.method === 'POST') { // «أبواب القواطع» → partition door approvals on the measurement request in the sales system
      if (!DJ_ON || !p.dj || !p.dj.customer_id) return send(res, 409, { error: 'اربط المشروع بعميل من نظام المبيعات أول' });
      const b = await body(req); const doors = Array.isArray(b.doors) ? b.doors.slice(0, 60) : [];
      const r = await djCall(req, 'partition/', { method: 'POST', timeout: 60000, body: { project_id: p.id, mr: b.mr || null, doors, new_request: b.new_request || null } });
      return send(res, r ? r.status : 502, (r && r.json) || { error: 'نظام المبيعات ما رد' }); }
    if (lk[2] === 'djpull' && req.method === 'GET') { // the designer assigned in the sales system, brought here when the project is opened
      if (!DJ_ON || !p.dj || !p.dj.customer_id) return send(res, 200, { designer: p.designer || null, noDesigner: p.noDesigner || null, status: p.status });
      if (designerOut(p)) { const r0 = await djCall(req, 'projects/designer/?project_id=' + encodeURIComponent(p.id), { timeout: 8000 }); fresh(); if (r0 && r0.status === 200 && r0.json && stFollow(p, r0.json.mr)) writeJSON(projFile(id), p); return send(res, 200, { designer: p.designer || null, noDesigner: p.noDesigner || null, status: p.status, stT: p.stT || null }); }
      const r = await djCall(req, 'projects/designer/?project_id=' + encodeURIComponent(p.id), { timeout: 8000 }); fresh();
      if (r && r.status === 200 && r.json) { const a = designerIn(p, r.json.designer), b2 = stFollow(p, r.json.mr); if (a || b2) writeJSON(projFile(id), p); }
      return send(res, 200, { designer: p.designer || null, noDesigner: p.noDesigner || null, status: p.status, stT: p.stT || null }); }
    if (lk[2] === 'djauto' && req.method === 'POST') { // not linked yet: find the same customer in the sales system (civil ID / phone) or add him, and link the project
      if (!DJ_ON) return send(res, 409, { error: 'نظام المبيعات مو مربوط' }); if (p.dj && p.dj.customer_id) return send(res, 200, { ok: 1, dj: p.dj });
      const r = await djCall(req, 'customers/', { method: 'POST', timeout: 20000, body: { name: p.client || p.name || '', phone: p.mobile || p.phone || '', civil: p.civil || '', address: p.address || '' } });
      if (!r || r.status !== 200 || !r.json || !r.json.customer) return send(res, (r && r.status) || 502, (r && r.json && r.json.error) ? r.json : { error: 'نظام المبيعات ما رد' }); // phone_match: the employee picks the customer
      fresh(); p.dj = Object.assign({}, p.dj || {}, { customer_id: r.json.customer.id, customer: r.json.customer.name, auto: r.json.made ? 'made' : 'found' }); p.djV = (p.djV || 0) + 1;
      writeJSON(projFile(id), p); djLink(req, me, p); return send(res, 200, { ok: 1, dj: p.dj }); }
    if (lk[2] === 'glassreq' && req.method === 'GET') { // the glass companies there, and the request already sent for this project with its status now
      if (!DJ_ON || !p.dj || !p.dj.customer_id) return send(res, 200, { companies: [], request: null });
      const r = await djCall(req, 'glass-request/?project_id=' + encodeURIComponent(p.id)); return send(res, r && r.status === 200 ? 200 : 502, (r && r.json) || { error: 'نظام المبيعات ما رد' }); }
    if (lk[2] === 'glassreq' && req.method === 'POST') { // «طلب الزجاج للمصنع» → a glass request in the sales system, on the project's measurement request
      if (!DJ_ON || !p.dj || !p.dj.customer_id) return send(res, 409, { error: 'اربط المشروع بعميل من نظام المبيعات أول' });
      if (!(edits(me, p) || can(me, 'store') || can(me, 'po'))) return send(res, 403, { error: 'ما عندك صلاحية ترسل طلب الزجاج' });
      const b = await body(req), blocks = Array.isArray(b.blocks) ? b.blocks.slice(0, 50) : [];
      const r = await djCall(req, 'glass-request/', { method: 'POST', timeout: 30000, body: { project_id: p.id, no: String(b.no || '').slice(0, 40), company: String(b.company || '').slice(0, 255), blocks } });
      if (!r) return send(res, 502, { error: 'نظام المبيعات ما رد — جرّب بعد شوي' });
      return send(res, r.status, r.json || { error: 'HTTP ' + r.status }); }
    if (lk[2] === 'fu') { // follow-up contact log: saved on its own, no project lock needed, nothing else in the project changes
      if (req.method !== 'POST' || !edits(me, p)) return send(res, 403, { error: 'هالمشروع لموظف ثاني' });
      const b = await body(req); fresh(); const by = me.name || me.username, KINDS = ['call', 'wa', 'visit', 'show', 'mail'], RES = ['nr', 'think', 'disc', 'chg', 'cmp', 'later', 'hot', 'won', 'lost'];
      if (b.entry) { const e = b.entry; if (!KINDS.includes(e.kind) || !RES.includes(e.res)) return send(res, 400, { error: 'بيانات التواصل ناقصة' });
        p.fu = (p.fu || []).concat([{ id: Date.now().toString(36) + crypto.randomBytes(3).toString('hex'), t: Date.now(), by, kind: e.kind, res: e.res, note: String(e.note || '').slice(0, 1000) }]).slice(-300); p.fuT = Date.now(); }
      if ('next' in b) { if (/^\d{4}-\d{2}-\d{2}$/.test(String(b.next || ''))) p.followUp = b.next; else delete p.followUp; }
      if (['hot', 'warm', 'cold'].includes(b.temp)) p.temp = b.temp; else if (b.temp === '') delete p.temp;
      if (b.lost && p.status === 'طلب تسعير') { p.status = 'خسرنا العميل'; p.stT = Object.assign({}, p.stT, { 'خسرنا العميل': Date.now() }); p.lost = { why: String(b.lost.why || '').slice(0, 100), note: String(b.lost.note || '').slice(0, 1000), t: Date.now(), by }; delete p.followUp; }
      writeJSON(projFile(id), p); return send(res, 200, { ok: 1, project: forUser(me, p) });
    }
    if (lk[2] === 'pay') { // payments: anyone with «payments» who sees the project records one (accounting too, without the drawing lock); only the manager or accounting removes one; every change is kept in the money log
      if (req.method !== 'POST' || !can(me, 'payments')) return send(res, 403, { error: 'ما عندك صلاحية الدفعات' });
      const b = await body(req); fresh(); const who = me.name || me.username, list = Array.isArray(p.payments) ? p.payments.slice() : [], log = Array.isArray(p.moneyLog) ? p.moneyLog.slice() : [];
      if (b.add) { const a = Math.round((+b.add.amount || 0) * 1000) / 1000, d = String(b.add.date || '').slice(0, 10);
        if (!(a > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return send(res, 400, { error: 'اكتب المبلغ والتاريخ' });
        if (Date.parse(d) > Date.now() + 864e5) return send(res, 400, { error: 'تاريخ الدفعة بالمستقبل' });
        const rec = { id: Date.now().toString(36) + crypto.randomBytes(3).toString('hex'), date: d, amount: a, note: String(b.add.note || '').slice(0, 300), by: who, t: Date.now() }; if (b.add.kind === 'glass') rec.kind = 'glass'; // a payment of the glass difference (unlocks the factory glass order)
        list.push(rec); log.push({ t: rec.t, who, k: 'payment+', from: null, to: a, note: rec.note }); }
      else if (b.del != null) { if (!(me.role === 'admin' || me.role === 'acct')) return send(res, 403, { error: 'حذف الدفعات للمدير والمحاسبة بس' });
        const i = list.findIndex((x, k) => (x.id ? x.id === b.del : String(k) === String(b.del))); if (i < 0) return send(res, 404, { error: 'الدفعة مو موجودة' });
        const [x] = list.splice(i, 1); log.push({ t: Date.now(), who, k: 'payment-', from: +x.amount || 0, to: null, note: String(b.why || '').slice(0, 300) }); }
      else return send(res, 400, { error: 'طلب ناقص' });
      p.payments = list; p.moneyLog = log.slice(-500); writeJSON(projFile(id), p); return send(res, 200, { ok: 1, project: forUser(me, p) });
    }
    if (lk[2] === 'po') { // purchase orders are saved on their own, so the store can save them without editing the drawing
      if (req.method !== 'PUT' || !can(me, 'po')) return send(res, 403, { error: 'ما عندك صلاحية طلبات الشراء' });
      const b = await body(req); fresh(); const iss = issMerge(me, p, (p.po && p.po.iss) || [], (b.po && Array.isArray(b.po.iss)) ? b.po.iss : []);
      if (iss.error) return send(res, 400, { error: iss.error });
      if (b.po) p.po = Object.assign({}, b.po, { iss }); else if (iss.length) p.po = { iss }; else delete p.po;
      writeJSON(projFile(id), p); return send(res, 200, { ok: 1, iss });
    }
    const l = lockOf(id);
    if (req.method === 'DELETE') { if (l && l.uid === me.id) delete locks[id]; return send(res, 200, { ok: 1 }); }
    if (req.method === 'POST') {
      const b = await body(req);
      if (!edits(me, p)) return send(res, 200, { ok: 1, ro: 1, by: l ? l.name : '', project: forUser(me, p) }); // view only: no lock needed
      if (l && l.uid !== me.id && !(b.force && me.role === 'admin')) return send(res, 423, { error: 'locked', by: l.name, since: l.since });
      locks[id] = { uid: me.id, name: me.name || me.username, since: l && l.uid === me.id ? l.since : Date.now(), t: Date.now() };
      return send(res, 200, { ok: 1, project: b.beat ? undefined : forUser(me, p) });
    }
  }
  let m = /^projects\/(.+)$/.exec(route);
  if (m) {
    const id = safeId(decodeURIComponent(m[1])); if (!id) return send(res, 400, { error: 'رقم مشروع غلط' });
    let old = readJSON(projFile(id), null);
    if (req.method === 'PUT') {
      if (old && !edits(me, old)) return send(res, 403, { error: 'هالمشروع لموظف ثاني' });
      const l = lockOf(id); if (l && l.uid !== me.id) return send(res, 423, { error: 'locked', by: l.name, since: l.since });
      locks[id] = { uid: me.id, name: me.name || me.username, since: l ? l.since : Date.now(), t: Date.now() };
      const p = await body(req); p.id = id; delete p._lock;
      if (old) old = readJSON(projFile(id), null) || old; // read again now the body is in: a purchase order or a contact saved meanwhile is kept
      const lim = old && limited(me, old);
      if (lim) { const bad = ENG ? ENG.lockCheck(old.items, p.items) : 'ما قدرت أتحقق من التعديل'; if (bad) return send(res, 403, { error: bad }); p.salesBase = old.salesBase; p.shared = old.shared; if (old.contract) p.contract = old.contract; }
      if (old && old.fu) { const seen = new Set((p.fu || []).map(x => x.id)); p.fu = (p.fu || []).concat(old.fu.filter(x => !seen.has(x.id))).sort((a, b) => a.t - b.t).slice(-300);
        if ((old.fuT || 0) > (p.fuT || 0)) { for (const k of ['followUp', 'temp', 'fuT']) if (k in old) p[k] = old[k]; else delete p[k]; if (old.status === 'خسرنا العميل' && p.status === 'طلب تسعير') { p.status = old.status; p.lost = old.lost; p.stT = old.stT; } } }
      // after the contract: the signed snapshot can't be touched, the drawing stays as signed and the status can't go back — unless «editContract»
      if (old && old.contract) { if (me.role !== 'admin') p.contract = old.contract;
        if (ACTIVE.includes(old.status) && !can(me, 'editContract') && !lim) { p.items = old.items; for (const k of ['oh', 'winDisc', 'discount', 'discAmt', 'tax']) if (k in old) p[k] = old[k]; else delete p[k]; if (old.contractChg) p.contractChg = old.contractChg; else delete p.contractChg; if (!ACTIVE.includes(p.status)) p.status = old.status; } }
      if (old) { p.owner = old.owner; p.ownerName = old.ownerName; if (!(owns(me, old) || me.role === 'admin' || can(me, 'editAll'))) p.shared = old.shared; /* the owner, the manager or the design department (edits everyone's drawings) share */ if (!can(me, 'prices')) { for (const k of MONEY) if (k in old) p[k] = old[k]; else delete p[k]; if (p.contractChg) p.contractChg = Object.assign({}, p.contractChg, { net: old.contractChg && old.contractChg.t === p.contractChg.t ? old.contractChg.net ?? null : null }); } if (old.po) p.po = old.po; else delete p.po; /* purchase orders change only through /po */ if (old.payments) p.payments = old.payments; else delete p.payments; /* payments change only through /pay */ }
      else { p.owner = me.id; p.ownerName = me.name; }
      // money guard: the page does the pricing, so the server makes sure nobody without the right changes the price terms, and keeps its own
      // record of every change of discount / price table / contract value (who and when come from the login here, not from the page)
      const PT = ['oh', 'winDisc', 'discount', 'discAmt', 'tax'], nz = v => v === 0 || v === '' || v === '0' ? null : v ?? null, same = (a, b) => JSON.stringify(nz(a)) === JSON.stringify(nz(b)); // 0 and empty = no discount
      if (old && !can(me, 'discount') && me.role !== 'admin') for (const k of PT) if (k in old) p[k] = old[k]; else delete p[k];
      // connected to the sales system: a project becomes a contract only when tied to one of its customers, or the contract never reaches it
      if (old && old.dj && old.dj.customer_id && !(p.dj && p.dj.customer_id)) p.dj = old.dj; // a save from a page that has not heard of the link yet keeps it
      if (old && old.djAutoFail && !(p.dj && p.dj.customer_id)) p.djAutoFail = old.djAutoFail; else delete p.djAutoFail; // only the server writes this
      if (ST_OLD[p.status]) p.status = ST_OLD[p.status];
      { const ACT = ACTIVE, mustLink = ACT.includes(p.status) && !(old && ACT.includes(old.status));
        // a project with the customer's name and no customer in the sales system yet: find him there (civil ID / phone) or add him, and link — right away,
        // so the customer, the quotation and later the contract all reach it. Only a new contract is refused when that fails; any other save goes on.
        if (DJ_ON && !(p.dj && p.dj.customer_id) && (mustLink || String(p.client || '').trim().length >= 3) && !(old && old.djAutoFail && old.djAutoFail.k === [p.client, p.mobile, p.civil].join('|') && !mustLink))
      {
        const r = await djCall(req, 'customers/', { method: 'POST', timeout: 20000, body: { name: p.client || p.name || '', phone: p.mobile || p.phone || '', civil: p.civil || '', address: p.address || '' } });
        if ((!r || r.status !== 200 || !r.json || !r.json.customer) && !mustLink) { p.djAutoFail = Object.assign({ k: [p.client, p.mobile, p.civil].join('|'), e: (r && r.json && r.json.error) || 'نظام المبيعات ما رد', t: Date.now() }, r && r.json && r.json.code ? { code: r.json.code, m: r.json.matches || [] } : {}); }
        else if (!r || r.status !== 200 || !r.json || !r.json.customer) return send(res, 409, { error: (r && r.json && r.json.error) || 'قبل العقد: اربط المشروع بعميل من نظام المبيعات (خانة «العميل من نظام المبيعات» بنافذة المشروع)', code: (r && r.json && r.json.code) || 'needCustomer', matches: (r && r.json && r.json.matches) || [] });
        else { p.dj = Object.assign({}, p.dj || {}, { customer_id: r.json.customer.id, customer: r.json.customer.name, auto: r.json.made ? 'made' : 'found' }); delete p.djAutoFail; } } }
      if (p.contract && !(old && old.contract)) p.contract = Object.assign({}, p.contract, { by: me.name || me.username, t: Date.now(), srv: { uid: me.id, t: Date.now() } }); // a new contract: signed by the logged-in user, server time
      { const log = Array.isArray(old && old.moneyLog) ? old.moneyLog.slice() : [], who = me.name || me.username;
        for (const k of PT) if (old && !same(old[k], p[k])) log.push({ t: Date.now(), who, k, from: old[k] ?? null, to: p[k] ?? null });
        const n0 = old && old.contract ? old.contract.net : null, n1 = p.contract ? p.contract.net : null; if ((old || p.contract) && !same(n0, n1)) log.push({ t: Date.now(), who, k: 'contract.net', from: n0, to: n1 });
        if (log.length) p.moneyLog = log.slice(-500); else delete p.moneyLog; }
      // a project linked to a sales-system customer: keep its line on the customer's page current (status, and the contract value for who sees prices).
      // Every send carries a version number (the sales system ignores an older one that arrives late), and its result is kept on the project
      // (djSync: ok / when / error) so a failed send is visible and is sent again with the next save.
      if (old && old.djSync) p.djSync = old.djSync; else delete p.djSync; // only the server writes this
      for (const k of ['designer', 'noDesigner', 'dlog', 'designerSent']) if (old && old[k]) p[k] = old[k]; else delete p[k]; // set only through «المصمم» (execution department)
      { const ol = (old && old.gApp && Array.isArray(old.gApp.dlog)) ? old.gApp.dlog : []; // the glass-difference log only grows: a save can add to it, never rewrite or empty it
        if (ol.length) { const last = Math.max(...ol.map(x => +x.t || 0)), nw = (p.gApp && Array.isArray(p.gApp.dlog) ? p.gApp.dlog : []).filter(x => x && +x.t > last); p.gApp = Object.assign({}, p.gApp || {}); p.gApp.dlog = ol.concat(nw).slice(-300); } }
      if (old && old.djV) p.djV = old.djV; else delete p.djV;
      const relink = DJ_ON && p.dj && p.dj.customer_id && (!old || !old.dj || old.status !== p.status || JSON.stringify((old.contract || {}).net ?? null) !== JSON.stringify((p.contract || {}).net ?? null) || (old.name || '') !== (p.name || '') || (old.djSync && !old.djSync.ok) || ((old.qs || {}).k || '') !== ((p.qs || {}).k || '') || !!old.contract !== !!p.contract || JSON.stringify(old.shared || []) !== JSON.stringify(p.shared || []) || (old.paci || '') !== (p.paci || '') || (old.address || '') !== (p.address || '') || JSON.stringify(glassNames(old)) !== JSON.stringify(glassNames(p)) || (((old.gApp || {}).charge || {}).amt || 0) !== (((p.gApp || {}).charge || {}).amt || 0) || (((old.contract || {}).revs || []).length !== ((p.contract || {}).revs || []).length) || JSON.stringify(lettersOut(old)) !== JSON.stringify(lettersOut(p)));
      if (relink) p.djV = (p.djV || 0) + 1;
      writeJSON(projFile(id), p);
      if (relink) djLink(req, me, p);
      return send(res, 200, p.dj && p.dj.auto && !(old && old.dj && old.dj.customer_id) ? { ok: 1, dj: p.dj } : { ok: 1 });
    }
    if (req.method === 'DELETE') {
      if (!old) return send(res, 200, { ok: 1 });
      if (!(owns(me, old) || me.role === 'admin')) return send(res, 403, { error: 'ما تقدر تحذف مشروع موظف ثاني' });
      if (me.role !== 'admin' && !can(me, 'deleteProject')) return send(res, 403, { error: 'ما عندك صلاحية حذف المشاريع' });
      if (me.role !== 'admin' && (old.contract || ACTIVE.includes(old.status) || (old.payments || []).length || ((old.po || {}).iss || []).length)) return send(res, 403, { error: 'مشروع معقود أو فيه دفعات أو طلبات شراء — حذفه للمدير بس' });
      fs.unlinkSync(projFile(id)); return send(res, 200, { ok: 1 });
    }
  }

  // ---------- attachments ----------
  m = /^files\/([^/]+)(?:\/([^/]+))?$/.exec(route);
  if (m) {
    const pid = safeId(decodeURIComponent(m[1])), fid = m[2] && safeId(decodeURIComponent(m[2])); if (!pid || (m[2] && !fid)) return send(res, 400, { error: 'رقم غلط' });
    const proj = readJSON(projFile(pid), null);
    if (proj && !sees(me, proj)) return send(res, 403, { error: 'هالمشروع لموظف ثاني' });
    const dir = path.join(FILES, pid), idxF = path.join(dir, 'index.json'), idx = readJSON(idxF, []);
    if (req.method === 'GET' && !fid) return send(res, 200, { files: idx });
    if (req.method === 'GET' && fid) {
      const f = idx.find(x => x.id === fid); if (!f) return send(res, 404, { error: 'not found' });
      res.writeHead(200, { 'Content-Type': f.type || 'application/octet-stream', 'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(f.name)}`, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'", 'Cache-Control': 'private, max-age=86400' });
      return fs.createReadStream(path.join(dir, fid)).pipe(res);
    }
    if (!can(me, 'attach')) return send(res, 403, { error: 'ما عندك صلاحية المرفقات' });
    if (req.method === 'POST' && !fid) {
      const MAX = 500 * 1024 * 1024; let n = 0; fs.mkdirSync(dir, { recursive: true });
      const id = Date.now().toString(36) + crypto.randomBytes(4).toString('hex'), tmp = path.join(dir, id + '.part'), out = fs.createWriteStream(tmp);
      await new Promise((ok, bad) => { req.on('data', d => { n += d.length; if (n > MAX) { bad(new Error('الملف أكبر من 500 ميغا')); req.destroy(); } }); req.pipe(out); out.on('finish', ok); req.on('error', bad); out.on('error', bad); })
        .catch(e => { try { fs.unlinkSync(tmp); } catch (x) {} throw e; });
      fs.renameSync(tmp, path.join(dir, id));
      const rec = { id, name: decodeURIComponent(String(req.headers['x-name'] || 'file')).slice(0, 200), type: String(req.headers['content-type'] || 'application/octet-stream').slice(0, 100), size: n, folder: decodeURIComponent(String(req.headers['x-folder'] || '')).slice(0, 200), by: me.name || me.username, t: Date.now() };
      idx.push(rec); writeJSON(idxF, idx); return send(res, 200, { file: rec });
    }
    if (req.method === 'PATCH' && !fid) { // new folder, rename, move, delete folder
      const r = attApply(idx, await body(req), me.name || me.username); for (const id of r.gone) try { fs.unlinkSync(path.join(dir, safeId(id) || 'x')); } catch (e) {}
      fs.mkdirSync(dir, { recursive: true }); writeJSON(idxF, r.list); return send(res, 200, { ok: 1 });
    }
    if (req.method === 'DELETE' && fid) {
      const i = idx.findIndex(x => x.id === fid); if (i < 0) return send(res, 200, { ok: 1 });
      try { fs.unlinkSync(path.join(dir, fid)); } catch (e) {} idx.splice(i, 1); writeJSON(idxF, idx); return send(res, 200, { ok: 1 });
    }
  }

  if (route === 'paci' && req.method === 'GET') { // is this PACI number already on another customer's project? (every project is checked, not only the ones this user sees)
    const qs = new URL(req.url, 'http://x').searchParams, n = String(qs.get('n') || '').trim(), self = String(qs.get('id') || ''), who = String(qs.get('c') || ''), mob = String(qs.get('m') || '');
    if (!/^\d{8}$/.test(n)) return send(res, 200, { ok: 1 });
    const hit = projEntries().map(c => c.p).find(p => p.id !== self && String(p.paci || '').trim() === n && p.status !== 'خسرنا العميل'
      && !((who && p.dj && String(p.dj.customer_id) === who) || (mob && String(p.mobile || '').replace(/\D/g, '') === mob.replace(/\D/g, ''))));
    return send(res, 200, hit ? { ok: 0, number: hit.number || '' } : { ok: 1 }); } // only the project number: the other customer's name is not this user's to see
  if (route === 'designers' && req.method === 'GET') { // the design department and how busy each one is (projects assigned and not finished)
    if (!can(me, 'assignDesigner')) return send(res, 403, { error: 'تعيين المصمم للموظف التنفيذي' });
    const busy = {}; for (const c of projEntries()) { const d = c.p.designer; if (d && d.id && !['منتهي', 'التسليم', 'خسرنا العميل'].includes(c.p.status)) busy[d.id] = (busy[d.id] || 0) + 1; }
    return send(res, 200, { designers: users().filter(u => u.role === 'design').map(u => ({ id: u.id, name: u.name || u.username, busy: busy[u.id] || 0 })) }); }
  if (route === 'people' && req.method === 'GET') return send(res, 200, { people: users().map(u => ({ id: u.id, name: u.name, username: u.username, role: u.role })) }); // names only, for sharing a project
  if (route === 'users' && req.method === 'GET') { if (!can(me, 'users')) return send(res, 403, { error: 'للمدير بس' }); return send(res, 200, { users: users().map(pub) }); }
  m = /^users\/(.+)$/.exec(route);
  if (m && DJ_ON && req.method !== 'GET') return send(res, 409, { error: 'المستخدمين والصلاحيات من نظام المبيعات ← صلاحيات التصميم', link: '/amkan/perms/' });
  if (m) {
    if (!can(me, 'users')) return send(res, 403, { error: 'للمدير بس' });
    const id = safeId(decodeURIComponent(m[1])); if (!id) return send(res, 400, { error: 'رقم مستخدم غلط' });
    const all = users(), i = all.findIndex(u => u.id === id);
    if (req.method === 'PUT') {
      const b = await body(req);
      if (!b.username) return send(res, 400, { error: 'اسم المستخدم ناقص' });
      if (all.some(u => u.username === b.username && u.id !== id)) return send(res, 400, { error: 'اسم المستخدم مستخدم من قبل' });
      if (!ROLE_P[b.role]) return send(res, 400, { error: 'قسم غلط' });
      const rec = Object.assign({}, i >= 0 ? all[i] : {}, { id, name: String(b.name || b.username), username: String(b.username), role: b.role, perms: b.perms || {} });
      if (b.password) { if (!pinOk(b.password)) return send(res, 400, { error: 'كلمة السر لازم 4 أرقام' }); rec.salt = crypto.randomBytes(16).toString('hex'); rec.hash = hashPw(b.password, rec.salt); }
      if (!rec.hash) return send(res, 400, { error: 'لازم كلمة سر' });
      if (i >= 0) all[i] = rec; else all.push(rec);
      if (!all.some(u => u.role === 'admin')) return send(res, 400, { error: 'لازم يبقى مدير واحد على الأقل' });
      saveUsers(all); if (b.password && id !== me.id) { for (const t in sessions) if (sessions[t].uid === id) delete sessions[t]; writeJSON(SESS_F, sessions); delete fails['u:' + rec.username.toLowerCase()]; } // an admin reset signs the user out and lifts the lock
      return send(res, 200, { ok: 1 });
    }
    if (req.method === 'DELETE') {
      if (id === me.id) return send(res, 400, { error: 'ما تقدر تحذف نفسك' });
      const rest = all.filter(u => u.id !== id); if (!rest.some(u => u.role === 'admin')) return send(res, 400, { error: 'لازم يبقى مدير واحد على الأقل' });
      saveUsers(rest); for (const t in sessions) if (sessions[t].uid === id) delete sessions[t]; writeJSON(SESS_F, sessions); return send(res, 200, { ok: 1 });
    }
  }
  return send(res, 404, { error: 'not found' });
}

http.createServer((req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  const m = /^\/(?:.*\/)?api\/(.+)$/.exec(p);
  if (m) return apiRoute(req, res, m[1]).catch(e => { if (!res.headersSent) send(res, e.code === 413 ? 413 : 500, { error: e.message }); });
  serveStatic(req, res);
}).listen(PORT, HOST, () => console.log(`Amkan server on http://${HOST}:${PORT}`));
