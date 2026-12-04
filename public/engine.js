// Amkan window engine — geometry, costing, cutting optimisation, iWinDoor import
(function (root) {
  const BITE = 8; // glass bite into rebate per side (mm) — calibrate against iWinDoor


  // ---- non-rectangle outlines (iWinDoor «Non-rectangle shape» gallery): every shape is a list of edges, straight or curved, counter-clockwise from the bottom-left (mm, y up)
  const SHAPE_LIB = {
    // group, Arabic name, params [key, label, default(W,H)]
    qR: ['q', 'مايل يمين', [['a', 'الإزاحة فوق يمين', (W) => Math.round(W * .3)]]],
    qL: ['q', 'مايل يسار', [['a', 'الإزاحة فوق يسار', (W) => Math.round(W * .3)]]],
    qPar: ['q', 'متوازي أضلاع', [['a', 'الإزاحة', (W) => Math.round(W * .25)]]],
    qInv: ['q', 'شبه منحرف مقلوب', [['a', 'الإزاحة تحت من كل جهة', (W) => Math.round(W * .15)]]],
    trap: ['q', 'شبه منحرف', [['a', 'الإزاحة فوق من كل جهة', (W) => Math.round(W * .15)]]],
    rakeR: ['q', 'راس مايل (يمين أعلى)', [['hs', 'ارتفاع الجانب اليسار', (W, H) => Math.round(H * .65)]]],
    rakeL: ['q', 'راس مايل (يسار أعلى)', [['hs', 'ارتفاع الجانب اليمين', (W, H) => Math.round(H * .65)]]],
    diamond: ['q', 'معيّن', []],
    qArchL: ['a', 'ربع قوس يسار', [['hs', 'ارتفاع الجانب اليسار', (W, H) => Math.round(H * .6)]]],
    qArchR: ['a', 'ربع قوس يمين', [['hs', 'ارتفاع الجانب اليمين', (W, H) => Math.round(H * .6)]]],
    gothic: ['a', 'قوس مدبب', [['hs', 'ارتفاع الجانب', (W, H) => Math.round(H * .6)]]],
    ell: ['a', 'قوس بيضاوي', [['hs', 'ارتفاع الجانب', (W, H) => Math.round(H * .7)]]],
    dome: ['a', 'قبة بدون جوانب', []],
    f4: ['f', 'كل الزوايا مدورة', [['r', 'نصف قطر الزاوية', (W, H) => Math.round(Math.min(W, H) * .2)]]],
    fB: ['f', 'زوايا تحت مدورة', [['r', 'نصف قطر الزاوية', (W, H) => Math.round(Math.min(W, H) * .25)]]],
    fL: ['f', 'زوايا يسار مدورة', [['r', 'نصف قطر الزاوية', (W, H) => Math.round(Math.min(W, H) * .25)]]],
    fR: ['f', 'زوايا يمين مدورة', [['r', 'نصف قطر الزاوية', (W, H) => Math.round(Math.min(W, H) * .25)]]],
    fTL: ['f', 'زاوية فوق يسار مدورة', [['r', 'نصف قطر الزاوية', (W, H) => Math.round(Math.min(W, H) * .35)]]],
    fTR: ['f', 'زاوية فوق يمين مدورة', [['r', 'نصف قطر الزاوية', (W, H) => Math.round(Math.min(W, H) * .35)]]],
    pill: ['f', 'كبسولة (جوانب مدورة)', []],
    gable: ['c', 'جملون (راس مثلث)', [['hs', 'ارتفاع الجانب', (W, H) => Math.round(H * .65)]]],
    cT: ['c', 'زاويتين فوق مشطوفة', [['c', 'مقاس الشطفة', (W, H) => Math.round(Math.min(W, H) * .2)]]],
    c4: ['c', 'كل الزوايا مشطوفة', [['c', 'مقاس الشطفة', (W, H) => Math.round(Math.min(W, H) * .15)]]],
    cTL: ['c', 'شطفة فوق يسار', [['c', 'مقاس الشطفة', (W, H) => Math.round(Math.min(W, H) * .3)]]],
    cTR: ['c', 'شطفة فوق يمين', [['c', 'مقاس الشطفة', (W, H) => Math.round(Math.min(W, H) * .3)]]],
    cBL: ['c', 'شطفة تحت يسار', [['c', 'مقاس الشطفة', (W, H) => Math.round(Math.min(W, H) * .3)]]],
    cBR: ['c', 'شطفة تحت يمين', [['c', 'مقاس الشطفة', (W, H) => Math.round(Math.min(W, H) * .3)]]],
    circle: ['o', 'دائرة / بيضاوي', []],
    halfB: ['o', 'نص دائرة تحت', []],
    segT: ['o', 'قطعة دائرة فوق', []],
    segB: ['o', 'قطعة دائرة تحت', []],
    lens: ['o', 'عدسة', []],
    qcL: ['o', 'ربع دائرة (المركز يسار)', []],
    qcR: ['o', 'ربع دائرة (المركز يمين)', []],
    tri: ['t', 'مثلث متساوي الساقين', []],
    triR: ['t', 'مثلث قائم يمين', []],
    triL: ['t', 'مثلث قائم يسار', []],
    triX: ['t', 'مثلث مايل', [['a', 'مكان الراس من اليسار', (W) => Math.round(W * .7)]]],
    triD: ['t', 'مثلث مقلوب', []]
  };
  function shapeEdges(W, H, sh) {
    const k = sh.k, P = SHAPE_LIB[k] || ['', '', []], v = key => { const d = (P[2].find(x => x[0] === key) || [])[2]; const x = sh[key] != null && sh[key] !== '' ? +sh[key] : d ? d(W, H) : 0; return x; };
    const E = [], L = (a, b) => E.push({ p: [a, b], arc: false });
    const A = (cx, cy, rx, ry, a0, a1, n) => { n = n || Math.max(12, Math.round(Math.abs(a1 - a0) / 4)); const p = []; for (let i = 0; i <= n; i++) { const t = (a0 + (a1 - a0) * i / n) * Math.PI / 180; p.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)]); } E.push({ p, arc: true }); };
    const poly = pts => pts.forEach((p, i) => L(p, pts[(i + 1) % pts.length]));
    const cl = (x, a, b) => Math.max(a, Math.min(b, x));
    const a = v('a'), hs = cl(v('hs'), 1, H - 1), r = cl(v('r'), 1, Math.min(W, H) / 2), c = cl(v('c'), 1, Math.min(W, H) / 2);
    switch (k) {
      case 'qR': poly([[0, 0], [W, 0], [W - cl(a, 0, W - 50), H], [0, H]]); break;
      case 'qL': poly([[0, 0], [W, 0], [W, H], [cl(a, 0, W - 50), H]]); break;
      case 'qPar': { const d = cl(a, 0, W - 50); poly([[0, 0], [W - d, 0], [W, H], [d, H]]); break; }
      case 'qInv': { const d = cl(a, 0, W / 2 - 25); poly([[d, 0], [W - d, 0], [W, H], [0, H]]); break; }
      case 'trap': { const d = cl(a, 0, W / 2 - 25); poly([[0, 0], [W, 0], [W - d, H], [d, H]]); break; }
      case 'rakeR': poly([[0, 0], [W, 0], [W, H], [0, hs]]); break;
      case 'rakeL': poly([[0, 0], [W, 0], [W, hs], [0, H]]); break;
      case 'diamond': poly([[W / 2, 0], [W, H / 2], [W / 2, H], [0, H / 2]]); break;
      case 'qArchL': L([0, 0], [W, 0]); L([W, 0], [W, H]); A(W, hs, W, H - hs, 90, 180); L([0, hs], [0, 0]); break;
      case 'qArchR': L([0, 0], [W, 0]); L([W, 0], [W, hs]); A(0, hs, W, H - hs, 0, 90); L([0, H], [0, 0]); break;
      case 'gothic': { const ry = (H - hs) / Math.sin(Math.PI / 3); L([0, 0], [W, 0]); L([W, 0], [W, hs]); A(0, hs, W, ry, 0, 60); A(W, hs, W, ry, 120, 180); L([0, hs], [0, 0]); break; }
      case 'ell': L([0, 0], [W, 0]); L([W, 0], [W, hs]); A(W / 2, hs, W / 2, H - hs, 0, 180); L([0, hs], [0, 0]); break;
      case 'dome': L([0, 0], [W, 0]); A(W / 2, 0, W / 2, H, 0, 180); break;
      case 'f4': L([r, 0], [W - r, 0]); A(W - r, r, r, r, -90, 0); L([W, r], [W, H - r]); A(W - r, H - r, r, r, 0, 90); L([W - r, H], [r, H]); A(r, H - r, r, r, 90, 180); L([0, H - r], [0, r]); A(r, r, r, r, 180, 270); break;
      case 'fB': L([r, 0], [W - r, 0]); A(W - r, r, r, r, -90, 0); L([W, r], [W, H]); L([W, H], [0, H]); L([0, H], [0, r]); A(r, r, r, r, 180, 270); break;
      case 'fL': L([r, 0], [W, 0]); L([W, 0], [W, H]); L([W, H], [r, H]); A(r, H - r, r, r, 90, 180); L([0, H - r], [0, r]); A(r, r, r, r, 180, 270); break;
      case 'fR': L([0, 0], [W - r, 0]); A(W - r, r, r, r, -90, 0); L([W, r], [W, H - r]); A(W - r, H - r, r, r, 0, 90); L([W - r, H], [0, H]); L([0, H], [0, 0]); break;
      case 'fTL': L([0, 0], [W, 0]); L([W, 0], [W, H]); L([W, H], [r, H]); A(r, H - r, r, r, 90, 180); L([0, H - r], [0, 0]); break;
      case 'fTR': L([0, 0], [W, 0]); L([W, 0], [W, H - r]); A(W - r, H - r, r, r, 0, 90); L([W - r, H], [0, H]); L([0, H], [0, 0]); break;
      case 'pill': { const R = Math.min(W, H) / 2; if (W >= H) { L([R, 0], [W - R, 0]); A(W - R, R, R, R, -90, 90); L([W - R, H], [R, H]); A(R, R, R, R, 90, 270); } else { A(R, H - R, R, R, 0, 180); L([0, H - R], [0, R]); A(R, R, R, R, 180, 360); L([W, R], [W, H - R]); } break; }
      case 'gable': poly([[0, 0], [W, 0], [W, hs], [W / 2, H], [0, hs]]); break;
      case 'cT': poly([[0, 0], [W, 0], [W, H - c], [W - c, H], [c, H], [0, H - c]]); break;
      case 'c4': poly([[c, 0], [W - c, 0], [W, c], [W, H - c], [W - c, H], [c, H], [0, H - c], [0, c]]); break;
      case 'cTL': poly([[0, 0], [W, 0], [W, H], [c, H], [0, H - c]]); break;
      case 'cTR': poly([[0, 0], [W, 0], [W, H - c], [W - c, H], [0, H]]); break;
      case 'cBL': poly([[c, 0], [W, 0], [W, H], [0, H], [0, c]]); break;
      case 'cBR': poly([[0, 0], [W - c, 0], [W, c], [W, H], [0, H]]); break;
      case 'circle': A(W / 2, H / 2, W / 2, H / 2, -90, 270, 90); break;
      case 'halfB': A(W / 2, H, W / 2, H, 180, 360); L([W, H], [0, H]); break;
      case 'segT': case 'segB': { const R = (W * W / 4 + H * H) / (2 * H), t = Math.asin(Math.min(1, W / 2 / R)) * 180 / Math.PI;
        if (k === 'segT') { L([0, 0], [W, 0]); A(W / 2, H - R, R, R, 90 - t, 90 + t); } else { A(W / 2, R, R, R, 270 - t, 270 + t); L([W, H], [0, H]); } break; }
      case 'lens': { const h = H / 2, R = (W * W / 4 + h * h) / (2 * h), t = Math.asin(Math.min(1, W / 2 / R)) * 180 / Math.PI; A(W / 2, R, R, R, 270 - t, 270 + t); A(W / 2, H - R, R, R, 90 - t, 90 + t); break; }
      case 'qcL': L([0, 0], [W, 0]); A(0, 0, W, H, 0, 90); L([0, H], [0, 0]); break;
      case 'qcR': L([0, 0], [W, 0]); L([W, 0], [W, H]); A(W, 0, W, H, 90, 180); break;
      case 'tri': poly([[0, 0], [W, 0], [W / 2, H]]); break;
      case 'triR': poly([[0, 0], [W, 0], [W, H]]); break;
      case 'triL': poly([[0, 0], [W, 0], [0, H]]); break;
      case 'triX': poly([[0, 0], [W, 0], [cl(a, 0, W), H]]); break;
      case 'triD': poly([[W / 2, 0], [W, H], [0, H]]); break;
      default: poly([[0, 0], [W, 0], [W, H], [0, H]]);
    }
    return E;
  }
  // the outline as one closed point list (counter-clockwise), and the same outline moved in by o mm (frame width, glass line…)
  function shapePoly(W, H, sh, o) {
    const pts = []; for (const e of shapeEdges(W, H, sh)) for (let i = 0; i < e.p.length - 1; i++) pts.push(e.p[i]);
    const q = pts.filter((p, i) => { const n = pts[(i + 1) % pts.length]; return Math.hypot(n[0] - p[0], n[1] - p[1]) > .01; });
    let ar = 0; q.forEach((p, i) => { const n = q[(i + 1) % q.length]; ar += p[0] * n[1] - n[0] * p[1]; }); if (ar < 0) q.reverse();
    if (!o) return q;
    const N = q.length, ln = i => { const a = q[i], b = q[(i + 1) % N], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l; return { p: [a[0] + nx * o, a[1] + ny * o], d: [dx / l, dy / l] }; };
    return q.map((_, i) => { const A1 = ln((i - 1 + N) % N), B1 = ln(i), den = A1.d[0] * B1.d[1] - A1.d[1] * B1.d[0];
      if (Math.abs(den) < 1e-6) return [q[i][0] + (B1.p[0] - q[i][0]), q[i][1] + (B1.p[1] - q[i][1])];
      const t = ((B1.p[0] - A1.p[0]) * B1.d[1] - (B1.p[1] - A1.p[1]) * B1.d[0]) / den; return [A1.p[0] + A1.d[0] * t, A1.p[1] + A1.d[1] * t]; });
  }

  function makeLib(L, overrides) {
    overrides = overrides || {};
    const prof = L.profiles;
    const sys = Object.fromEntries(L.systems.map(s => [s.id, s]));
    const partsBy = {};
    for (const p of L.parts) (partsBy[p.profile] = partsBy[p.profile] || []).push(p);
    const glass = Object.fromEntries(L.glasses.map(g => [g.name, g]));
    const S = L.settings;
    const amk = L.systems.find(s => /^AMKAN$/i.test(s.name)) || L.systems[0];
    const kickFallback = (() => { for (const x of (amk ? amk.profiles : [])) { const p = prof[x.id]; if (p && (p.type === 'PaKhor' || p.type === 'Threshold')) return p; } return Object.values(prof).find(p => p.type === 'PaKhor') || null; })();
    const overhungFallback = Object.values(prof).find(p => p.type === 'Overhung' && /12384/.test(p.name)) || Object.values(prof).find(p => p.type === 'Overhung') || null;
    return {
      L, prof, sys, glass, S, overrides, kickFallback, overhungFallback,
      part(profileId, colorId) {
        const list = partsBy[profileId] || [];
        const p = list.find(x => x.color === colorId) || list[0];
        if (!p) return null;
        const o = overrides['part:' + p.id];
        return o != null ? Object.assign({}, p, { price: o }) : p;
      },
      glassPrice(name) {
        if (glass[name] && glass[name]._alias) name = glass[name]._alias; // a renamed glass: old items follow the new name's price
        if (/^\s*none\b/i.test(name || '')) return 0;
        const o = overrides['glass:' + name]; if (o != null && o !== '') return +o; // the manager's own price for this glass
        if (glass[name] && glass[name]._custom && +glass[name].price > 0) return +glass[name].price;
        return +((overrides.gCat || {}).flat) || 14.75; // otherwise the one fixed price per m²
      },
      accPrice(a, sashH, raw) { // raw: the iWinDoor library price (no local price overrides)
        const g = k => { const o = raw ? null : overrides['acc:' + a.id + ':' + k]; return o != null ? o : a[k]; };
        if (a.calc === 'ThreeHeightRange') {
          if (sashH <= +S.WindowShortMediumMargin) return g('short');
          if (sashH <= +S.WindowMediumLongMargin) return g('medium');
          return g('long');
        }
        return g('set');
      },
      pick(sysId, types) {
        const s = sys[sysId]; if (!s) return null;
        for (const t of [].concat(types)) {
          const c = s.profiles.map(x => prof[x.id]).filter(p => p && p.type === t);
          const d = s.profiles.find(x => x.def && prof[x.id] && prof[x.id].type === t);
          if (d) return prof[d.id];
          if (c.length) return c[0];
        }
        return null;
      },
      doorSashFor(s) {
        const ds = Object.values(prof).filter(p => p.type === 'DoorSash');
        const fam = (s.producer || s.name || '').split(/[-\s]/)[0].toLowerCase();
        return ds.find(p => fam && (p.producer || '').toLowerCase().startsWith(fam) && /12553|M005|213|212/.test(p.name)) || ds.find(p => fam && (p.producer || '').toLowerCase().startsWith(fam)) || ds.find(p => /M005/.test(p.name)) || null;
      },
      cwPrice(k) { const o = overrides['cwp:' + k]; return o != null ? o : ((L.cwPrices || {})[k] || 0); },
      weight(id) { const o = overrides['w:' + id]; return o != null ? o : ((prof[id] || {}).weight || 0); },
      acc(fn, s) {
        // a system can name its own accessory set per opening type (custom systems from the admin editor)
        if (s && s.acc && s.acc[fn]) { const own = L.accessories.find(a => a.id === s.acc[fn]); if (own) return own; }
        const list = L.accessories.filter(a => a.fn === fn);
        return list.find(a => a.def) || list[0] || null;
      }
    };
  }

  const FN = {
    fix: 'ثابت', Turn: 'فتح جانبي', TiltTurn: 'فتح وقلاب', PSK: 'سحاب متوازي', Tilt: 'قلاب', Door: 'باب', Sliding: 'سحاب'
  };

  // L-shaped items (شكل L / فراغ بزاوية): one {t:'void'} node in the tree is the empty corner. These helpers find it.
  function voidRect(node, r) {
    if (!node) return null;
    if (node.t === 'void') return r;
    if (node.t !== 'split') return null;
    const V = node.dir === 'V', span = V ? r.x1 - r.x0 : r.y1 - r.y0; let acc = 0; const e = [0];
    for (const a of node.at || []) { acc += +a; if (acc > 0 && acc < span) e.push(acc); } e.push(span);
    for (let i = 0; i < e.length - 1; i++) {
      const rr = V ? { x0: r.x0 + e[i], x1: r.x0 + e[i + 1], y0: r.y0, y1: r.y1 } : { x0: r.x0, x1: r.x1, y0: r.y0 + e[i], y1: r.y0 + e[i + 1] };
      const f = voidRect((node.kids || [])[i], rr); if (f) return f;
    }
    return null;
  }
  // length of a divider side covered by a void (so that part is outer frame, not a mullion)
  function voidCover(node, len, side) {
    if (!node) return 0;
    if (node.t === 'void') return len;
    if (node.t !== 'split') return 0;
    const along = (side === 'L' || side === 'R') ? 'H' : 'V'; // splits running along the divider
    const kids = node.kids || [];
    if (node.dir === along) {
      let acc = 0, sum = 0; const e = [0]; for (const a of node.at || []) { acc += +a; if (acc > 0 && acc < len) e.push(acc); } e.push(len);
      for (let i = 0; i < e.length - 1; i++) sum += voidCover(kids[i], e[i + 1] - e[i], side);
      return sum;
    }
    const k = (side === 'L' || side === 'B') ? kids[0] : kids[kids.length - 1];
    return voidCover(k, len, side);
  }

  // node: {t:'fix'} | {t:'wing',fn} | {t:'slide',n} | {t:'split',dir:'V'|'H',at:[mm...],kids:[...]}
  function compute(lib, item, ctx) {
    ctx = ctx || {};
    const s = lib.sys[item.sys];
    const out = { pieces: [], glass: [], acc: [], conn: [], cells: [], mull: [], warn: [] };
    if (!s) { out.warn.push('النظام غير موجود'); return finish(lib, item, out, ctx); }
    // a system can carry extra profiles (def:false) the user picks per item: another frame (e.g. without architrave) or another T; an item mounted without architrave takes a noLip frame by itself
    const inSys = id => id && lib.prof[id] && s.profiles.some(x => x.id === id) ? lib.prof[id] : null;
    const noLipAll = item.mount === 'out' || item.mount === 'mid' || (Array.isArray(item.noLip) && item.noLip.length >= 4);
    const noLipFr = noLipAll ? (s.profiles.map(x => lib.prof[x.id]).find(p => p && p.type === 'Frame' && p.noLip) || null) : null;
    const frame = inSys(item.frameP) || noLipFr || lib.pick(s.id, 'Frame');
    const mull = inSys(item.mullP) || lib.pick(s.id, 'Mullian') || (s.type === 'TwoRailSliding' ? lib.pick(s.id, 'Frame') : null); // sliding: fixed transom/mullion made from the frame profile
    const winSash = lib.pick(s.id, 'WindowSash');
    const doorSash = lib.pick(s.id, 'DoorSash') || lib.doorSashFor(s) || lib.pick(s.id, 'WindowSash'); // systems without a door sash borrow their family's (Balexco 12553, else AMKAN M005)
    const overhung = lib.pick(s.id, 'Overhung') || lib.overhungFallback || null;
    const bead = lib.pick(s.id, ['DoubleGlazingBead', 'SingleGlazingBead']);
    const cap = lib.pick(s.id, 'SlidingSashCap');
    const W = +item.W, H = +item.H;
    const weld = s.welding ? 2 * (+lib.S.WeldTolerance || 0) : 0;
    const gTol = +lib.S.GlassTolerance || 0;
    const add = (p, len, n, ang, role) => { if (p && len > 0) out.pieces.push({ prof: p.id, len: Math.round(len), n, ang, role }); };
    const fH = frame ? frame.H2 : 0, mH = mull ? mull.H2 : 0;

    if (s.type === 'Folding') return computeFold(lib, item, s, out, ctx);
    if (s.type === 'Frameless') return computeFrameless(lib, item, s, out, ctx);
    if (s.type === 'Pipes') return computePipes(lib, item, s, out, ctx);
    if (s.type === 'CurtainWall' && item.sky) return computeSky(lib, item, s, out, ctx);
    if (s.type === 'CurtainWall') return computeCW(lib, item, s, out, ctx);
    // frame lip (حاجب, iWinDoor H1) on each side; outward installation can drop it on any side
    const lip = frame ? (frame.H1 || 0) : 0, no = new Set(item.noLip || []);
    // door bottom (أسفل الباب): no bottom frame, door leaves run down to the floor minus a gap; on by default when a door touches the bottom
    const touchesDoor = n => !n ? false : n.t === 'wing' ? n.fn === 'Door' : n.t === 'split' ? (n.dir === 'H' ? touchesDoor(n.kids && n.kids[0]) : (n.kids || []).some(touchesDoor)) : false;
    const db = item.db || {}, dbOn = db.on != null ? !!db.on : touchesDoor(item.tree), dbGap = db.gap != null ? +db.gap : 30;
    out.doorBottom = dbOn ? { gap: dbGap } : null;
    const sh = item.shape, shaped = !!(sh && sh.type);
    // which outer-frame sides exist (بدون إطار: any side can be dropped; door bottom drops the bottom)
    const nf = new Set(shaped ? [] : (item.noFrame || [])); if (dbOn && !shaped) nf.add('B');
    const fr = k => !nf.has(k), has = k => fr(k) && !no.has(k) ? 1 : 0;
    out.frameSides = { T: fr('T'), B: fr('B'), L: fr('L'), R: fr('R') };
    if (sh && sh.type === 'L') { const vr = voidRect(item.tree, { x0: 0, y0: 0, x1: W, y1: H }); out.notch = vr ? { x0: vr.x0, y0: vr.y0, x1: vr.x1, y1: vr.y1 } : null; }
    if (!shaped && nf.size) {
      // per side: a mitred end (45°) only where the neighbouring side also has frame, otherwise a square cut
      const end = (a, b) => (fr(a) ? '45' : '90') + '/' + (fr(b) ? '45' : '90'), wl = (a, b) => (fr(a) ? weld / 2 : 0) + (fr(b) ? weld / 2 : 0);
      for (const k of ['T', 'B']) if (fr(k)) add(frame, W + lip * (has('L') + has('R')) + wl('L', 'R'), 1, end('L', 'R'), 'إطار');
      for (const k of ['L', 'R']) if (fr(k)) add(frame, H + lip * (has('T') + has('B')) + wl('T', 'B'), 1, end('T', 'B'), 'إطار');
      if (dbOn && db.threshold) { const to = lib.overrides['thr:' + s.id]; const th = to === 'none' ? null : (to && lib.prof[to]) || lib.pick(s.id, 'Threshold'); if (th) add(th, W, 1, '90/90', 'عتبة'); else out.warn.push('ما فيه قطاع عتبة لهالنظام — اختاره من الاعدادات'); }
    } else if (sh && sh.type === 'L' && out.notch) {
      // L shape: six mitred frame sides — the outline of the rectangle with the empty corner cut out
      const n = out.notch, nw = n.x1 - n.x0, nh = n.y1 - n.y0;
      add(frame, W + weld, 1, '45/45', 'إطار'); add(frame, W - nw + weld, 1, '45/45', 'إطار');
      add(frame, H + weld, 1, '45/45', 'إطار'); add(frame, H - nh + weld, 1, '45/45', 'إطار');
      add(frame, nw + weld, 1, '45/45', 'إطار (الفراغ)'); add(frame, nh + weld, 1, '45/45', 'إطار (الفراغ)');
    } else if (sh && sh.type === 'arch') {
      // segmental arch: straight sides up to the springing line (hs), curved head
      const hs = Math.min(+sh.hs || H, H), sg = H - hs, rr = (W * W / 4 + sg * sg) / (2 * Math.max(sg, 1)), arc = 2 * rr * Math.asin(Math.min(1, (W / 2) / rr));
      add(frame, W + lip * (has('L') + has('R')) + weld, 1, '45/45', 'إطار');
      add(frame, hs + lip * (has('B') + has('T')) + weld, 2, '45/90', 'إطار');
      add(frame, arc + 2 * lip + weld, 1, 'مقوس', 'إطار مقوس');
      out.bend = (out.bend || 0) + arc;
    } else if (sh && sh.type === 'poly') {
      // any outline from the gallery: one frame piece per side, mitred at half the corner angle; curved sides are bent pieces
      const ed = shapeEdges(W, H, sh), len = e2 => e2.p.reduce((a2, p, i) => i ? a2 + Math.hypot(p[0] - e2.p[i - 1][0], p[1] - e2.p[i - 1][1]) : 0, 0);
      const dir = (e2, end) => { const p = e2.p, a2 = end ? p[p.length - 2] : p[0], b2 = end ? p[p.length - 1] : p[1]; return Math.atan2(b2[1] - a2[1], b2[0] - a2[0]); };
      const cut = (e1, e2) => { let t = Math.abs(dir(e2, false) - dir(e1, true)) * 180 / Math.PI; if (t > 180) t = 360 - t; const m = Math.round((180 - t) / 2); return Math.abs(m - 90) <= 3 ? 90 : Math.abs(m - 45) <= 1 ? 45 : m; }; // half the inside angle
      const n2 = ed.length; out._pc = ed.map((e2, i) => e2.arc ? 'مقوس' : (k => k.map(x => x === 90 ? '90' : x).join('/'))([cut(ed[(i - 1 + n2) % n2], e2), cut(e2, ed[(i + 1) % n2])]));
      if (n2 === 1) { add(frame, len(ed[0]) + weld, 1, 'مقوس', 'إطار مقوس (حلقة)'); out.bend = (out.bend || 0) + len(ed[0]); }
      else ed.forEach((e2, i) => { const pv = ed[(i - 1 + n2) % n2], nx = ed[(i + 1) % n2], L2 = len(e2), a1 = cut(pv, e2), a2 = cut(e2, nx);
        if (e2.arc) { add(frame, L2 + weld, 1, 'مقوس', 'إطار مقوس'); out.bend = (out.bend || 0) + L2; }
        else add(frame, L2 + weld, 1, (a1 === 90 ? '90' : a1) + '/' + (a2 === 90 ? '90' : a2), 'إطار'); });
    } else if (sh && sh.type === 'round') {
      // rounded top corners (radius R) with a straight head between them
      const R = Math.min(+sh.r || 0, W / 2, H);
      add(frame, W + lip * (has('L') + has('R')) + weld, 1, '45/45', 'إطار');
      add(frame, H - R + lip * has('B') + weld, 2, '45/90', 'إطار');
      add(frame, W - 2 * R + Math.PI * R + weld, 1, 'مقوس', 'إطار مقوس');
      out.bend = (out.bend || 0) + Math.PI * R;
    } else {
      add(frame, W + lip * (has('L') + has('R')) + weld, 2, '45/45', 'إطار');
      add(frame, H + lip * (has('T') + has('B')) + weld, 2, '45/45', 'إطار');
    }
    // corner pieces (401…): 4 for the frame and 4 for every leaf — a door frame too, even though its bottom is the threshold/kick (Amkan: single door 8, double door 12)
    const hasDoor = (function f(n) { return !!n && (n.t === 'wing' && n.fn === 'Door' || (n.kids || []).some(f)); })(item.tree);
    const fCorners = sh && sh.type === 'L' && out.notch ? 6 : hasDoor && fr('T') && fr('L') && fr('R') ? 4 : [['T', 'L'], ['T', 'R'], ['B', 'L'], ['B', 'R']].filter(([a, b]) => fr(a) && fr(b)).length;
    // Amkan's own rubber list (code per system): when the app gives one for this system it replaces the iWinDoor gasket profiles
    const RB = api.rubber ? api.rubber(s, item) : null; out.rub = [];
    const rub = (code, mm, where) => { if (code && mm > 0) out.rub.push({ code, m: mm / 1000, where }); };
    const gaskets = RB ? [] : s.gaskets.map(g => ({ g, p: lib.prof[g.profile] })).filter(x => x.p);
    const gasIw = s.gaskets.map(g => ({ g, p: lib.prof[g.profile] })).filter(x => x.p); out.iwGas = []; // iWinDoor's own gasket list: kept for the iWinDoor price even when Amkan's rubber list replaces it
    const addGasket = (type, perim) => { for (const { g, p } of gaskets) if (g.type === type && g.factor > 0) add(p, perim * g.factor, 1, '—', 'جلدة'); for (const { g, p } of gasIw) if (g.type === type && g.factor > 0 && perim > 0) out.iwGas.push({ prof: p.id, name: p.name, m: perim * g.factor / 1000 }); };
    addGasket('Frame', (fr('T') ? W : 0) + (fr('B') ? W : 0) + (fr('L') ? H : 0) + (fr('R') ? H : 0));
    corners(frame, fCorners);

    function corners(p, n) {
      if (!p) return;
      for (const x of s.pieces) {
        const pc = lib.L.pieces[x.id]; if (!pc || x.profile !== p.id) continue;
        if (pc.type === 'CornerJoin') { const o = lib.overrides['pc:' + pc.id]; out.conn.push({ name: pc.name, code: pc.code || '', n: n * x.factor, price: o != null ? +o : pc.price, sk: 'pc:' + pc.id }); }
      }
    }
    function mullConn(p, n) {
      if (!p) return;
      for (const x of s.pieces) {
        const pc = lib.L.pieces[x.id]; if (!pc || pc.type !== 'MullianConnector') continue;
        if (x.profile === p.id || !x.profile) out.conn.push({ name: pc.name, n: n * x.factor, price: pc.price });
      }
    }
    const ded = e => e === 'frame' ? fH : e === 'mull' ? mH / 2 : 0; // 'floor' (door bottom) and 'none' (no frame) = 0
    const dd = (r, sd) => r[sd] === 'mull' && r['m' + sd] != null ? r['m' + sd] / 2 : ded(r[sd]); // a side on a mullion that has its own profile (node.mp)

    // a shaped (poly) item that is one single leaf or pane: sash and beads follow the outline too — one piece per side, scaled to the inset outline
    const polyOne = sh && sh.type === 'poly' && item.tree && (item.tree.t === 'wing' || item.tree.t === 'fix') && !item.tree.pair;
    const perim = q => q.reduce((a2, p, i) => a2 + Math.hypot(q[(i + 1) % q.length][0] - p[0], q[(i + 1) % q.length][1] - p[1]), 0);
    function polyPieces(prof, off, role) {
      if (!prof) return; const ed = shapeEdges(W, H, sh), k = perim(shapePoly(W, H, sh, off)) / Math.max(1, perim(shapePoly(W, H, sh, 0)));
      ed.forEach((e2, i) => { const L2 = e2.p.reduce((a2, p, j) => j ? a2 + Math.hypot(p[0] - e2.p[j - 1][0], p[1] - e2.p[j - 1][1]) : 0, 0) * k;
        add(prof, L2 + (role === 'خرزة' ? 0 : weld), 1, (out._pc || [])[i] || '45/45', role + (e2.arc ? ' مقوسة' : '')); if (e2.arc) out.bend = (out.bend || 0) + L2; });
    }
    function glazing(cw, ch, label, path, pi, door) {
      const bd0 = bead ? 2 * Math.max(0, (bead.H2 || 0) - 2) : 0;
      const gw = cw - bd0 + 2 * BITE - gTol, gh = ch - bd0 + 2 * BITE - gTol;
      out.glass.push(Object.assign({ name: item.glass, w: Math.round(gw), h: Math.round(gh), label, path: path ? path.join('.') : '' }, pi != null ? { pi } : {}));
      const bd = bead ? 2 * Math.max(0, (bead.H2 || 0) - 2) : 0;
      if (polyOne && (!path || !path.length)) polyPieces(bead, (W - cw) / 2 + bd / 2, 'خرزة');
      else { add(bead, cw - bd, 2, '45/45', 'خرزة');
      add(bead, ch - bd, 2, '45/45', 'خرزة'); }
      addGasket('InnerGlazingBead', 2 * (gw + gh));
      if (RB) { rub(door && RB.glassD ? RB.glassD : RB.glass, 2 * (gw + gh), 'زجاج'); out.sil = (out.sil || 0) + 2 * (gw + gh) / 1000; } // outside of the glass: silicone, no rubber
    }

    // door kick (bottom rail, كعب): system's own Bottom Door / Threshold profile, or the chosen/global fallback
    const kickO = lib.overrides['kick:' + s.id];
    const kickP = (kickO && lib.prof[kickO]) || lib.pick(s.id, ['PaKhor', 'Threshold']) || lib.kickFallback || null;
    function sash(p, sw, sh, fn, kick, path, inner, cell) {
      const useKick = kick && kickP;
      if (polyOne && !useKick && (!path || !path.length)) polyPieces(p, (W - sw) / 2, 'ضلفة');
      else { add(p, sw + weld, useKick ? 1 : 2, '45/45', 'ضلفة');
      add(p, sh + (useKick ? weld / 2 : weld), 2, useKick ? '45/90' : '45/45', 'ضلفة'); }
      addGasket('OuterSash', 2 * (sw + sh));
      addGasket('MiddleSash', 2 * (sw + sh));
      if (RB) { const dr = /Door/.test(fn || ''); rub(RB.frame, 2 * (sw + sh), 'إطار'); rub(dr ? RB.sashD : RB.sashW, 2 * (sw + sh), 'ضلفة'); rub(RB.water, 2 * (sw + sh), 'ماء'); if (dr) rub(RB.floor, sw, 'تحت الباب'); }
      corners(p, 4);
      const a = lib.acc(fn, s);
      if (a) out.acc.push({ name: a.name, n: 1, price: lib.accPrice(a, sh), iw: lib.accPrice(a, sh - 2 * Math.max(0, (s.sashTol || 0) - 7), true) }); // iw: iWinDoor set price, picked by the opening height
      const ph = p ? p.H2 : 0;
      let kh = 0;
      if (useKick) { kh = Math.max(0, (kickP.H2 || 0) - ph); add(kickP, sw - 2 * (ph + (p ? p.H1 || 0 : 0)), 1, '90/90', 'كعب باب'); }
      const gw0 = sw - 2 * ph, gh0 = sh - 2 * ph - kh;
      if (cell) cell.clear = { w: gw0, h: gh0, ph, kh };
      if (inner && inner.at && inner.at.length && mull) {
        // glazing bars inside the leaf (قواطع داخل الدرفة): system mullion between sash rails, glass split per pane
        const V = inner.dir !== 'H', span = V ? gw0 : gh0, other = V ? gh0 : gw0, mh = mull.H2 || 0;
        const edges = [0]; let acc = 0; for (const a of inner.at) { acc += +a; if (acc > 0 && acc < span) edges.push(acc); } edges.push(span);
        add(mull, other, edges.length - 2, '90/90', 'قاطع درفة');
        mullConn(mull, 2 * (edges.length - 2));
        for (let i = 0; i < edges.length - 1; i++) {
          const seg = edges[i + 1] - edges[i] - (i > 0 ? mh / 2 : 0) - (i < edges.length - 2 ? mh / 2 : 0);
          if (V) glazing(seg, gh0, FN[fn] || fn, path, i, /Door/.test(fn || '')); else glazing(gw0, seg, FN[fn] || fn, path, i, /Door/.test(fn || ''));
        }
        if (cell) cell.inner = { dir: V ? 'V' : 'H', edges, mh };
      } else glazing(gw0, gh0, FN[fn] || fn, path, null, /Door/.test(fn || ''));
      return kh;
    }

    function walk(node, r, path) {
      if (node && node.t === 'void') { out.cells.push({ path, r, t: 'void' }); return; }
      const cw = (r.x1 - r.x0) - dd(r, 'L') - dd(r, 'R');
      const ch = (r.y1 - r.y0) - dd(r, 'T') - dd(r, 'B');
      if (!node || node.t === 'fix') {
        out.cells.push({ path, r, t: 'fix' });
        glazing(cw - 2 * (s.fixGlassTol || 0) * 0, ch, 'ثابت', path);
        return;
      }
      if (node.t === 'wing' && node.pair) {
        // double leaf (French) without a mullion: two leaves meeting on an Overhung (T) profile; active leaf carries the handle
        const p = node.fn === 'Door' ? doorSash : winSash;
        const tol = Math.max(0, (s.sashTol || 0) - 7);
        const floor = r.B === 'floor' && node.fn === 'Door';
        const sw = (cw + 2 * tol) / 2, sh = floor ? (r.y1 - r.y0) - dd(r, 'T') + tol - (out.doorBottom ? out.doorBottom.gap : 30) : ch + 2 * tol, mx = (r.x0 + r.x1) / 2, act = node.active === 'L' ? 'L' : 'R';
        const isDoor = node.fn === 'Door', kick = isDoor && node.kick !== false;
        const left = { path, r: Object.assign({}, r, { x1: mx, R: 'meet' }), t: 'wing', fn: act === 'L' ? node.fn : (node.fn === 'TiltTurn' ? 'Turn' : node.fn), side: 'L', passive: act !== 'L', half: 'L' };
        const right = { path, r: Object.assign({}, r, { x0: mx, L: 'meet' }), t: 'wing', fn: act === 'R' ? node.fn : (node.fn === 'TiltTurn' ? 'Turn' : node.fn), side: 'R', passive: act !== 'R', half: 'R' };
        left.floor = right.floor = floor;
        if (isDoor && node.closer) left.closer = right.closer = node.closer;
        if (node.lock) (act === 'L' ? left : right).lock = node.lock; // lock type on the active leaf
        if (node.hstyle) (act === 'L' ? left : right).hstyle = node.hstyle; // special handle on the active leaf // door closer (دفاش) on each leaf
        left.lw = right.lw = Math.round(sw); left.lh = right.lh = Math.round(sh); // leaf size, for the drawing rules
        out.cells.push(left, right);
        left.kick = sash(p, sw, sh, left.fn, kick, path);
        right.kick = sash(p, sw, sh, right.fn, kick, path);
        add(overhung, sh - (kick ? 0 : 0), 1, '90/90', 'مقص (أوفرهنق)');
        return;
      }
      if (node.t === 'wing') {
        const cell = { closer: node.fn === 'Door' ? node.closer : undefined, hstyle: node.hstyle, lock: node.lock, path, r, t: 'wing', fn: node.fn, side: node.fn === 'Tilt' ? (node.side || 'B') : (node.side === 'L' ? 'L' : 'R'), hside: node.hside || 'R', htype: node.htype || 'catch', passive: !!node.passive };
        out.cells.push(cell);
        const p = node.fn === 'Door' ? doorSash : winSash;
        const tol = Math.max(0, (s.sashTol || 0) - 7);
        const floor = r.B === 'floor' && node.fn === 'Door';
        cell.floor = floor;
        const shh = floor ? (r.y1 - r.y0) - dd(r, 'T') + tol - (out.doorBottom ? out.doorBottom.gap : 30) : ch + 2 * tol;
        cell.lw = Math.round(cw + 2 * tol); cell.lh = Math.round(shh);
        cell.sashBox = { x0: r.x0 + dd(r, 'L') - tol, y0: floor ? (out.doorBottom ? out.doorBottom.gap : 30) : r.y0 + dd(r, 'B') - tol, w: cw + 2 * tol, h: shh };
        cell.kick = sash(p, cw + 2 * tol, shh, node.fn, node.fn === 'Door' && node.kick !== false, path, node.inner, cell);
        if (cell.inner) {
          // absolute positions of the bars, so the drawing, dimensions and drag share one geometry
          const c = cell.clear, gx = cell.sashBox.x0 + c.ph, gy = cell.sashBox.y0 + c.ph + c.kh;
          cell.inner.edges.slice(1, -1).forEach((v, k) => out.mull.push({ dir: cell.inner.dir, at: (cell.inner.dir === 'V' ? gx : gy) + v, r: { x0: gx, x1: gx + c.w, y0: gy, y1: gy + c.h, L: '', R: '', T: '', B: '' }, path, k, inner: true }));
        }
        return;
      }
      if (node.t === 'slide') {
        const n = Math.max(2, (Array.isArray(node.cfg) && node.cfg.length) || node.n || 2);
        // cfg: one letter per panel — R moves right, L moves left, F fixed panel (no rollers/lock)
        const cfg = Array.isArray(node.cfg) && node.cfg.length === n ? node.cfg : null;
        const scell = { path, r, t: 'slide', n, cfg, lhs: node.lhs, hio: node.hio };
        out.cells.push(scell);
        const sp = winSash;
        const ov = s.slideOverlap || 0;
        const sw = (cw + (n - 1) * ov) / n + ov;
        const sh = ch + 2 * (sp ? sp.H3 : 0);
        scell.lw = Math.round(sw); scell.lh = Math.round(sh);
        for (let i = 0; i < n; i++) {
          add(sp, sw, 2, '90/90', 'ضلفة سحاب');
          add(sp, sh, 2, '90/90', 'ضلفة سحاب');
          corners(sp, 4);
          if (/^Balexco-Sliding/i.test(s.name || '')) {
            // Balexco sliding: real pieces per moving sash (Amkan) instead of iWinDoor's 25 KD «Sliding» set
            if (!(cfg && cfg[i] === 'F')) for (const [code, name, q, pr] of [['SLIDING TIRES', 'عجل سحاب', 2, 0.284], ['JS-88001', 'ستراكر / قفل العجل', 1, 0.227], /KeyLock/i.test(s.name) ? ['2883', 'مسكة سحاب بمفتاح', 1, 4.5] : ['2988', 'مسكة سحاب', 1, 1.566], ['G95.45CK', 'فرشة (م) — محيط الضلفة', Math.round(2 * (sw + sh)) / 1000, 0.35]])
              out.acc.push({ name, code, n: q, price: pr, fixed: 1, bxSlide: 1 });
          } else {
          const a = lib.acc('Sliding', s);
          if (a && !(cfg && cfg[i] === 'F')) out.acc.push({ name: a.name, n: 1, price: lib.accPrice(a, sh), iw: lib.accPrice(a, sh, true) });
          }
          const ph = sp ? sp.H2 : 0;
          const gw = sw - 2 * ph + 2 * BITE - gTol, gh = sh - 2 * ph + 2 * BITE - gTol;
          out.glass.push({ name: item.glass, w: Math.round(gw), h: Math.round(gh), label: 'سحاب', path: path.join('.') });
          addGasket('InnerGlazingBead', 2 * (gw + gh));
        }
        if (cap) add(cap, sh, n - 1 > 0 ? 2 * (n - 1) : 0, '90/90', 'إنترلوك');
        return;
      }
      if (node.t === 'split') {
        const V = node.dir === 'V';
        const span = V ? r.x1 - r.x0 : r.y1 - r.y0;
        let pos = [], acc = 0;
        for (const a of node.at) { acc += +a; if (acc > 0 && acc < span) pos.push(acc); }
        const edges = [0, ...pos, span];
        node.kids = node.kids || [];
        const full = V ? r.y1 - r.y0 : r.x1 - r.x0, vc = [];
        pos.forEach((pp, k) => {
          // part of this divider that borders the empty corner is outer frame (already counted), not a mullion
          const cov = Math.max(voidCover(node.kids[k], full, V ? 'R' : 'T'), voidCover(node.kids[k + 1], full, V ? 'L' : 'B'));
          vc[k] = cov;
          const len = (V ? (r.y1 - r.y0) - dd(r, 'T') - dd(r, 'B') : (r.x1 - r.x0) - dd(r, 'L') - dd(r, 'R')) - cov;
          const mk = inSys(node.mp && node.mp[k]) || mull; // this one mullion can have its own profile
          if (len > 1 && mk) { add(mk, len, 1, '90/90', 'قاطع'); mullConn(mk, 2); }
          if (cov < full - 1) out.mull.push({ dir: node.dir, at: (V ? r.x0 : r.y0) + pp, r, path, k, prof: mk ? mk.id : null });
        });
        const eT = k => vc[k] > full / 2 ? 'frame' : 'mull', mhK = k => { const p = node.mp && inSys(node.mp[k]); return p && vc[k] <= full / 2 ? p.H2 : null; };
        for (let i = 0; i < edges.length - 1; i++) {
          const k = node.kids[i] || (node.kids[i] = { t: 'fix' });
          const rr = V
            ? { x0: r.x0 + edges[i], x1: r.x0 + edges[i + 1], y0: r.y0, y1: r.y1, L: i ? eT(i - 1) : r.L, R: i < edges.length - 2 ? eT(i) : r.R, T: r.T, B: r.B, mL: i ? mhK(i - 1) : r.mL, mR: i < edges.length - 2 ? mhK(i) : r.mR, mT: r.mT, mB: r.mB }
            : { y0: r.y0 + edges[i], y1: r.y0 + edges[i + 1], x0: r.x0, x1: r.x1, B: i ? eT(i - 1) : r.B, T: i < edges.length - 2 ? eT(i) : r.T, L: r.L, R: r.R, mB: i ? mhK(i - 1) : r.mB, mT: i < edges.length - 2 ? mhK(i) : r.mT, mL: r.mL, mR: r.mR };
          walk(k, rr, path.concat(i));
        }
        node.kids.length = edges.length - 1;
      }
    }
    walk(item.tree, { x0: 0, y0: 0, x1: W, y1: H, L: fr('L') ? 'frame' : 'none', R: fr('R') ? 'frame' : 'none', T: fr('T') ? 'frame' : 'none', B: fr('B') ? 'frame' : 'floor' }, []);
    if (/SL ?38T/i.test(s.name || '') && item.tree && !(item.shape && item.shape.type)) { // SL38T: maker's cut sheet; with a fanlight on top (SL38T-K) the sliding part is cut on its own height
      const tr = item.tree, top = tr.t === 'split' && tr.dir === 'H' && tr.kids && tr.kids[0] && tr.kids[0].t === 'slide' && (tr.at || []).length === 1 ? tr : null, sl = tr.t === 'slide' ? tr : top ? tr.kids[0] : null;
      if (sl && [2, 3].includes(+sl.n || 2)) sl38Sheet(lib, item, out, W, top ? +top.at[0] : H, sl, top ? { h: H - +top.at[0], node: top.kids[1] } : null); }
    decoBars(lib, item, out);
    return finish(lib, item, out, ctx);
  }

  // ---- curtain wall (stick system): CAP = pressure plate + cover cap, SSG = structural silicone glazing ----
  // ---------- folding door (فولدنق) — e.g. JY-80: frame on 3 sides + low rail, n leaves folding to the left (k) and/or right (n-k) ----------
  function foldCfg(item) {
    const t = item.tree && item.tree.t === 'fold' ? item.tree : null, W = +item.W;
    const n = Math.max(2, Math.min(10, t ? +t.n || 3 : Math.max(2, Math.ceil(W / 900))));
    const k0 = Math.max(0, Math.min(n, t && t.k != null ? +t.k : n));
    const k = n % 2 === 0 ? (k0 === 0 || k0 === n ? k0 : n / 2) : k0; // even count: half left + half right, or all to one side — never an uneven split
    // handles per leaf: '' none, 'both' inside+outside, 'out', 'in'. Default: the lead leaf of each group, both sides
    // the lead leaf of each group always has the main door handle; these are the extra curved handles, only where the user puts them
    const h = Array.from({ length: n }, (_, j) => t && Array.isArray(t.h) ? (t.h[j] || '') : '');
    const hp = Array.from({ length: n }, (_, j) => t && Array.isArray(t.hp) ? (t.hp[j] || '') : ''); // handle side per leaf: 'L' | 'R' | '' (auto)
    const hk = Array.from({ length: n }, (_, j) => !!(t && Array.isArray(t.hk) && t.hk[j])); // extra handle with a key
    for (let j = 0; j < n; j++) if (hk[j] && (h[j] === 'in' || h[j] === 'out')) h[j] = 'both'; // keyed handle: inside + outside, never one side
    return { n, k, sep: !!(t && t.sep), h, hp, hk, mk: !!(t && t.mk), noMain: !!(t && t.noMain) || n % 2 === 0 }; // an even number of leaves has no main handle — only odd counts do // mk: the main handle is the keyed one (مسكة بمفتاح KS-XN006AL-03)
  }
  // ---------- decorative bars inside the glass (ديكور داخل الجام): 20×10 pipe (code 2x1) ----------
  // node.bars = { c: columns, r: rows, rays: sunburst bars for an arched pane }
  function decoBars(lib, item, out) {
    const pid = 'deco-2x1'; if (!lib.prof[pid]) return;
    const s0 = lib.sys[item.sys] || {}, gap0 = +((String(item.glass || '').match(/\+\s*(\d+(?:\.\d+)?)\s*mm\s*\+/i) || [])[1] || 0);
    if (s0.type === 'Frameless' || !gap0) { // single glass: bars can't go inside
      const has = n => !!n && (!!n.bars || (n.kids || []).some(has)); if (has(item.tree)) out.warn.push('الزجاج مفرد — الديكور داخل الجام ما ينحسب'); return; }
    // face: 20 = the 2 cm side shows (1 cm deep in the glass gap); 10 = the 1 cm side shows and the 2 cm goes into the gap (no arcs: it can't bend on its edge)
    const face = +item.decoFace === 10 ? 10 : 20, depth = face === 10 ? 20 : 10;
    const P = k => lib.cwPrice ? lib.cwPrice(k) : 0, ded = +P('decoDed') || 0, bw = face;
    const sh = item.shape || {}, H = +item.H, W = +item.W, hs = sh.type === 'arch' ? Math.min(+sh.hs || H, H) : H;
    let meters = 0, cross = 0, ends = 0, decoA = 0;
    for (const c of out.cells) {
      let n = item.tree; try { for (const i of c.path) n = n.kids[i]; } catch (e) { n = null; }
      const b = n && n.bars; if (!b) continue;
      const gl = out.glass.filter(g => g.path === c.path.join('.'));
      const archCell = sh.type === 'arch' && c.r.y1 >= H - 1 && c.r.y1 > hs + 1; // any pane under the curve (a straight part below the springing line is allowed)
      for (const g of gl) {
        decoA += g.w * g.h / 1e6; // glass area that carries the bars — the sale price is per m² of it
        const gw = g.w - 2 * ded, gh = g.h - 2 * ded;
        const st = face === 10 && (b.style || 'rays') === 'hub' ? 'rays' : (b.style || 'rays');
        const off = archCell && c.r.y0 < hs - 1 ? Math.round(gh * (hs - c.r.y0) / (c.r.y1 - c.r.y0)) : 0; // straight part of the pane below the springing line
        if (archCell && st !== 'grid' && off > 50) {
          // straight part under the arch keeps squares (columns × rows)
          const cc = Math.max(1, +b.c || 1), rr = Math.max(1, +b.r || 1);
          if (cc > 1) { out.pieces.push({ prof: pid, len: Math.round(off), n: cc - 1, ang: '90/90', role: 'ديكور — عمودي (تحت القوس)' }); meters += off * (cc - 1); ends += 2 * (cc - 1); }
          if (rr > 1) { const seg = gw; out.pieces.push({ prof: pid, len: Math.round(seg), n: rr - 1, ang: '90/90', role: 'ديكور — أفقي كامل (تحت القوس، نثية وذكر)' }); meters += seg * (rr - 1); ends += 2 * (rr - 1); cross += (cc - 1) * (rr - 1); }
          out.pieces.push({ prof: pid, len: Math.round(gw), n: 1, ang: '90/90', role: 'ديكور — أفقي على خط القوس' }); meters += gw; ends += 2;
        }
        if (archCell && st !== 'grid' && +b.rays > 0) {
          // sunburst in the arch (ellipse fitted to the pane): straight from the middle, or from a small inner arc (hub)
          const a = gw / 2, bb = gh - off, nr = +b.rays, f = st === 'hub' ? Math.min(.8, Math.max(.1, (+b.hub || 35) / 100)) : 0;
          const rad = (A, B, th) => A * B / Math.hypot(B * Math.cos(th), A * Math.sin(th));
          for (let i = 1; i <= nr; i++) { const th = Math.PI * i / (nr + 1), len = rad(a, bb, th) - (f ? rad(a * f, bb * f, th) + bw / 2 : 0); out.pieces.push({ prof: pid, len: Math.round(len), n: 1, ang: 'مائل', role: 'ديكور — شعاع' }); meters += len; }
          if (f) { const A = a * f, B = bb * f, arc = Math.PI * (3 * (A + B) - Math.sqrt((3 * A + B) * (A + 3 * B))) / 2; out.pieces.push({ prof: pid, len: Math.round(arc), n: 1, ang: 'مقوس', role: 'ديكور — قوس داخلي' }); meters += arc; out.bend = (out.bend || 0) + arc; ends += 2 + nr; cross += nr; }
          else { ends += 2 * nr; cross += 1; }
          continue;
        }
        if (archCell && st === 'grid') {
          // straight bars inside the arch: verticals and horizontals cut to the curve
          const a = gw / 2, bb = gh - off, cc = Math.max(1, +b.c || 1), rr = Math.max(1, +b.r || 1);
          for (let i = 1; i < cc; i++) { const x = -a + gw * i / cc, len = off + bb * Math.sqrt(Math.max(0, 1 - (x / a) ** 2)); out.pieces.push({ prof: pid, len: Math.round(len), n: 1, ang: 'مائل من فوق', role: 'ديكور قوس — عمودي' }); meters += len; ends += 2; }
          for (let j = 1; j < rr; j++) { const y = gh * j / rr - off, len = y <= 0 ? gw : gw * Math.sqrt(Math.max(0, 1 - (y / bb) ** 2)); out.pieces.push({ prof: pid, len: Math.round(len), n: 1, ang: 'مائل الطرفين', role: 'ديكور قوس — أفقي' }); meters += len; ends += 2; }
          cross += (cc - 1) * (rr - 1);
          continue;
        }
        const cc = Math.max(1, +b.c || 1), rr = Math.max(1, +b.r || 1);
        if (cc > 1) { out.pieces.push({ prof: pid, len: Math.round(gh), n: cc - 1, ang: '90/90', role: 'ديكور — عمودي (كامل)' }); meters += gh * (cc - 1); ends += 2 * (cc - 1); }
        if (rr > 1) { const seg = gw; out.pieces.push({ prof: pid, len: Math.round(seg), n: rr - 1, ang: '90/90', role: 'ديكور — أفقي كامل (نثية وذكر)' }); meters += seg * (rr - 1); ends += 2 * (rr - 1); cross += (cc - 1) * (rr - 1); }
      }
    }
    if (meters <= 0) return;
    const gap = (String(item.glass || '').match(/\+\s*(\d+(?:\.\d+)?)\s*mm\s*\+/i) || [])[1];
    if (gap && +gap < depth) out.warn.push(`فراغ الجام ${gap} ملم أصغر من عمق البايب ${depth} ملم — البايب ما يدخل`);
    out.decoFace = face; out.decoArea = Math.round(decoA * 1000) / 1000;
    // crossings are made male/female (نثية وذكر): one bar is notched and the other passes through it — no cross connectors or end clips
    const pr = (lib.part(pid, item.color) || {}).price || 0, pct = +P('decoPct') || 0;
    if (pct) out.conn.push({ name: `نسبة تشغيل وهالك الديكور ${pct}%`, n: 1, price: Math.round(meters / 1000 * pr * pct) / 100, noPO: 1 }); // cost only, never on a purchase order
  }

  // ---------- frameless sliding glass wall (فريم ليس — Albert Genau): top track, rails per leaf, no vertical profiles between leaves ----------
  function flCfg(item, s) {
    const t = item.tree && item.tree.t === 'fl' ? item.tree : null, W = +item.W, d = (api.flDed && api.flDed()) || (s && s.fl) || {};
    let n0 = 2; if (!(t && +t.n)) { const mx = +d.maxW || 1000, base = +d.baseDed || 90, gp = +d.gap || 3; while (n0 < 16 && (W - base - gp * (n0 - 1)) / (n0 - .5) > mx) n0++; } /* auto leaves: the fewest whose big leaf fits the max width (the end leaf is half) */
    const n = Math.max(2, Math.min(16, t && +t.n ? +t.n : n0));
    return { n, stack: t && t.stack === 'R' ? 'R' : 'L', hw: t && +t.hw > 0 ? +t.hw : 0, man: t && Array.isArray(t.ws) && t.ws.length === n ? t.ws.map(x => +x > 0 ? +x : 0) : null };
  }
  // ---------- pipe screen (بايبات 5×5 / 10×10): pipe frame + mullions, every cell filled with vertical pipes; doors are pipe leaves ----------
  // item.pipe = { gap: clear space between pipes (mm), openTop: verticals run past the top rail, ext: how far (mm) }
  function pipeBars(w, p, gap) { const n = Math.max(0, Math.floor((w + gap) / (p + gap)) - 1); const sp = n ? (w - n * p) / (n + 1) : w; return { n, sp }; }
  // ASISTAL SL38T lift & slide — cut list straight from the maker's sheet (2 sashes / 3 sashes «3 LÜ»): profiles, glass, gaskets and accessories
  function sl38Sheet(lib, item, out, FW, FH, sl, fan) {
    const n = +sl.n || 2, three = n === 3, P = id => lib.prof[id];
    const SH = FH - 71, SW = three ? FW / 3 + 35.6 : FW / 2 + 9.2, G1 = SH - 188, G2 = SW - 152;
    const sash = Object.values(lib.prof).find(p => /SL38T 16/.test(p.name)), bead = Object.values(lib.prof).find(p => /SL38T 20/.test(p.name));
    out.pieces = []; out.conn = []; out.rub = [];
    const add = (p, len, cnt, ang, role) => { if (p && len > 0 && cnt > 0) out.pieces.push({ prof: p.id, len: Math.round(len * 10) / 10, n: cnt, ang, role }); };
    const fr = P(three ? 'sl38-101' : 'sl38-10');
    add(fr, FH, 2, '45/45', 'إطار عمودي (FH)'); add(fr, FW, 2, '45/45', 'إطار أفقي (FW)');
    add(sash, SH, 2 * n, '90/90', 'درفة عمودي (SH = FH − 71)'); add(sash, SW, 2 * n, '90/90', three ? 'درفة أفقي (SW = FW/3 + 35.6)' : 'درفة أفقي (SW = FW/2 + 9.2)');
    add(P('sl38-49'), SH - 37, three ? 4 : 2, '90/90', 'كينت — قفل وسط (SH − 37)');
    add(bead, G1, 2 * n, '90/90', 'خرزة عمودي (G1 = SH − 188)'); add(bead, G2, 2 * n, '90/90', 'خرزة أفقي (G2 = SW − 152)');
    add(P('sl38-plz05'), SH - 37, three ? 4 : 2, '90/90', 'كينت PVC (SH − 37)');
    add(P('sl38-plu'), FW, three ? 4 : 2, '45/45', 'قناة PVC أفقي (FW)'); add(P('sl38-plu'), FH, three ? 4 : 2, '45/45', 'قناة PVC عمودي (FH)');
    add(P('asi-inr01'), FW - 77, three ? 3 : 2, '90/90', 'سكة ستيل (FW − 77)');
    out.glass = out.glass.filter(g => g.label !== 'سحاب'); for (let i = 0; i < n; i++) out.glass.push({ name: item.glass, w: Math.round(SW - 162), h: Math.round(SH - 162), label: 'سحاب', path: fan ? '0' : '' });
    if (fan) { // SL38T-K: coupling profile over the sliding frame (SL38T 55 when both sashes move, SL38T 552 when there is a fixed sash), SL38T 550 for each mullion in the fanlight
      const fixed = three || (Array.isArray(sl.cfg) && sl.cfg.includes('F'));
      add(P(fixed ? 'sl38-552' : 'sl38-55'), FW, 1, '90/90', fixed ? 'وصلة المنور SL38T 552 (تحتها درفة ثابتة)' : 'وصلة المنور SL38T 55');
      let mulls = 0; (function f(nd) { if (!nd) return; if (nd.t === 'split' && nd.dir === 'V') mulls += (nd.at || []).length; (nd.kids || []).forEach(f); })(fan.node);
      add(P('sl38-550'), fan.h, mulls, '90/90', 'عمود المنور SL38T 550');
      out.warn.push('المنور فوق السحاب (TH55): قطاعاته ما تنحسب للحين — تنتظر ورقة قص TH55'); }
    const m = (code, mm) => out.rub.push({ code, m: mm / 1000, where: 'SL38T' });
    if (three) { m('EP2-02', 6 * G1 + 6 * G2); m('EP38-02', 6 * FH + 3 * FW + 4 * SH); m('EP1-01', 6 * G1 + 6 * G2); m('KF 67-550', 2 * FW + 2 * FH + 4 * SH); m('EP38-01', 4 * SH + 6 * SW); m('EP38-05', 6 * SW); m('EP38-04', 4 * SH); }
    else { m('EP2-02', 4 * G1 + 4 * G2); m('EP38-02', 4 * FH + 2 * FW + 2 * SH); m('EP1-01', 4 * G1 + 4 * G2); m('KF 67-550', 2 * FW + 2 * FH + 2 * SH); m('EP38-01', 4 * SH + 4 * SW); m('EP38-05', 4 * SW); m('EP38-04', 2 * SH); }
    const stp = (three ? 3 : 2) * (SW < 1000 ? 4 : 6);
    for (const [code, name, q2, q3] of [['SL38T-KP04', 'غطاء الكينت فوق', 2, 4], ['SL38T-KP05', 'غطاء الكينت تحت', 2, 4], ['ASI-STP 06', 'ستوبر الدرفة', 2, 1], ['SL38T-STP01', 'موازن الدرفة', stp, stp],
      ['SL38T-SFP 01', 'عازل هوا EPDM فوق وتحت', 1, 2], ['SL38T-SFP 02', 'عازل هوا EPDM فوق', 1, 2], ['ASI-PB 19', 'زاوية ضبط', 20, 28], ['ASI-CC 1220', 'زاوية وصل خاصة', 8, 12],
      ['ASI-PB 1124', 'زاوية بريس (ASI-PB 1124 / ASI-KT 1124)', 8, 8], ['SL38T-MEK1', 'ماكينة ليفت آند سلايد 200 كغ (يدة) — ' + ({ out: 'خارج', in: 'داخل' }[sl.hio] || 'داخل وخارج'), 2, 2], ['SL38T-LS1', 'سناد قفل ليفت آند سلايد', 8, 8], ['SL38T-LS2', 'عجل ليفت آند سلايد (رولمان)', 4, 6]])
      out.conn.push({ name: code + ' — ' + name, code, n: three ? q3 : q2, price: 0 });
    out.sl38 = { n, FW, FH, SW: Math.round(SW * 10) / 10, SH, G1, G2: Math.round(G2 * 10) / 10 };
  }
  function computePipes(lib, item, s, out, ctx) {
    const W = +item.W, H = +item.H, p = +s.pipe || 50, id = s.pipeProf, o = item.pipe || {}, gap = +o.gap || (p <= 50 ? p : 100), horiz = o.dir === 'H'; // horiz: infill pipes run across (horizontal) instead of up
    const add = (len, n, role, ang) => { if (lib.prof[id] && len > 0 && n > 0) out.pieces.push({ prof: id, len: Math.round(len), n, ang: ang || '90/90', role }); };
    const ext = o.openTop ? (+o.ext || 300) : 0; // open comb on top: the top rail sits lower and the bars go past it
    const noHead = o.noTop && !o.openTop; // gate: the outer frame is only the two side posts (no head, no bottom); the door leaf keeps its own top rail over the pipes
    add(H, 2, 'إطار جانبي'); if (!noHead) { add(W - 2 * p, 1, 'إطار تحت'); add(W - 2 * p, 1, o.openTop ? 'العرضي الفوقاني (تحت الأطراف المفتوحة)' : 'إطار فوق'); }
    let welds = 4, barsTot = 0, caps = 0;
    const ded = e => e === 'frame' || e === 'mull' ? (e === 'frame' ? p : p / 2) : 0;
    const FN2 = { sheet: 'شيت ألمنيوم (لوح مصمت)', dummy: 'دومي', louver: 'لوفر' }, solid = {};
    const fill = (r, path, cw, ch, label, topExt, f) => {
      if (f && FN2[f]) { solid[f] = (solid[f] || 0) + cw * ch / 1e6; return { n: 0, sp: 0, fill: f }; } // solid panel instead of pipes
      if (horiz) { const { n, sp } = pipeBars(ch, p, gap); if (n) { add(cw, n, label.replace('عمودي', 'أفقي')); barsTot += n; welds += 2 * n; } return { n, sp, h: 1 }; }
      const { n, sp } = pipeBars(cw, p, gap);
      if (n) { add(ch + (topExt || 0), n, label); barsTot += n; welds += 2 * n; }
      return { n, sp };
    };
    function walk(node, r, path) {
      const cw = (r.x1 - r.x0) - ded(r.L) - ded(r.R), ch = (r.y1 - r.y0) - ded(r.T) - ded(r.B);
      const topEdge = ext && r.y1 >= H - ext - 1;
      if (!node || node.t === 'fix' || node.t === 'panel') { const f = fill(r, path, cw, ch, topEdge ? 'بايب عمودي (طالع فوق مفتوح)' : 'بايب عمودي (حشوة)', topEdge ? ext + p : 0, node && node.fill); if (topEdge) caps += f.n; out.cells.push({ path, r, t: 'fix', pipes: f, fill: f.fill, lw: Math.round(cw), lh: Math.round(ch) }); return; }
      if (node.t === 'wing') {
        const gp = 5, lw = cw - 2 * gp, lh = ch - gp - (r.B === 'frame' ? gp : 0);
        const noTop = false, kick = Math.max(0, +o.kick || 0), kickT = Math.max(0, +o.kickTop || 0); // kick panels: bottom and/or top // door options: no top rail (الراس), a solid kick panel at the bottom (كعب)
        add(lh, 2, 'درفة الباب — عمودي'); add(lw - 2 * p, noTop ? 1 : 2, noTop ? 'درفة الباب — أفقي تحت (بدون راس)' : 'درفة الباب — أفقي'); welds += noTop ? 2 : 4;
        if (kick) { add(lw - 2 * p, 1, 'درفة الباب — أفقي فوق الكعب'); welds += 2; }
        if (kickT) { add(lw - 2 * p, 1, 'درفة الباب — أفقي تحت الكعب العلوي'); welds += 2; }
        if (kick || kickT) out.conn.push({ name: 'شيت ألمنيوم كعب الباب (م²)', n: Math.round((lw - 2 * p) * (kick + kickT) / 1e4) / 100, price: lib.cwPrice ? lib.cwPrice('fillSheet') : 0, sk: 'cwp:fillSheet' });
        const f = fill(r, path, lw - 2 * p, lh - (noTop ? 1 : 2) * p - (kick ? kick + p : 0) - (kickT ? kickT + p : 0), 'بايب عمودي داخل الدرفة', 0, node.fill);
        out.cells.push({ path, r, t: 'wing', fn: node.fn === 'Door' ? 'Door' : node.fn, side: node.side || 'R', lw: Math.round(lw), lh: Math.round(lh), pipes: f, fill: f.fill, lock: node.lock, noTop, kick, kickT, passive: !!node.passive });
        out.conn.push({ name: 'مفصلات باب بايب', n: lh > 2200 ? 3 : 2, price: lib.cwPrice('pipeHinge'), sk: 'cwp:pipeHinge' });
        if (node.passive) out.conn.push({ name: 'مدفع باب بايب (فوق وتحت) — الدرفة الثانية', n: 2, price: 0 }); // passive leaf of a pair: bolts, no lock
        else out.conn.push({ name: 'قفل + مسكة باب بايب', n: 1, price: lib.cwPrice('pipeLock'), sk: 'cwp:pipeLock' });
        return;
      }
      if (node.t === 'split') {
        const V = node.dir === 'V', span = V ? r.x1 - r.x0 : r.y1 - r.y0;
        let pos = [], acc = 0; for (const a of node.at) { acc += +a; if (acc > 0 && acc < span) pos.push(acc); }
        const edges = [0, ...pos, span];
        if (node.noMull) pos.forEach((pp, k) => out.mull.push({ dir: node.dir, at: (V ? r.x0 : r.y0) + pp, r, path, k, meet: true })); // leaves meeting (no bar): still a joint to size and drag
        else pos.forEach((pp, k) => { if (V) add((r.y1 - r.y0) - ded(r.T) - ded(r.B), 1, 'قاطع عمودي'); else add((r.x1 - r.x0) - ded(r.L) - ded(r.R), 1, 'قاطع أفقي'); welds += 2; out.mull.push({ dir: node.dir, at: (V ? r.x0 : r.y0) + pp, r, path, k }); });
        node.kids = node.kids || [];
        for (let i = 0; i < edges.length - 1; i++) {
          const k = node.kids[i] || (node.kids[i] = { t: 'fix' });
          const rr = V ? { x0: r.x0 + edges[i], x1: r.x0 + edges[i + 1], y0: r.y0, y1: r.y1, L: i ? (node.noMull ? 'meet' : 'mull') : r.L, R: i < edges.length - 2 ? (node.noMull ? 'meet' : 'mull') : r.R, T: r.T, B: r.B }
            : { y0: r.y0 + edges[i], y1: r.y0 + edges[i + 1], x0: r.x0, x1: r.x1, B: i ? 'mull' : r.B, T: i < edges.length - 2 ? 'mull' : r.T, L: r.L, R: r.R };
          walk(k, rr, path.concat(i));
        }
        node.kids.length = edges.length - 1;
      }
    }
    walk(item.tree, { x0: 0, y0: 0, x1: W, y1: H - ext, L: 'frame', R: 'frame', T: noHead ? 'none' : 'frame', B: noHead ? 'none' : 'frame' }, []);
    if (ext) out.pipeExt = ext; if (noHead) out.pipeNoHead = true;
    out.pipe = { p, gap, bars: barsTot, dir: horiz ? 'H' : 'V' };
    out.conn.push({ name: 'لحام / تجميع وصلة', n: welds, price: lib.cwPrice('pipeWeld'), sk: 'cwp:pipeWeld' });
    out.conn.push({ name: 'سدادة طرف بايب', n: caps, price: lib.cwPrice('pipeCap'), sk: 'cwp:pipeCap' });
    for (const f in solid) out.conn.push({ name: FN2[f] + ' (م²)', n: Math.round(solid[f] * 100) / 100, price: lib.cwPrice('fill' + f[0].toUpperCase() + f.slice(1)), sk: 'cwp:fill' + f[0].toUpperCase() + f.slice(1) });
    out.frameSides = { T: true, B: true, L: true, R: true };
    return finish(lib, item, out, ctx);
  }

  function computeFrameless(lib, item, s, out, ctx) {
    const W = +item.W, H = +item.H, d = (api.flDed && api.flDed()) || s.fl || {}, { n, stack, hw, man } = flCfg(item, s);
    const add = (id, len, cnt, ang, role) => { if (lib.prof[id] && len > 0 && cnt > 0) out.pieces.push({ prof: id, len: Math.round(len), n: cnt, ang, role }); };
    add('ag-b15108', W, 1, '90/90', 'المسار العلوي');
    const gap = +d.gap || 3, net = W - (+d.baseDed || 90) - gap * (n - 1);
    // hinged leaf at the stack side (its width can be set by hand), the last leaf at the far end is always half a big leaf, the rest are equal big leaves
    const hi = stack === 'L' ? 0 : n - 1, half = stack === 'L' ? n - 1 : 0;
    const ha = +d.halfAdd || 0, big = hw ? (net - hw - ha) / (n - 1.5) : (net - ha) / (n - .5); let ws = Array.from({ length: n }, (_, i) => i === hi ? (hw || big) : i === half ? big / 2 + ha : big);
    if (man && man.some(x => x > 0)) { // glass widths typed by hand: the empty ones share what is left (the end leaf counts half)
      man[half] = 0; // rule: the half (end) panel is never typed by hand — always half a big panel + halfAdd
      const fixed = man.reduce((a, x) => a + x, 0), wt = man.map((x, i) => x > 0 ? 0 : i === half ? .5 : 1), tw = wt.reduce((a, x) => a + x, 0), hA = ha, rest = net - fixed - hA;
      ws = man.map((x, i) => x > 0 ? x : tw ? rest * wt[i] / tw + (i === half ? hA : 0) : 0);
      if (!tw && Math.abs(rest) > 1) out.warn.push(`مجموع عرض الألواح ${Math.round(fixed)} ${rest > 0 ? 'أقل' : 'أكثر'} من المطلوب ${Math.round(net)} بـ ${Math.abs(Math.round(rest))} ملم — خل وحدة فاضية تاخذ الباقي`);
      if (tw && rest / tw < 100) out.warn.push('الألواح اللي كتبتها أكبر من عرض المادة — صغّرها'); }
    const railAdd = ((W - (+d.railDed || 90)) - net) / n; // rail is a little longer than its glass (share of the gaps)
    const railRows = new Map(); ws.forEach((w, i) => { const key = Math.round((w + railAdd) * 10) / 10, role = i === hi ? 'أعلى وأسفل الدرفة المفصلية (الباب)' : i === half ? 'أعلى وأسفل الدرفة النصفية' : 'أعلى وأسفل الدرفة'; const k2 = role + '|' + key; railRows.set(k2, { len: key, role, n: (railRows.get(k2) || { n: 0 }).n + 2 }); });
    for (const r2 of railRows.values()) add('ag-b15107', r2.len, r2.n, '90/90', r2.role);
    add('ag-b15109', H - (+d.sideDed || 75), 2, '90/90', 'القطاع الجانبي');
    add('ag-b15111', H - (+d.sideDed || 75), 2, '90/90', 'قطاع جانبي إضافي');
    const gw = Math.max(...ws), gh = H - (+d.glassH || 200);
    for (let i = 0; i < n; i++) out.glass.push({ name: item.glass, w: Math.round(ws[i] * 10) / 10, h: Math.round(gh), label: i === hi ? 'لوح فريم ليس (المفصلي)' : i === half ? 'لوح فريم ليس (النصفي)' : 'لوح فريم ليس', path: '' });
    const g1 = lib.gaskets && lib.gaskets['ag-gV'], g2 = lib.gaskets && lib.gaskets['ag-gH'];
    out.conn.push({ name: 'جلدة جانبية V — B8505401 (م)', n: Math.round(2 * (H - (+d.sideDed || 75)) / 10) / 100, price: lib.cwPrice('agGV'), sk: 'cwp:agGV' });
    out.conn.push({ name: 'جلدة بين الزجاج 10مم h — B8505603 (م)', n: Math.round((n - 1) * gh / 10) / 100, price: lib.cwPrice('agGH'), sk: 'cwp:agGH' });
    out.conn.push({ name: 'طقم درفة منزلقة B05157', n: Math.max(0, n - 2), price: lib.cwPrice('agKS'), sk: 'cwp:agKS' });
    out.conn.push({ name: 'طقم درفة مفصلية B05158', n: 1, price: lib.cwPrice('agKH'), sk: 'cwp:agKH' });
    out.conn.push({ name: 'طقم درفة نصفية B05159', n: 1, price: lib.cwPrice('agKF'), sk: 'cwp:agKF' });
    out.conn.push({ name: 'قفل زجاج بمفتاح (على الباب)', n: 1, price: lib.cwPrice('agLock'), sk: 'cwp:agLock' });
    out.conn.push({ name: 'مسكة سحب (على الباب)', n: 1, price: lib.cwPrice('agPull'), sk: 'cwp:agPull' });
    for (const w of new Set(ws.filter((_, i) => i !== half).map(Math.round))) { // the half leaf is narrow on purpose
      if (w > (+d.maxW || 1000)) out.warn.push(`عرض اللوح ${w} أكبر من الحد ${d.maxW || 1000} ملم`);
      if (w < (+d.minW || 600)) out.warn.push(`عرض اللوح ${w} أصغر من ${d.minW || 600} ملم`);
    }
    if (H > (+d.maxH || 3300)) out.warn.push(`الارتفاع ${H} أكبر من أقصى ارتفاع ${d.maxH || 3300} ملم`);
    out.cells.push({ path: [], r: { x0: 0, y0: 0, x1: W, y1: H, L: 'none', R: 'none', T: 'none', B: 'none' }, t: 'fl', n, stack, hi, half, ws: ws.map(w => Math.round(w * 10) / 10), lw: Math.round(gw), lh: Math.round(gh) });
    out.frameSides = { T: false, B: false, L: false, R: false };
    decoBars(lib, item, out);
    return finish(lib, item, out, ctx);
  }

  function foldMainJ(n, k, noMain) { return !noMain && n % 2 === 1 && k > 0 && k < n ? k - 1 : null; }
  function foldTs(n, k) { const r = []; for (let j = 0; j < n - 1; j++) r.push(j); return r; } // a shared T at every joint between two leaves; seen from inside its face goes small, wide, small… (Amkan drawing) // j: the joint between leaf j and j+1
  function computeFold(lib, item, s, out, ctx) {
    const W = +item.W, H = +item.H, { n, k, sep, h, hp, hk, mk, noMain } = foldCfg(item), d = s.fold || {};
    const P = code => Object.values(lib.prof).find(p => p.id === code);
    const add = (id, len, cnt, ang, role) => { if (lib.prof[id] && len > 0 && cnt > 0) out.pieces.push({ prof: id, len: Math.round(len), n: cnt, ang, role }); };
    const lw = (W - (+d.dW || 0) - (n - 1) * (+d.gap || 0)) / n, lh = H - (+d.dH || 0);
    const gw = lw - (+d.gW || 0), gh = lh - (+d.gH || 0);
    const both = k > 0 && k < n;
    add('jy80-01', W, 1, '45/45', 'إطار علوي (شرشوب فوق)');
    add('jy80-02', H, 2, '45/90', 'إطار جانبي (شرشوب جانبي)');
    add('jy80-04', H, 2, '90/90', 'كونيكتر جانبي داخلي (مع الشرشوب الجانبي)');
    add('jy80-18', W - 2 * (+d.side || 0), 1, '90/90', 'شرشوب تحت (حامل الماء)');
    add('jy80-08', lh, 2 * n, '45/45', 'درفة فولدنق — عمودي');
    add('jy80-08', lw, 2 * n, '45/45', 'درفة فولدنق — أفقي');
    // shared T (عمود T مشترك) between the folding pairs: counting the joints from the stack wall of each side, every 2nd joint is a T, the others are hinges
    const mainJ = foldMainJ(n, k, noMain); // odd count: the joint of the main leaf takes the No. 7 T (JY-80-07) instead of the shared T
    const tJoints = foldTs(n, k).filter(j => !(both && n % 2 === 0 && j === k - 1) && j !== mainJ);
    if (mainJ != null && !sep) add('jy80-07', lh, 1, '90/90', 'تي رقم 7 على الدرفة الرئيسية'); // the centre of an even 2-way folding is the small centre post (jy80-11)
    add('jy80-10', lh, tJoints.filter(j => j % 2 === 0).length, '90/90', 'عمود T مشترك بين الدرف — وجه صغير'); add('jy80-10', lh, tJoints.filter(j => j % 2 === 1).length, '90/90', 'عمود T مشترك بين الدرف — وجه عريض');
    if (both && n % 2 === 0) add('jy80-11', lh, 1, '90/90', 'عمود وسط صغير (درف زوجية باتجاهين)');
    if (sep) add('jy80-07', lh, 1, '90/90', 'أدابتر درفة منفصلة');
    // folding corner angles (China): 4 per leaf, 2 at the top frame corners (the sides meet the top at 45°)
    for (const [id, cnt] of [['cj-fold-s1', 4 * n], ['cj-fold-f1', 2]]) { const pc = lib.L.pieces[id]; if (pc) { const o = lib.overrides['pc:' + id]; out.conn.push({ name: pc.name, code: pc.code || '', n: cnt, price: o != null ? +o : pc.price, sk: 'pc:' + id }); } }
    add('jy80-12365', gw, 2 * n, '45/45', 'بركلوس دومي — أفقي'); add('jy80-12365', gh, 2 * n, '45/45', 'بركلوس دومي — عمودي');
    for (let i = 0; i < n; i++) out.glass.push({ name: item.glass, w: Math.round(gw), h: Math.round(gh), label: 'درفة فولدنق', path: '' });
    const groups = (k > 0 ? 1 : 0) + (k < n ? 1 : 0), joints = n - groups;
    out.fold = { n, k, joints, groups: noMain ? 0 : 1, mk, hBoth: h.filter(x => x === 'both').length, hOut: h.filter(x => x === 'out').length, hIn: h.filter(x => x === 'in').length, hKey: h.filter((x, j) => x && hk[j]).length };
    out.cells.push({ path: [], r: { x0: 0, y0: 0, x1: W, y1: H, L: 'frame', R: 'frame', T: 'frame', B: 'frame' }, t: 'fold', n, k, sep, h, hp, hk, noMain, lw: Math.round(lw), lh: Math.round(lh) });
    out.frameSides = { T: true, B: true, L: true, R: true };
    // Lazy Folding rubbers and brushes (Amkan sheet, Dec 2026): metres = cut length of the profile × how many faces take the rubber
    out.rub = out.rub || []; const pm = id => out.pieces.filter(p => p.prof === id).reduce((a, p) => a + p.len * p.n, 0);
    const rb = (code, mm, where) => { if (mm > 0) { const o = out.rub.find(x => x.code === code); if (o) o.m += mm / 1000; else out.rub.push({ code, m: mm / 1000, where: 'Lazy Folding — ' + where }); } };
    rb('PB5-4P-F-1000', 2 * pm('jy80-01'), 'TOP RAIL'); rb('PB7-4P-F-1000', pm('jy80-01') + 2 * pm('jy80-18'), 'TOP / BOTTOM RAIL');
    rb('EP3-03', pm('jy80-02'), 'FRAME');
    for (const c of ['327', '328']) rb(c, 2 * pm('jy80-08'), 'SASH');
    rb('330', 2 * pm('jy80-08') + 2 * pm('jy80-10') + pm('jy80-04'), 'SASH / T / ADAPTOR-1'); rb('329', 2 * pm('jy80-10'), 'T');
    rb('EP4736D', pm('jy80-04') + pm('jy80-05'), 'ADAPTOR-1 / 2'); rb('205', pm('jy80-05') + pm('jy80-07'), 'ADAPTOR-2 / 3'); rb('EP3-4736D', pm('jy80-07'), 'ADAPTOR-3');
    rb('4MM', 2 * n * 2 * (gw + gh), 'GLASS');
    decoBars(lib, item, out);
    return finish(lib, item, out, ctx);
  }

  function computeCW(lib, item, s, out, ctx) {
    const W = +item.W, H = +item.H, P = k => lib.cwPrice(k);
    const mul = lib.prof['cw-mul'], tr = lib.prof['cw-tr'], pp = lib.prof['cw-pp'], cap = lib.prof['cw-cap'], sub = lib.prof['cw-sub'], vent = lib.prof['cw-vent'];
    const face = 50, half = face / 2, ssg = s.cwType === 'SSG';
    const add = (p, len, n, ang, role) => { if (p && len > 0) out.pieces.push({ prof: p.id, len: Math.round(len), n, ang, role }); };
    let joints = 0, memberLen = 0, anchors = 0, silicone = 0, panelA = 0;
    // floor slabs (طوفات): the façade is anchored at every slab a mullion crosses
    const slabs = (item.slabs || []).map(x => +x.at).filter(v => v > 0 && v < H);
    out.slabs = (item.slabs || []).filter(x => +x.at > 0 && +x.at < H);
    const anch = (y0, y1) => slabs.length ? Math.max(1, slabs.filter(v => v >= y0 && v <= y1).length + (y0 <= 1 ? 1 : 0)) : Math.max(2, Math.ceil((y1 - y0) / 3000) + 1);
    const member = (p, len, role) => { add(p, len, 1, '90/90', role); memberLen += len; if (!ssg) { add(pp, len, 1, '90/90', 'ضاغط'); add(cap, len, 1, '90/90', 'غطاء كاب'); } };
    // perimeter
    member(mul, H, 'عمود (موليون)'); member(mul, H, 'عمود (موليون)'); anchors += 2 * anch(0, H);
    const noB = !!item.cwNoB; // head and two sides only: nothing across the bottom, it stands on the floor
    member(tr, W - 2 * face, 'عرضي (ترانزوم)'); joints += 2; // the bottom one is added after the walk: no bottom transom under a door that stands on the floor
    const doorFloor = !noB && !item.cwKeepB, gaps = []; // [x0, x1] of doors on the bottom row
    const ded = e => e === 'frame' ? face : e === 'floor' ? 0 : half;
    const cellGlass = (r, path, label) => {
      const cw = (r.x1 - r.x0), ch = (r.y1 - r.y0);
      let gw, gh;
      if (ssg) { gw = cw - 20; gh = ch - 20; } // flush glass, ~20 mm silicone joints
      else { gw = cw - ded(r.L) - ded(r.R) + 2 * 15; gh = ch - ded(r.T) - ded(r.B) + 2 * 15; } // 15 mm bite each side
      out.glass.push({ name: item.glass, w: Math.round(gw), h: Math.round(gh), label, path: path.join('.') });
      if (ssg) { add(sub, 2 * (gw + gh), 1, '45/45', 'كاسيت (إطار لصق)'); silicone += 2 * (gw + gh); }
      return { gw, gh };
    };
    function walk(node, r, path) {
      if (node && node.t === 'panel') {
        // opaque spandrel panel in front of a slab (لوح معتم)
        out.cells.push({ path, r, t: 'panel' });
        const pw = (r.x1 - r.x0) - (ssg ? 20 : ded(r.L) + ded(r.R) - 30), ph = (r.y1 - r.y0) - (ssg ? 20 : ded(r.T) + ded(r.B) - 30);
        panelA += Math.max(0, pw * ph) / 1e6; return;
      }
      if (node && node.t === 'fl' && lib.sys['fl-ag']) {
        // frameless glass wall set into the façade opening: priced with its own system
        const fs = lib.sys['fl-ag'], gap = 5, cw = (r.x1 - r.x0) - (ssg ? 20 : ded(r.L) + ded(r.R)), ch = (r.y1 - r.y0) - (ssg ? 20 : ded(r.T) + ded(r.B));
        const so = compute(lib, { sys: fs.id, W: Math.round(cw - 2 * gap), H: Math.round(ch - 2 * gap), color: null, glass: node.glass || '10mm سيكوريت مفرد', qty: 1, tree: { t: 'fl', n: node.n, stack: node.stack, hw: node.hw } }, Object.assign({}, ctx, { sub: true }));
        for (const p of so.pieces) out.pieces.push({ prof: p.prof, len: p.len, n: p.n, ang: p.ang, role: 'فريم ليس: ' + p.role });
        for (const g of so.glass) out.glass.push({ name: g.name, w: g.w, h: g.h, label: 'فريم ليس', path: path.join('.') });
        for (const c2 of so.conn) out.conn.push({ name: c2.name, n: c2.n, price: c2.price });
        for (const w2 of so.warn) out.warn.push('فريم ليس: ' + w2);
        const sc = so.cells.find(c2 => c2.t === 'fl') || {};
        out.cells.push({ path, r, t: 'fl', n: sc.n, stack: sc.stack, hi: sc.hi, half: sc.half, ws: sc.ws, lw: sc.lw, lh: sc.lh, sub: { gap, ox: (ssg ? 10 : ded(r.L)) + gap, oy: (ssg ? 10 : ded(r.B)) + gap, ow: cw - 2 * gap, oh: ch - 2 * gap } });
        return;
      }
      if (node && node.t === 'slide') {
        // sliding unit (e.g. SL38) set into the façade opening: its own frame + sashes, priced with its own system
        const ss = (node.ssys && lib.sys[node.ssys]) || Object.values(lib.sys).find(x => /SL ?38/i.test(x.name)) || Object.values(lib.sys).find(x => x.type === 'TwoRailSliding');
        if (ss) {
          const gap = 5, cw = (r.x1 - r.x0) - (ssg ? 20 : ded(r.L) + ded(r.R)), ch = (r.y1 - r.y0) - (ssg ? 20 : ded(r.T) + ded(r.B));
          const sc = (ss.colors || []).some(c => c.id === item.color) ? item.color : (((ss.colors || []).find(c => c.def) || (ss.colors || [])[0] || {}).id);
          const so = compute(lib, { sys: ss.id, W: Math.round(cw - 2 * gap), H: Math.round(ch - 2 * gap), color: sc, glass: item.glass, qty: 1, noLip: ['T', 'B', 'L', 'R'], tree: { t: 'slide', n: node.n || 2, cfg: node.cfg } }, Object.assign({}, ctx, { sub: true }));
          for (const p of so.pieces) out.pieces.push({ prof: p.prof, len: p.len, n: p.n, ang: p.ang, role: 'سحاب ' + ss.name.replace(/^ASISTAL-/, '') + ': ' + p.role, color: sc });
          for (const g of so.glass) out.glass.push({ name: g.name, w: g.w, h: g.h, label: 'سحاب', path: path.join('.') });
          for (const a of so.acc) if (!a.extra) out.acc.push({ name: a.name, n: a.n, price: a.price });
          for (const c of so.conn) out.conn.push({ name: c.name, n: c.n, price: c.price });
          const sc0 = so.cells.find(c => c.t === 'slide') || {}, fp = lib.pick(ss.id, 'Frame'), sp = lib.pick(ss.id, 'WindowSash');
          out.cells.push({ path, r, t: 'slide', n: node.n || 2, cfg: node.cfg, lhs: node.lhs, hio: node.hio, lw: sc0.lw, lh: sc0.lh, sub: { sys: ss.id, name: ss.name, gap, fw: fp ? fp.H2 : 40, sw: sp ? sp.H2 : 40, ov: ss.slideOverlap || 30, ox: (ssg ? 10 : ded(r.L)) + gap, oy: (ssg ? 10 : ded(r.T)) + gap, ow: cw - 2 * gap, oh: ch - 2 * gap } });
          return;
        }
      }
      if (node && node.t === 'fold') {
        // folding unit (JY-80) set into the façade opening: its own frame + leaves, priced with its own system
        const fsy = (node.fsys && lib.sys[node.fsys]) || Object.values(lib.sys).find(x => x.type === 'Folding');
        if (fsy) {
          const gap = 5, cw = (r.x1 - r.x0) - (ssg ? 20 : ded(r.L) + ded(r.R)), ch = (r.y1 - r.y0) - (ssg ? 20 : ded(r.T) + ded(r.B));
          const sc = (fsy.colors || []).some(c => c.id === item.color) ? item.color : (((fsy.colors || []).find(c => c.def) || (fsy.colors || [])[0] || {}).id);
          const so = compute(lib, { sys: fsy.id, W: Math.round(cw - 2 * gap), H: Math.round(ch - 2 * gap), color: sc, glass: item.glass, qty: 1, tree: { t: 'fold', n: node.n, k: node.k, h: node.h, hp: node.hp, hk: node.hk, sep: node.sep, noMain: node.noMain } }, Object.assign({}, ctx, { sub: true }));
          for (const p of so.pieces) out.pieces.push({ prof: p.prof, len: p.len, n: p.n, ang: p.ang, role: 'فولدنق: ' + p.role, color: sc });
          for (const g of so.glass) out.glass.push({ name: g.name, w: g.w, h: g.h, label: 'فولدنق', path: path.join('.') });
          for (const a of so.acc) out.acc.push(Object.assign({}, a));
          for (const c of so.conn) out.conn.push({ name: c.name, n: c.n, price: c.price, code: c.code });
          for (const b of so.rub || []) (out.rub = out.rub || []).push(Object.assign({}, b));
          for (const w2 of so.warn) out.warn.push('فولدنق: ' + w2);
          const sc0 = so.cells.find(c => c.t === 'fold') || {}, fp = lib.pick(fsy.id, 'Frame');
          out.cells.push(Object.assign({}, sc0, { path, r, t: 'fold', sub: { sys: fsy.id, gap, fw: fp ? fp.H2 : 50, ox: (ssg ? 10 : ded(r.L)) + gap, oy: (ssg ? 10 : ded(r.T)) + gap, ow: cw - 2 * gap, oh: ch - 2 * gap } }));
          return;
        }
      }
      if (!node || node.t === 'fix' || node.t === 'slide') { out.cells.push({ path, r, t: 'fix' }); cellGlass(r, path, 'ثابت'); return; }
      if (node.t === 'wing') {
        if (doorFloor && node.fn === 'Door' && r.y0 <= 0 && r.B === 'frame') { r = Object.assign({}, r, { B: 'floor' }); gaps.push([r.x0, r.x1]); }
        const cw = (r.x1 - r.x0) - ded(r.L) - ded(r.R), ch = (r.y1 - r.y0) - ded(r.T) - ded(r.B);
        out.cells.push({ path, r, t: 'wing', fn: node.fn, side: node.side || 'R', lw: Math.round(cw), lh: Math.round(ch) });
        add(vent, cw, 2, '45/45', 'ضلفة فتحة'); add(vent, ch, 2, '45/45', 'ضلفة فتحة');
        const a = node.fn === 'PushOut' ? null : lib.acc(node.fn === 'Door' ? 'Door' : node.fn); if (a) out.acc.push({ name: a.name, n: 1, price: lib.accPrice(a, ch), iw: lib.accPrice(a, ch, true) });
        if (node.fn === 'PushOut') { out.cells[out.cells.length - 1].pushout = true; const po = lib.overrides['pushAcc'] ?? 28.5;
          out.acc.push({ name: 'طقم مسكة وإكسسوار بوش أوت (STACK CURTAIN WALL HANDLE)', code: '116110', n: 1, price: +po || 0, fixed: true, sk: 'pushAcc' }); } // Amkan code 116110 = the whole push-out sash set
        const vh = vent ? vent.H2 : 60;
        out.glass.push({ name: item.glass, w: Math.round(cw - 2 * vh + 30), h: Math.round(ch - 2 * vh + 30), label: 'فتحة', path: path.join('.') });
        return;
      }
      if (node.t === 'split') {
        const V = node.dir === 'V', span = V ? r.x1 - r.x0 : r.y1 - r.y0;
        let pos = [], acc = 0; for (const a of node.at) { acc += +a; if (acc > 0 && acc < span) pos.push(acc); }
        const edges = [0, ...pos, span];
        pos.forEach((pp2, k) => {
          if (V) { const len = r.y1 - r.y0; member(mul, len, 'عمود (موليون)'); anchors += anch(r.y0, r.y1); }
          else { member(tr, (r.x1 - r.x0) - ded(r.L) - ded(r.R), 'عرضي (ترانزوم)'); joints += 2; }
          out.mull.push({ dir: node.dir, at: (V ? r.x0 : r.y0) + pp2, r, path, k });
        });
        node.kids = node.kids || [];
        for (let i = 0; i < edges.length - 1; i++) {
          const k = node.kids[i] || (node.kids[i] = { t: 'fix' });
          const rr = V
            ? { x0: r.x0 + edges[i], x1: r.x0 + edges[i + 1], y0: r.y0, y1: r.y1, L: i ? 'mull' : r.L, R: i < edges.length - 2 ? 'mull' : r.R, T: r.T, B: r.B }
            : { y0: r.y0 + edges[i], y1: r.y0 + edges[i + 1], x0: r.x0, x1: r.x1, B: i ? 'mull' : r.B, T: i < edges.length - 2 ? 'mull' : r.T, L: r.L, R: r.R };
          walk(k, rr, path.concat(i));
        }
        node.kids.length = edges.length - 1;
      }
    }
    walk(item.tree, { x0: 0, y0: 0, x1: W, y1: H, L: 'frame', R: 'frame', T: 'frame', B: noB ? 'floor' : 'frame' }, []);
    if (!noB) { // bottom transom, cut around doors on the floor
      gaps.sort((a, b) => a[0] - b[0]); let x = 0; const segs = [];
      for (const [a, b] of gaps) { if (a > x) segs.push([x, a]); x = Math.max(x, b); } if (x < W) segs.push([x, W]);
      for (const [a, b] of segs) { const len = (b - a) - (a <= 0 ? face : half) - (b >= W ? face : half); if (len > 0) { member(tr, len, 'عرضي (ترانزوم)'); joints += 2; } }
      out.cwDoorGaps = gaps; }
    out.conn.push({ name: 'زاوية تثبيت (أنكر)', n: anchors, price: P('anchor'), sk: 'cwp:anchor' });
    if (panelA > 0) out.conn.push({ name: 'لوح معتم سبندرل (م²)', n: Math.round(panelA * 100) / 100, price: P('spandrel'), sk: 'cwp:spandrel' });
    out.conn.push({ name: 'وصلة عرضي T', n: joints, price: P('tcleat'), sk: 'cwp:tcleat' });
    if (ssg) { out.conn.push({ name: 'سيليكون إنشائي (م)', n: Math.round(silicone / 10) / 100, price: P('ssgSil'), sk: 'cwp:ssgSil' }); out.conn.push({ name: 'سيليكون عزل الفواصل (م)', n: Math.round(memberLen / 10) / 100, price: P('weather'), sk: 'cwp:weather' }); }
    else out.conn.push({ name: 'جلدة EPDM ومسامير الضاغط (م)', n: Math.round(memberLen / 10) / 100, price: P('capKit'), sk: 'cwp:capKit' });
    decoBars(lib, item, out);
    return finish(lib, item, out, ctx);
  }

  // ---------- skylights (سكاي لايت) built from curtain-wall profiles: flat (مستوي), pyramid (هرمي), dome (دائري) ----------
  // item.sky = { type:'flat'|'pyr'|'dome', L, W, slope(deg, flat), rise(pyr/dome), nx, ny (flat), n (pyr: per side), ribs, rings (dome), D (dome) }

  // irregular skylight: the corners from the side lengths (A→B, B→C, … back to A). With the diagonals from A (A–C, A–D …) the shape is exact;
  // without them it is drawn as the shape that fits in a circle (every corner on one circle) — one definite shape for any lengths. A triangle needs no diagonal.
  // The result: side 1 (A→B) lies flat along the top (y = 0, the wall side), the shape below it, all in mm.
  function polyFromSides(sides, diags) {
    const s = (sides || []).map(Number).filter(v => v > 0), n = s.length, d = (diags || []).map(Number);
    if (n < 3) return { ok: false, msg: 'لازم 3 أضلاع على الأقل' };
    const M = Math.max(...s), sum = s.reduce((a, b) => a + b, 0);
    if (M >= sum - M) return { ok: false, msg: 'الأضلاع ما تسكّر: أطول ضلع لازم يكون أقصر من مجموع الباقي' };
    let pts = null, mode;
    const fan = n === 3 || (d.length >= n - 3 && d.slice(0, n - 3).every(v => v > 0));
    if (fan) { // triangles fanned out from corner A
      mode = n === 3 ? 'tri' : 'diag'; const r = [0, s[0], ...d.slice(0, n - 3), s[n - 1]];
      pts = [[0, 0], [s[0], 0]]; let ang = 0;
      for (let j = 2; j < n; j++) { const a = r[j - 1], b = r[j], c = s[j - 1], cs = (a * a + b * b - c * c) / (2 * a * b);
        if (!(cs >= -1 && cs <= 1)) return { ok: false, msg: `المثلث A–${String.fromCharCode(64 + j)}–${String.fromCharCode(65 + j)} ما يتسكّر — راجع القطر أو الضلع` };
        ang += Math.acos(cs); pts.push([b * Math.cos(ang), b * Math.sin(ang)]); }
    } else { // every corner on one circle
      mode = 'circle'; const m = s.indexOf(M), as = (x, R) => 2 * Math.asin(Math.min(1, x / (2 * R)));
      const others = s.filter((_, i) => i !== m), inside = others.reduce((t, x) => t + as(x, M / 2), 0) >= Math.PI;
      const f = R => inside ? s.reduce((t, x) => t + as(x, R), 0) - 2 * Math.PI : others.reduce((t, x) => t + as(x, R), 0) - as(M, R);
      let lo = M / 2, hi = sum * 10; for (let k = 0; k < 200; k++) { const md = (lo + hi) / 2; if ((f(md) > 0) === inside) lo = md; else hi = md; }
      const R = (lo + hi) / 2; let q = 0; const P = {}; const st = (m + 1) % n; P[st] = [R, 0];
      for (let k = 0; k < n - 1; k++) { const i = (st + k) % n; q += as(s[i], R); P[(i + 1) % n] = [R * Math.cos(q), R * Math.sin(q)]; }
      pts = Array.from({ length: n }, (_, i) => P[i]); }
    // side 1 flat on top, shape underneath
    const [ax, ay] = pts[0], th = Math.atan2(pts[1][1] - ay, pts[1][0] - ax), c = Math.cos(-th), sn = Math.sin(-th);
    pts = pts.map(([x, y]) => [(x - ax) * c - (y - ay) * sn, (x - ax) * sn + (y - ay) * c]);
    let A2 = 0; for (let i = 0; i < n; i++) { const p = pts[i], q2 = pts[(i + 1) % n]; A2 += p[0] * q2[1] - q2[0] * p[1]; }
    if (A2 < 0) pts = pts.map(([x, y]) => [x, -y]);
    const mx = Math.min(...pts.map(p => p[0])), my = Math.min(...pts.map(p => p[1])); pts = pts.map(([x, y]) => [x - mx, y - my]);
    const angles = pts.map((p, i) => { const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n]; let t = Math.atan2(a[1] - p[1], a[0] - p[0]) - Math.atan2(b[1] - p[1], b[0] - p[0]); t = ((t * 180 / Math.PI) % 360 + 360) % 360; return t > 180 ? 360 - t : t; });
    return { ok: true, pts, mode, angles, L: Math.max(...pts.map(p => p[0])), W: Math.max(...pts.map(p => p[1])), area: Math.abs(A2) / 2 };
  }
  // clip a polygon by an axis-aligned rectangle (Sutherland–Hodgman)
  function clipRect(poly, x0, y0, x1, y1) {
    let out = poly;
    for (const [inside, cut] of [[p => p[0] >= x0, (a, b) => [x0, a[1] + (b[1] - a[1]) * (x0 - a[0]) / (b[0] - a[0])]], [p => p[0] <= x1, (a, b) => [x1, a[1] + (b[1] - a[1]) * (x1 - a[0]) / (b[0] - a[0])]],
      [p => p[1] >= y0, (a, b) => [a[0] + (b[0] - a[0]) * (y0 - a[1]) / (b[1] - a[1]), y0]], [p => p[1] <= y1, (a, b) => [a[0] + (b[0] - a[0]) * (y1 - a[1]) / (b[1] - a[1]), y1]]]) {
      const inp = out; out = []; if (!inp.length) break;
      for (let i = 0; i < inp.length; i++) { const a = inp[i], b = inp[(i + 1) % inp.length], ia = inside(a), ib = inside(b);
        if (ia) out.push(a); if (ia !== ib) out.push(cut(a, b)); } }
    return out;
  }
  // inside intervals of a line x = c (axis 0) or y = c (axis 1) across a polygon
  function polyCuts(poly, axis, c) {
    const o = 1 - axis, hits = [];
    for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length];
      if ((a[axis] <= c && b[axis] > c) || (b[axis] <= c && a[axis] > c)) hits.push(a[o] + (b[o] - a[o]) * (c - a[axis]) / (b[axis] - a[axis])); }
    hits.sort((p, q) => p - q); const iv = []; for (let i = 0; i + 1 < hits.length; i += 2) if (hits[i + 1] - hits[i] > 1) iv.push([hits[i], hits[i + 1]]); return iv;
  }
  // the plan sides a flat skylight leans on (walls): rect 't' (y = 0, top of the plan), 'b' (y = W), 'l' (x = 0), 'r' (x = L); irregular 'e0', 'e1'… (side A→B, B→C…)
  function skyWalls(sk) { if (!sk || !sk.wall) return new Set(); if (sk.type !== 'flat') return new Set(['t']);
    const ok = sk.poly ? k => /^e\d+$/.test(k) && +k.slice(1) < (sk.poly.sides || []).length : k => ['t', 'b', 'l', 'r'].includes(k);
    const w = (Array.isArray(sk.walls) ? sk.walls : []).filter(ok); return new Set(w.length ? w : [sk.poly ? 'e0' : 't']); }
  function skyGeom(sk) {
    // 3D model in mm: x right, y away from the wall (plan, screen-down), z up.
    // segs: members {pts:[[x,y,z]..], kind:'mul'|'tr', role, between, bend, wall}; panes: {poly:[[x,y,z]..], w, h, tri}
    const g = { segs: [], panes: [], anchors: 0, joints: 0, flash: 0 };
    const D3 = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const seg = (pts, kind, role, o) => g.segs.push(Object.assign({ pts, kind, role }, o || {}));
    const wall = !!sk.wall, t = sk.type, WS = skyWalls(sk);
    if (t === 'flat') {
      // dir: which way the water runs (the arrow): down (default, high side at the wall y = 0), up, right (high at x = 0), left
      const pf0 = sk.poly ? polyFromSides(sk.poly.sides, sk.poly.diags) : null;
      const dir = sk.dir || 'down', alongX = dir === 'left' || dir === 'right', L = pf0 && pf0.ok ? pf0.L : +sk.L, W = pf0 && pf0.ok ? pf0.W : +sk.W, span = alongX ? L : W, byCm = sk.hHi != null && sk.hHi !== '', lo = byCm ? Math.max(0, +sk.hLo || 0) * 10 : 0, a = (+sk.slope || 5) * Math.PI / 180;
      const rise = byCm ? Math.max(0, (+sk.hHi || 0) * 10 - lo) : span * Math.tan(a), nx = Math.max(1, +sk.nx || 1), ny = Math.max(1, +sk.ny || 1); // by cm: the high side and the low side heights (cm) instead of an angle
      g.slopeDeg = Math.atan2(rise, span) * 180 / Math.PI; g.lo = lo;
      const z = (x, y) => lo + (dir === 'up' ? rise * y / W : dir === 'right' ? rise * (1 - x / L) : dir === 'left' ? rise * x / L : rise * (1 - y / W)), P = (x, y) => [x, y, z(x, y)];
      g.dir = dir;
      if (sk.poly) { // irregular outline from the side lengths
        const pf = polyFromSides(sk.poly.sides, sk.poly.diags); g.pf = pf; if (!pf.ok) { g.L = L; g.W = W; g.rise = rise; g.polyErr = pf.msg; return g; }
        const pg = pf.pts, n = pg.length; g.poly = pg; g.L = L; g.W = W; g.rise = rise;
        for (let i = 0; i < n; i++) { const a = pg[i], b = pg[(i + 1) % n], onWall = WS.has('e' + i);
          seg([P(a[0], a[1]), P(b[0], b[1])], 'mul', onWall ? 'ضلع على الحائط' : 'إطار محيط — ضلع ' + String.fromCharCode(65 + i) + String.fromCharCode(65 + (i + 1) % n), { wall: onWall, edge: i });
          if (onWall) g.flash += Math.hypot(b[0] - a[0], b[1] - a[1]); g.anchors += 1 + Math.floor(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1000); }
        const xs = Array.from({ length: nx - 1 }, (_, i) => L * (i + 1) / nx), ys = Array.from({ length: ny - 1 }, (_, j) => W * (j + 1) / ny);
        for (const x of xs) for (const [y0, y1] of polyCuts(pg, 0, x)) { seg([P(x, y0), P(x, y1)], 'mul', 'رافتر وسط'); g.anchors += 2; }
        for (const y of ys) for (const [x0, x1] of polyCuts(pg, 1, y)) { const cuts = [x0, ...xs.filter(x => x > x0 + 1 && x < x1 - 1), x1];
          for (let k = 0; k + 1 < cuts.length; k++) { seg([P(cuts[k], y), P(cuts[k + 1], y)], 'tr', 'عرضي (ترانزوم)', { between: 1 }); g.joints += 2; } }
        const X = [0, ...xs, L], Y = [0, ...ys, W];
        for (let j = 0; j + 1 < Y.length; j++) for (let i = 0; i + 1 < X.length; i++) {
          const c = clipRect(pg, X[i], Y[j], X[i + 1], Y[j + 1]); if (c.length < 3) continue;
          let ar = 0; for (let k = 0; k < c.length; k++) ar += c[k][0] * c[(k + 1) % c.length][1] - c[(k + 1) % c.length][0] * c[k][1]; if (Math.abs(ar) / 2 < 2500) continue;
          const bx0 = Math.min(...c.map(p => p[0])), bx1 = Math.max(...c.map(p => p[0])), by0 = Math.min(...c.map(p => p[1])), by1 = Math.max(...c.map(p => p[1]));
          const rect = c.length === 4 && Math.abs(Math.abs(ar) / 2 - (bx1 - bx0) * (by1 - by0)) < 100;
          g.panes.push({ poly: c.map(p => P(p[0], p[1])), w: D3(P(bx0, by0), P(bx1, by0)), h: D3(P(bx0, by0), P(bx0, by1)), irr: !rect }); }
        return g;
      }
      const N = sk.lshape ? (() => { const nw = Math.min(+sk.lshape.nw || 0, L - 200), nh = Math.min(+sk.lshape.nh || 0, W - 200), c = sk.lshape.corner || 'RB';
        const x0 = c[0] === 'R' ? L - nw : 0, y0 = c[1] === 'B' ? W - nh : 0; return { x0, x1: x0 + nw, y0, y1: y0 + nh }; })() : null;
      g.rise = rise; g.notch = N; g.L = L; g.W = W;
      const uniq = arr => [...new Set(arr.map(v => Math.round(v)))].sort((p, q) => p - q);
      // with an empty corner (L shape) the bars are spread on each side of the corner line on its own, so no thin strip of glass is left next to it (sk.even = old equal grid)
      const spread = (len, n, cuts) => { if (!cuts.length || sk.even) return uniq([...Array.from({ length: n + 1 }, (_, i) => len * i / n), ...cuts]);
        const pts = uniq([0, ...cuts, len]), step = len / n, out = [];
        for (let k = 0; k < pts.length - 1; k++) { const a0 = pts[k], b0 = pts[k + 1], m = Math.max(1, Math.round((b0 - a0) / step)); for (let i = 0; i < m; i++) out.push(a0 + (b0 - a0) * i / m); }
        out.push(len); return uniq(out); };
      const xs = spread(L, nx, N ? [N.x0, N.x1].filter(v => v > 0 && v < L) : []);
      const ys = spread(W, ny, N ? [N.y0, N.y1].filter(v => v > 0 && v < W) : []);
      const cell = (i, j) => i >= 0 && j >= 0 && i < xs.length - 1 && j < ys.length - 1 && !(N && (xs[i] + xs[i + 1]) / 2 > N.x0 && (xs[i] + xs[i + 1]) / 2 < N.x1 && (ys[j] + ys[j + 1]) / 2 > N.y0 && (ys[j] + ys[j + 1]) / 2 < N.y1);
      // bars the designer deleted (sk.del = ['v:i:j' rafter piece on x line i in row j, 'h:i:j' purlin piece on y line j in column i]): the panes on both sides become one big pane
      const del = new Set(sk.del || []), inner = (k, a, b) => a && b && del.has(k); // only a bar between two glass panes can go
      for (let i = 0; i < xs.length; i++) {
        let start = null; const edge = (j) => cell(i - 1, j) !== cell(i, j);
        for (let j = 0; j <= ys.length - 1; j++) {
          const on = j < ys.length - 1 && (cell(i - 1, j) || cell(i, j)) && !inner('v:' + i + ':' + j, cell(i - 1, j), cell(i, j));
          if (on && start == null) start = j;
          if ((!on || j === ys.length - 1) && start != null) { const e2 = on ? j + 1 : j, onWall = (i === 0 && WS.has('l')) || (i === xs.length - 1 && WS.has('r')); seg([P(xs[i], ys[start]), P(xs[i], ys[e2])], 'mul', onWall ? 'لوح على الحائط' : edge(start) ? 'رافتر طرفي' : 'رافتر (عمود)', onWall ? { wall: true } : undefined); if (onWall) g.flash += ys[e2] - ys[start]; g.anchors += 2; start = null; }
        }
        for (let j = 0; j < ys.length - 1; j++) if (cell(i - 1, j) && cell(i, j)) g.keys = (g.keys || []).concat([{ k: 'v:' + i + ':' + j, a: P(xs[i], ys[j]), b: P(xs[i], ys[j + 1]), off: del.has('v:' + i + ':' + j) }]);
      }
      // purlins / transoms between rafters
      for (let j = 0; j < ys.length; j++) for (let i = 0; i < xs.length - 1; i++) {
        const up = cell(i, j - 1), dn = cell(i, j); if (!up && !dn) continue;
        if (up && dn) { const k = 'h:' + i + ':' + j; g.keys = (g.keys || []).concat([{ k, a: P(xs[i], ys[j]), b: P(xs[i + 1], ys[j]), off: del.has(k) }]); if (del.has(k)) continue; }
        const onWall = (j === 0 && WS.has('t')) || (j === ys.length - 1 && WS.has('b'));
        seg([P(xs[i], ys[j]), P(xs[i + 1], ys[j])], 'tr', onWall ? 'لوح على الحائط' : up && dn ? 'عرضي (ترانزوم)' : 'عرضي طرفي', { between: 1, wall: onWall });
        if (onWall) g.flash += xs[i + 1] - xs[i];
        g.joints += 2;
      }
      // panes: cells joined across deleted bars (union-find); a joined group is cut as its bounding rectangle
      const id = (i, j) => j * (xs.length - 1) + i, par = {}, fnd = a => par[a] === a ? a : (par[a] = fnd(par[a]));
      for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) if (cell(i, j)) par[id(i, j)] = id(i, j);
      const join = (a, b) => { const ra = fnd(a), rb = fnd(b); if (ra !== rb) par[ra] = rb; };
      for (const k of del) { const [t2, i, j] = k.split(':'), I = +i, J = +j;
        if (t2 === 'v' && cell(I - 1, J) && cell(I, J)) join(id(I - 1, J), id(I, J)); if (t2 === 'h' && cell(I, J - 1) && cell(I, J)) join(id(I, J - 1), id(I, J)); }
      const grp = {}; for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) if (cell(i, j)) (grp[fnd(id(i, j))] = grp[fnd(id(i, j))] || []).push([i, j]);
      for (const cs of Object.values(grp)) { const i0 = Math.min(...cs.map(c => c[0])), i1 = Math.max(...cs.map(c => c[0])) + 1, j0 = Math.min(...cs.map(c => c[1])), j1 = Math.max(...cs.map(c => c[1])) + 1;
        g.panes.push({ poly: [P(xs[i0], ys[j0]), P(xs[i1], ys[j0]), P(xs[i1], ys[j1]), P(xs[i0], ys[j1])], w: D3(P(xs[i0], ys[j0]), P(xs[i1], ys[j0])), h: D3(P(xs[i0], ys[j0]), P(xs[i0], ys[j1])), big: cs.length > 1, odd: cs.length !== (i1 - i0) * (j1 - j0) }); }
    } else if (t === 'pyr') {
      const L = +sk.L, W = +sk.W, Hh = +sk.rise || 800, n = Math.max(1, +sk.n || 1);
      const A = wall ? [L / 2, 0, Hh] : [L / 2, W / 2, Hh];
      g.rise = Hh; g.L = L; g.W = W; g.apex = A;
      const C = [[0, 0, 0], [L, 0, 0], [L, W, 0], [0, W, 0]];
      const edges = wall ? [[1, 2], [2, 3], [3, 0]] : [[0, 1], [1, 2], [2, 3], [3, 0]];
      for (const [ia, ib] of edges) {
        const p = C[ia], q = C[ib], pts = Array.from({ length: n + 1 }, (_, i) => [p[0] + (q[0] - p[0]) * i / n, p[1] + (q[1] - p[1]) * i / n, 0]);
        for (let i = 1; i < n; i++) seg([pts[i], A], 'mul', 'رافتر وسط');
        for (let i = 0; i < n; i++) { seg([pts[i], pts[i + 1]], 'tr', 'قاعدة (ترانزوم)', { between: 1 }); g.panes.push({ poly: [pts[i], pts[i + 1], A], w: D3(pts[i], pts[i + 1]), h: Math.max(D3(pts[i], A), D3(pts[i + 1], A)), tri: 1 }); }
        g.anchors += n; g.joints += 2 * n;
      }
      for (const k of (wall ? [2, 3] : [0, 1, 2, 3])) seg([C[k], A], 'mul', 'ضلع زاوية (هيب)');
      if (wall) { seg([C[0], A], 'mul', 'ضلع على الحائط', { wall: 1 }); seg([C[1], A], 'mul', 'ضلع على الحائط', { wall: 1 }); g.flash += D3(C[0], A) + D3(C[1], A); }
    } else {
      const D = +sk.D || +sk.L, a = D / 2, h = Math.min(+sk.rise || D / 4, a), R = (a * a + h * h) / (2 * h), th = Math.asin(Math.min(1, a / R));
      const ribs = Math.max(3, +sk.ribs || 8), rings = Math.max(1, +sk.rings || 2), cx = a, cy = wall ? 0 : a;
      const span = wall ? Math.PI : 2 * Math.PI, nR = wall ? ribs + 1 : ribs; // half dome: ribs fan from wall to wall
      const ang = i => wall ? Math.PI * i / ribs : 2 * Math.PI * i / ribs;
      const S = (q, phi) => [cx + R * Math.sin(phi) * Math.cos(q), cy + R * Math.sin(phi) * Math.sin(q), R * Math.cos(phi) - (R - h)];
      g.R = R; g.rise = h; g.L = D; g.W = wall ? a : D; g.center = [cx, cy];
      const arc = R * th, steps = 10;
      for (let i = 0; i < nR; i++) { const q = ang(i), onWall = wall && (i === 0 || i === ribs); seg(Array.from({ length: steps + 1 }, (_, k) => S(q, th * (1 - k / steps))), 'mul', onWall ? 'ضلع مقوس على الحائط' : 'ضلع مقوس', { bend: arc, wall: onWall }); if (onWall) g.flash += arc; }
      for (let k = 0; k < rings; k++) {
        const p1 = th * (1 - k / rings), p2 = th * (1 - (k + 1) / rings);
        for (let i = 0; i < ribs; i++) {
          const q1 = ang(i), q2 = ang(i + 1);
          seg([S(q1, p1), S(q2, p1)], 'tr', k === 0 ? 'حلقة القاعدة' : 'حلقة', { between: 1 });
          const top = k === rings - 1;
          g.panes.push({ poly: top ? [S(q1, p1), S(q2, p1), [cx, cy, h]] : [S(q1, p1), S(q2, p1), S(q2, p2), S(q1, p2)], w: D3(S(q1, p1), S(q2, p1)), h: R * (p1 - p2), tri: top ? 1 : 0 });
        }
      }
      if (wall) { seg([S(0, th), S(Math.PI, th)], 'tr', 'لوح على الحائط', { wall: 1 }); g.flash += D; }
      g.anchors = nR; g.joints = 2 * ribs * rings;
    }
    for (const s2 of g.segs) { let len = 0; for (let k = 1; k < s2.pts.length; k++) len += D3(s2.pts[k - 1], s2.pts[k]); s2.len = len; }
    return g;
  }
  // flat skylight: the faces left open between the roof and the sloped glass — the 2 sides (trapezoids) and the high / low ends; a face on the wall needs no sheet
  function skySides(sk, g) {
    if (g.poly) { const pg = g.poly, n = pg.length; const out2 = [];
      const zAt = (x, y) => { const lo2 = g.lo || 0, r = g.rise || 0, d = g.dir || 'down'; return lo2 + (d === 'up' ? r * y / g.W : d === 'right' ? r * (1 - x / g.L) : d === 'left' ? r * x / g.L : r * (1 - y / g.W)); };
      const WS = skyWalls(sk); for (let i = 0; i < n; i++) { if (WS.has('e' + i)) continue; const a = pg[i], b = pg[(i + 1) % n], len = Math.hypot(b[0] - a[0], b[1] - a[1]), h1 = zAt(a[0], a[1]), h2 = zAt(b[0], b[1]);
        if (h1 + h2 > 1) out2.push({ k: 'e' + i, n: 'ضلع ' + String.fromCharCode(65 + i) + String.fromCharCode(65 + (i + 1) % n), a: len * (h1 + h2) / 2, w: len, h1, h2 }); }
      return out2; }
    const dir = g.dir || 'down', ax = dir === 'left' || dir === 'right', S = ax ? g.L : g.W, C = ax ? g.W : g.L, lo = g.lo || 0, hi = lo + (g.rise || 0), WS = skyWalls(sk), f = [];
    // which plan side each face stands on (a face against a wall needs no sheet)
    const at = ax ? { side0: 't', side1: 'b', hi: dir === 'right' ? 'l' : 'r', lo: dir === 'right' ? 'r' : 'l' } : { side0: 'l', side1: 'r', hi: dir === 'up' ? 'b' : 't', lo: dir === 'up' ? 't' : 'b' };
    for (const k of ['side0', 'side1']) if (!WS.has(at[k])) f.push({ k, n: 'جنب', a: S * (hi + lo) / 2, w: S, h1: hi, h2: lo });
    if (hi > 1 && !WS.has(at.hi)) f.push({ k: 'hi', n: 'الطرف العالي', a: C * hi, w: C, h1: hi, h2: hi });
    if (lo > 1 && !WS.has(at.lo)) f.push({ k: 'lo', n: 'الطرف الواطي', a: C * lo, w: C, h1: lo, h2: lo });
    return f;
  }
  function computeSky(lib, item, s, out, ctx) {
    const P = k => lib.cwPrice(k), sk = item.sky, ssg = s.cwType === 'SSG', face = 50;
    const mul = lib.prof['cw-mul'], tr = lib.prof['cw-tr'], pp = lib.prof['cw-pp'], cap = lib.prof['cw-cap'], sub = lib.prof['cw-sub'];
    const add = (p, len, n, ang, role) => { if (p && len > 0) out.pieces.push({ prof: p.id, len: Math.round(len), n, ang, role }); };
    const g = skyGeom(sk); out.sky = g;
    let memberLen = 0, silicone = 0;
    for (const m of g.segs) {
      const len = m.between ? m.len - face : m.len;
      add(m.kind === 'mul' ? mul : tr, len, 1, sk.type === 'flat' ? '90/90' : 'زاوية مركبة', m.role); memberLen += len;
      if (!ssg && !m.wall) { add(pp, len, 1, '90/90', 'ضاغط'); add(cap, len, 1, '90/90', 'غطاء كاب'); }
      if (m.bend) out.bend = (out.bend || 0) + m.bend * (ssg || m.wall ? 1 : 3); // rib + pressure plate + cap all bent
    }
    for (const p of g.panes) {
      const gw = ssg ? p.w - 20 : p.w - face + 30, gh = ssg ? p.h - 20 : p.h - face + 30;
      out.glass.push({ name: item.glass, w: Math.round(gw), h: Math.round(gh), label: p.tri ? 'زجاج مثلث (يتقص من مستطيل)' : p.irr ? 'زجاج غير منتظم (يتقص من مستطيل)' : 'زجاج سكاي لايت' });
      if (ssg) { add(sub, (p.tri ? 1.6 : 2) * (gw + gh), 1, '45/45', 'كاسيت (إطار لصق)'); silicone += 2 * (gw + gh); }
    }
    out.conn.push({ name: 'زاوية تثبيت (أنكر)', n: g.anchors, price: P('anchor'), sk: 'cwp:anchor' });
    out.conn.push({ name: sk.type === 'flat' ? 'وصلة عرضي T' : 'وصلة / رأس تجميع', n: g.joints + (sk.type === 'flat' ? 0 : 1), price: P('tcleat'), sk: 'cwp:tcleat' });
    if (sk.type === 'flat' && sk.sideSheet !== false) { // the open sides under the slope are closed with aluminium sheet in the profile colour (no gap seen from the side)
      const sh = skySides(sk, g), a = sh.reduce((t, f) => t + f.a, 0) / 1e6;
      if (a > 0) out.conn.push({ name: 'شيت ألمنيوم تسكير جوانب السكاي لايت بلون الألمنيوم (م²) — ' + sh.map(f => f.n).join(' + '), code: 'SHEET 1.5MM', n: Math.round(a * 100) / 100, price: lib.cwPrice ? lib.cwPrice('fillSheet') : 0, sk: 'cwp:fillSheet' }); }
    if (g.flash > 0) out.conn.push({ name: 'فلاشنج وعزل على الحائط (م)', n: Math.round(g.flash / 10) / 100, price: P('flash'), sk: 'cwp:flash' });
    if (ssg) { out.conn.push({ name: 'سيليكون إنشائي (م)', n: Math.round(silicone / 10) / 100, price: P('ssgSil'), sk: 'cwp:ssgSil' }); out.conn.push({ name: 'سيليكون عزل الفواصل (م)', n: Math.round(memberLen / 10) / 100, price: P('weather'), sk: 'cwp:weather' }); }
    else out.conn.push({ name: 'جلدة EPDM ومسامير الضاغط (م)', n: Math.round(memberLen / 10) / 100, price: P('capKit'), sk: 'cwp:capKit' });
    // same profile, length and role → one cut-list line with a count
    const mg = new Map(); for (const p of out.pieces) { const k = [p.prof, p.len, p.role, p.ang].join('|'); if (mg.has(k)) mg.get(k).n += p.n; else mg.set(k, p); }
    out.pieces = [...mg.values()];
    return finish(lib, item, out, ctx);
  }

  // infill other than glass (حشوة): aluminium sheet / dummy panel / louver set per cell (node.fill) — taken out of the glass list and priced per m²
  const FILL_N = { sheet: 'شيت ألمنيوم', dummy: 'دومي', louver: 'لوفر' };
  const FILL_CODE = { dummy: 'UI-058', sheet: 'SHEET 1.5MM', louver: '6573' }; // 6573 LOUVER BLADE // UI-058 DOMMY PLAIN (profile slats)
  function applyFill(lib, item, out) {
    if (!item.tree) return;
    const node = p => { let n = item.tree; if (!p) return n; for (const i of String(p).split('.')) { if (!n || !n.kids) return null; n = n.kids[+i]; } return n; };
    const keep = [], agg = {}; let shMax = 0;
    for (const g of out.glass) {
      const n = g.path != null ? node(g.path) : null, f = n && (n.fillP && g.pi != null && n.fillP[g.pi] != null ? n.fillP[g.pi] : n.fill); // fillP: one pane of a leaf split by a bar
      if (f === 'pipe') { // pipes standing in the pane (no glass): n bars of the pane height, spread evenly
        const pf = item.pipeFill || {}, pp = +pf.p || 50, gp = +pf.gap || 100, pr = lib.prof['pipe-' + pp] || lib.prof['pipe-50'], hz = pf.dir === 'H', nB = Math.max(0, Math.floor(((hz ? g.h : g.w) + gp) / (pp + gp)) - 1);
        if (pr && nB) out.pieces.push({ prof: pr.id, len: Math.round(hz ? g.w : g.h), n: nB, ang: '90/90', role: hz ? 'بايب أفقي بدل الزجاج' : 'بايب عمودي بدل الزجاج' });
        out.pipeFillM2 = (out.pipeFillM2 || 0) + g.w * g.h / 1e6; // sold by the m² of the pane the pipes fill
        out.conn.push({ name: 'لحام / تثبيت بايب داخل الدرفة', n: 2 * nB, price: lib.cwPrice ? lib.cwPrice('pipeWeld') : 0, sk: 'cwp:pipeWeld' }); }
      else if (f && FILL_N[f]) { agg[f] = (agg[f] || 0) + g.w * g.h / 1e6; if (f === 'sheet') { const SW = 1220, SH = 2440, fit = (a, b) => Math.ceil(a / SW) * Math.ceil(b / SH); shMax = Math.max(shMax, Math.min(fit(g.w, g.h), fit(g.h, g.w))); } (out.infill = out.infill || []).push(Object.assign({}, g, { fill: f, label: FILL_N[f] })); }
      else keep.push(g);
    }
    out.glass = keep;
    if (agg.sheet) { const n = Math.max(shMax, Math.ceil(agg.sheet / 2.9768 - 1e-9)); // whole sheets 2440 × 1220: the offcut is charged to the client
      const P = k => lib.cwPrice ? lib.cwPrice(k) : 0, foam = agg.sheet < 1; // always a sheet on both faces; core: plywood 18 mm cut to the sheet, or foam when under 1 m²
      out.conn.push({ name: 'شيت ألمنيوم 1.5 بدل الزجاج (وجهين) — حبة 2440×1220', code: FILL_CODE.sheet, n: 2 * n, unit: 'حبة', price: P('sheetPcs'), sk: 'cwp:sheetPcs', sheetM2: n * 2.9768 });
      out.conn.push(foam ? { name: 'فوم 18 ملم داخل الشيت (أقل من 1 م²) — حبة 2440×1220', code: 'SQCSTM1', n, unit: 'حبة', price: P('foamPcs'), sk: 'cwp:foamPcs', sheetM2: 0 }
        : { name: 'خشب فلاي وود 18 ملم داخل الشيت — حبة 2440×1220', code: 'PLYWOOD 18MM', n, unit: 'حبة', price: P('plyPcs'), sk: 'cwp:plyPcs', sheetM2: 0 }); delete agg.sheet; }
    for (const f in agg) out.conn.push({ name: FILL_N[f] + ' بدل الزجاج (م²)', code: FILL_CODE[f], n: Math.round(agg[f] * 100) / 100, price: lib.cwPrice ? lib.cwPrice('fill' + f[0].toUpperCase() + f.slice(1)) : 0, sk: 'cwp:fill' + f[0].toUpperCase() + f.slice(1) });
  }
  function finish(lib, item, out, ctx) {
    // glass sizes by the company's deduction table (per system): every pane = its opening minus a deduction per side (frame / mullion / floor), by pane kind (fixed, sash, door), minus the system's extra
    { const s0 = lib.sys[item.sys], GD = s0 && s0.type === 'Opening' && api.glassDed ? api.glassDed(s0) : null;
      if (GD && !(item.shape && item.shape.type) && !item.curve) for (const g of out.glass) {
        if (g.pi != null || g.fill) continue; const c = (out.cells || []).find(x => x.path && x.path.join('.') === g.path && !x.half && (x.t === 'fix' || x.t === 'wing')); if (!c || !c.r) continue;
        const k = c.t === 'fix' ? 'fix' : /Door/.test(c.fn || '') ? 'door' : 'sash', d = e2 => e2 === 'frame' ? +GD[k + 'F'] || 0 : e2 === 'mull' ? +GD[k + 'M'] || 0 : e2 === 'floor' ? +GD.doorB || 0 : 0, x = +GD.extra || 0;
        g.w = Math.round((c.r.x1 - c.r.x0) - d(c.r.L) - d(c.r.R) - x); g.h = Math.round((c.r.y1 - c.r.y0) - d(c.r.T) - d(c.r.B) - x); g.ded = 1; } }
    // window bent along a round wall (كيرف): every horizontal member and every pane follows the radius. Horizontal = its length grows when the item gets wider
    if (item.curve && +item.curve.R > 0 && !(ctx && ctx.noCurve) && out.pieces.length) {
      const f = 1.5, sc = n => { if (!n || typeof n !== 'object') return n; const m = Object.assign({}, n); if (m.t === 'split' && m.dir === 'V' && m.at) m.at = m.at.map(x => +x * f); if (m.inner && m.inner.dir === 'V') m.inner = Object.assign({}, m.inner, { at: m.inner.at.map(x => +x * f) }); if (m.kids) m.kids = m.kids.map(sc); return m; };
      let B = null; try { B = compute(lib, Object.assign({}, item, { W: +item.W * f, tree: sc(item.tree) }), Object.assign({}, ctx, { noCurve: 1 })); } catch (e) {}
      const R = Math.round(+item.curve.R);
      if (B && B.pieces.length === out.pieces.length) out.pieces.forEach((p, i) => { const q = B.pieces[i]; if (q && q.prof === p.prof && q.len - p.len > 20) { p.ang = 'مقوس'; p.role = (p.role || '') + ` (مقوس R${R})`; out.bend = (out.bend || 0) + p.len * p.n; } });
      else out.warn.push('الكيرف: ما قدرت أحدد القطع الأفقية — راجع قائمة القص');
      for (const g of out.glass) { g.label = (g.label || '') + ' — زجاج مقوس R' + R; g.bent = R; }
    }
    { const at = p => { let nd = item.tree; if (p == null || p === '') return nd; for (const i of String(p).split('.')) { if (!nd || !nd.kids) return null; nd = nd.kids[+i]; } return nd; }; for (const g of out.glass) { const nd = at(g.path); if (nd && nd.frost) { g.frost = 1; if (!/رش رملي/.test(g.label || '')) g.label = (g.label || '') + ' — رش رملي'; } } } // sandblasted panes (رش رملي): same glass price, marked for the glass order
    { const fans = {}; (function walk(nd) { if (!nd || typeof nd !== 'object') return; if (+nd.fan) fans[nd.fan] = (fans[nd.fan] || 0) + 1; (nd.kids || []).forEach(walk); })(item.tree); // exhaust fan holes (فتحة شفاط) cut in the glass
      for (const f in fans) out.conn.push({ name: `فتحة شفاط ${f} انش بالزجاج`, n: fans[f], price: lib.cwPrice ? lib.cwPrice('fan' + f) : 0, sk: 'cwp:fan' + f }); }
    for (const c of out.cells || []) if (c.t === 'wing' && /TiltTurn/.test(c.fn || '') && c.r && c.r.x1 - c.r.x0 < 400) { out.warn.push(`عرض الدرفة ${Math.round(c.r.x1 - c.r.x0)} ملم أقل من 400 — ما تركب عليها دبل أكشن`); break; }
    applyFill(lib, item, out);
    if (item.box && +item.box.depth > 0) { // box (صندوق كهرباء…): sides of the given depth (+ a back panel) in aluminium sheet, and the 4 depth edges in angle
      const d = +item.box.depth, W = +item.W, H = +item.H, a = (2 * (W + H) * d + (item.box.back === false ? 0 : W * H)) / 1e6;
      out.conn.push({ name: 'شيت ألمنيوم جوانب الصندوق' + (item.box.back === false ? '' : ' + الظهر') + ' (م²)', n: Math.round(a * 100) / 100, price: lib.cwPrice ? lib.cwPrice('fillSheet') : 0, sk: 'cwp:fillSheet' });
      out.conn.push({ name: 'زاوية ألمنيوم لأركان الصندوق (م)', n: Math.round((4 * d + (item.box.back === false ? 0 : 2 * (W + H))) / 10) / 100, price: 0 });
      out.box = { depth: d, back: item.box.back !== false }; }
    const sv = (ctx && ctx.saved) || {};
    const colO = lib.L.colors.find(c => c.id === item.color) || {}, col = colO.name || '';
    const wasteC = lib.overrides.wasteAll != null ? +lib.overrides.wasteAll : 12; // one cutting-waste % for every colour (default 12%, like coloured powder coating)
    const minA = +lib.S.MinGlassArea || 0;
    let profile = 0, glass = 0, acc = 0, weight = 0;
    for (const p of out.pieces) {
      const pr = lib.prof[p.prof], part = lib.part(p.prof, p.color || item.color); // p.color: pieces of a unit set into a façade keep their own system colour
      p.code = part ? part.code : pr.name; p.name = pr.name; p.partId = part && part.id;
      const wt = lib.weight(pr.id); p.wt = wt;
      const kg = 0 /* profiles are priced by the metre only */, po = part && lib.overrides['part:' + part.id] != null;
      p.unit = (!po && kg > 0 && !ctx.useSaved) ? wt * kg : sv[pr.name + ' ' + col] != null ? sv[pr.name + ' ' + col] : sv[pr.name] != null ? sv[pr.name] : (part ? part.price : 0);
      p.cost = pr.type === 'Gasket' && !pr.priced ? 0 : (p.len / 1000) * p.n * p.unit * (1 + wasteC / 100); // iWinDoor quote excludes gaskets
      profile += p.cost; weight += (p.len / 1000) * p.n * wt;
    }
    // a pane bigger than the stock glass sheet (default 3200 × 2250, either way round) costs extra per m²
    const ov = lib.overrides, jW = +ov['jumbo:w'] || 3200, jH = +ov['jumbo:h'] || 2250, jAdd = ov['jumbo:add'] != null ? +ov['jumbo:add'] : 120;
    for (const g of out.glass) {
      g.area = (g.w * g.h) / 1e6; g.charged = Math.max(g.area, minA);
      g.unit = sv[g.name] != null ? sv[g.name] : (lib.glassPrice(g.name) || item.gprice || 0);
      g.big = !((g.w <= jW && g.h <= jH) || (g.w <= jH && g.h <= jW));
      if (g.big && jAdd > 0) { g.over = jAdd; g.unit += jAdd; out.bigGlass = (out.bigGlass || 0) + (g.n || 1); }
      g.cost = g.charged * g.unit; glass += g.cost;
    }
    const cnt = { boltDoor: 0, boltWin: 0, sash: 0, door: 0, slide: 0, item: 1, closerOut: 0, closerIn: 0, closerHid: 0, psk: 0, lkLatch: 0, lkTriple: 0, lkCentral: 0, lkFan: 0, lkWin: 0, pushOut: 0, foldLeaf: 0, foldJoint: 0, foldGroup: 0, foldMainKey: 0, foldHBoth: 0, foldHOut: 0, foldHIn: 0, foldHKey: 0, hKey: 0, hSq: 0, hSqKey: 0 };
    if (out.fold) { cnt.foldLeaf = out.fold.n; cnt.foldJoint = out.fold.joints; cnt.foldGroup = out.fold.mk ? 0 : out.fold.groups; cnt.foldMainKey = out.fold.mk ? out.fold.groups : 0; cnt.foldHBoth = out.fold.hBoth; cnt.foldHOut = out.fold.hOut; cnt.foldHIn = out.fold.hIn; cnt.foldHKey = out.fold.hKey; }
    for (const c of out.cells) { if (c.t === 'wing') cnt[c.fn === 'Door' ? 'door' : 'sash']++; if (c.t === 'wing' && c.closer === 'out') cnt.closerOut++; if (c.t === 'wing' && c.closer === 'in') cnt.closerIn++; if (c.t === 'wing' && c.closer === 'hid') cnt.closerHid++; if (c.t === 'wing' && c.fn === 'PSK') cnt.psk++; if (c.t === 'wing' && c.passive) cnt[c.fn === 'Door' ? 'boltDoor' : 'boltWin']++; // the second leaf of a pair that also opens: مدفع top + bottom
      if (c.t === 'wing' && c.fn === 'Tilt' && c.htype === 'side' && c.lock !== 'central' && !c.passive && c.r && (+c.lh || c.r.y1 - c.r.y0) > 2000) cnt.lkWin++; // a big tilt with a handle takes the central handle (sold with it)
      if (c.t === 'wing' && c.lock) { const k = c.fn === 'Door' ? { latch: 'lkLatch', triple: 'lkTriple', central: 'lkCentral', fan: 'lkFan' }[c.lock] : (c.lock === 'central' ? 'lkWin' : null); if (k) cnt[k]++; } if (c.t === 'wing' && c.fn === 'PushOut') cnt.pushOut++; if (c.t === 'wing' && c.hstyle && cnt[c.hstyle] != null) cnt[c.hstyle]++; if (c.t === 'slide') cnt.slide += c.n; }
    const perim = 2 * (+item.W + +item.H) / 1000, garea = out.glass.reduce((a, g) => a + g.area, 0);
    for (const x of (ctx && ctx.sub ? [] : (lib.overrides.extras || []).filter(y => !y.off))) {
      let n = x.rule === 'perim' ? perim : x.rule === 'glass' ? garea : x.rule === 'area' ? (+item.W * +item.H) / 1e6 : x.rule === 'manual' ? 0 : (cnt[x.rule] || 0);
      n *= (+x.per || 1); if (/^fold/.test(x.rule)) n = Math.ceil(n - 1e-9); if (n > 0 && (x.price || (lib.overrides.sale || {})['x:' + x.id] != null || /^(closer|h[SK]|pushOut|fold|lk|psk|bolt)/.test(x.rule))) out.acc.push({ name: x.name, code: x.code || '', n: Math.round(n * 100) / 100, price: +x.price, fixed: 1, extra: 1, sk: 'x:' + x.id });
    }
    for (const e of (item.extras || [])) { const x = (lib.overrides.extras || []).find(y => y.id === e.id); if (x && !x.off && e.n) out.acc.push({ name: x.name + ' (يدوي)', n: +e.n, price: +x.price, fixed: 1, extra: 1, sk: 'x:' + x.id }); }
    for (const a of out.acc) { if (sv[a.name] != null && !a.fixed) a.price = sv[a.name]; acc += a.n * a.price; }
    if (out.bend) out.conn.push({ name: 'تقويس قطاع (م)', n: Math.round(out.bend / 10) / 100, price: lib.cwPrice('bend'), sk: 'cwp:bend' });
    for (const c of out.conn) { if (sv[c.name] != null) c.price = sv[c.name]; acc += c.n * c.price; }
    out.cost = { profile, glass, acc, total: profile + glass + acc };
    out.weight = weight;
    return out;
  }

  function price(cost, oh) {
    const p = cost.profile * (1 + oh.profile / 100), g = cost.glass * (1 + oh.glass / 100), a = cost.acc * (1 + oh.acc / 100);
    return { profile: p, glass: g, acc: a, total: p + g + a };
  }

  // First-fit-decreasing bar optimisation per part
  function optimise(lib, rows) {
    const groups = {};
    for (const r of rows) {
      const key = r.partId || r.prof;
      const g = groups[key] || (groups[key] = { key, code: r.code, name: r.name, prof: r.prof, cuts: [] });
      for (let i = 0; i < r.n * r.qty; i++) g.cuts.push({ len: r.len, ang: r.ang, item: r.item, role: r.role });
    }
    const res = [];
    for (const g of Object.values(groups)) {
      const pr = lib.prof[g.prof]; const part = lib.L.parts.find(p => p.id === g.key);
      const bar = (part && part.bar) || 5800, kerf = pr.kerf || 0, minW = pr.minWaste || 0;
      if (pr.type === 'Gasket') { res.push(Object.assign(g, { gasket: true, total: g.cuts.reduce((a, c) => a + c.len, 0) })); continue; }
      // a piece longer than the bar: full bars + the rest, joined with a connector (works for any profile)
      let joints = 0, longN = 0; const cuts = [];
      for (const c of g.cuts) {
        if (c.len <= bar) { cuts.push(c); continue; }
        const n = Math.ceil(c.len / bar); longN++; joints += n - 1; let rest = c.len;
        for (let k = 1; k <= n; k++) { const l = k < n ? bar : rest; rest -= l; cuts.push({ len: l, ang: k === 1 ? c.ang : k === n ? c.ang : '90°', item: c.item, role: `${c.role} (وصلة ${k}/${n} — طول كامل ${c.len})`, joined: c.len }); }
      }
      cuts.sort((a, b) => b.len - a.len);
      const bars = [];
      for (const c of cuts) {
        let b = bars.find(b => b.left >= c.len + (b.cuts.length ? kerf : 0));
        if (!b) { b = { cuts: [], left: bar }; bars.push(b); }
        b.left -= c.len + (b.cuts.length ? kerf : 0); b.cuts.push(c);
      }
      const used = cuts.reduce((a, c) => a + c.len, 0);
      res.push(Object.assign(g, { bar, kerf, bars, used, joints, longN, waste: bars.length ? 1 - used / (bars.length * bar) : 0, reusable: bars.filter(b => b.left >= minW).length, minW }));
    }
    return res.sort((a, b) => (a.code || '').localeCompare(b.code || ''));
  }

  // ---- iWinDoor .iwd import ----
  function guid(b64) {
    const bin = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
    const b = [...bin].map(c => c.charCodeAt(0));
    if (b.length !== 16) return '';
    const h = i => b[i].toString(16).padStart(2, '0');
    return [h(3) + h(2) + h(1) + h(0), h(5) + h(4), h(7) + h(6), h(8) + h(9), [10, 11, 12, 13, 14, 15].map(h).join('')].join('-');
  }
  const mapFn = f => ({ Turn: 'Turn', TiltTurn: 'TiltTurn', Tilt: 'Tilt', Door: 'Door', FrenchDoor: 'Door', FrenchDoorTiltTurn: 'Door', FrenchWindow: 'Turn', FrenchWindowTiltTurn: 'TiltTurn', Sliding: 'Sliding' }[f] || 'Turn');

  const kids = e => e ? [...e.childNodes].filter(n => n.nodeType === 1) : [];
  function importProject(lib, doc) {
    const P = doc.documentElement;
    const proj = { name: P.getAttribute('projectName') || '', number: P.getAttribute('projectNumber') || '', phone: P.getAttribute('projectMobile') || P.getAttribute('projectTelephone') || '', address: P.getAttribute('projectAddress') || '', items: [] };
    const q = P.getElementsByTagName('QuotationData')[0];
    if (q) proj.oh = { profile: +q.getAttribute('overheadPercentProfile') || 0, glass: +q.getAttribute('overheadPercentGlass') || 0, acc: +q.getAttribute('overheadPercentAccessory') || 0 };
    const saved = {};
    for (const sp of [...P.getElementsByTagName('SavedPrice')]) saved[sp.getAttribute('Name')] = +sp.getAttribute('UnitPrice') || 0;
    proj.saved = saved;
    const items = [...P.getElementsByTagName('item')];
    for (const it of items) {
      const frame = it.getElementsByTagName('frame')[0]; if (!frame) continue;
      const pts = kids(kids(frame).find(c => c.tagName === 'shape'));
      const xs = pts.map(p => +p.getAttribute('X')), ys = pts.map(p => +p.getAttribute('Y'));
      const W = Math.round(Math.max(...xs) - Math.min(...xs)), H = Math.round(Math.max(...ys) - Math.min(...ys));
      const sysId = guid(it.getAttribute('profileSystemID'));
      const s = lib.sys[sysId];
      const nodes = { '0': { t: 'fix' } };
      const mulls = kids(kids(frame).find(c => c.tagName === 'Mullians'));
      const getNode = code => nodes[code] || (nodes[code] = { t: 'fix' });
      const bySurf = {};
      for (const m of mulls) {
        const code = m.getAttribute('surfacePositionCode');
        (bySurf[code] = bySurf[code] || []).push({ dir: m.getAttribute('direction') === 'Vertical' ? 'V' : 'H', i: +m.getAttribute('mullianOnePositionIndex') || 0, q: parseFloat(m.getAttribute('mullianQuotaString')) || 0 });
      }
      const codes = Object.keys(bySurf).sort((a, b) => a.length - b.length);
      for (const code of codes) {
        const list = bySurf[code].sort((a, b) => a.i - b.i);
        const n = getNode(code); if (n.t === 'split') continue;
        Object.assign(n, { t: 'split', dir: list[0].dir, at: list.map(x => x.q), kids: [] });
        for (let i = 0; i <= list.length; i++) n.kids[i] = getNode(code + '-' + i);
      }
      const wings = kids(kids(frame).find(c => c.tagName === 'Wings'));
      if (s && s.type === 'TwoRailSliding') { nodes['0'] = { t: 'slide', n: Math.max(2, wings.length) }; }
      else for (const w of wings) {
        const par = kids(w).find(c => c.tagName === 'wingParameter');
        const fn = par ? mapFn(par.getAttribute('wingFunction')) : 'Turn';
        const n = getNode(w.getAttribute('positionCode')); if (n.t !== 'split') { n.t = 'wing'; n.fn = fn; n.side = par && par.getAttribute('gripSide') === 'left' ? 'L' : 'R'; }
      }
      proj.items.push({ id: Math.random().toString(36).slice(2), name: String(it.getAttribute('ItemName') || '').replace(/^(\s*(النسخ|نسخة|نسخ|Copy of|Copy)\s+)+/i, '').trim(), code: it.getAttribute('InstallCode') || '', qty: +it.getAttribute('ItemQuantity') || 1, sys: sysId, color: guid(it.getAttribute('ColorID')), glass: it.getAttribute('glassName') || '', gprice: saved[it.getAttribute('glassName')] || undefined, W, H, tree: nodes['0'] });
    }
    return proj;
  }

  // limited editing (sales colleague after the design is done): only what doesn't change sizes, division or mounting may change.
  // The «lock signature» keeps sizes, quantity, system, mounting, outline and the whole division; a pane may turn fixed ↔ leaf freely (sashes, tilt, doors, handles, locks, fans, glass, colours)
  function lockSig(it) {
    const T = n => { if (!n || typeof n !== 'object') return null;
      if (n.t === 'split') return ['s', n.dir, (n.at || []).map(x => Math.round(+x)), (n.kids || []).map(T)];
      if (n.t === 'slide') return ['slide', +n.n || 2]; if (n.t === 'fold') return ['fold', +n.n || 0];
      if (n.t === 'fix' || n.t === 'wing') return ['leaf', n.inner ? [n.inner.dir, (n.inner.at || []).map(x => Math.round(+x))] : null, n.bars ? JSON.stringify(n.bars) : null];
      return [n.t]; };
    return JSON.stringify([Math.round(+it.W), Math.round(+it.H), +it.qty || 1, it.sys || '', it.mount || '', (it.noLip || []).slice().sort(), (it.noFrame || []).slice().sort(), it.shape || null, it.curve || null, it.box || null, it.sky || null, it.plise ? [it.plise.leaves] : null, it.cornerG || null, it.pipe || null, T(it.tree)]);
  }
  function lockCheck(oldItems, newItems) { // '' = allowed, otherwise the reason (Arabic)
    const o = new Map((oldItems || []).map(x => [x.id, x])), n = newItems || [];
    if (n.length !== o.size || n.some(x => !o.has(x.id))) return 'ما تقدر تضيف مادة جديدة أو تحذف مادة — هذا شغل قسم التصميم';
    for (const [i, x] of n.entries()) if (lockSig(x) !== lockSig(o.get(x.id))) return `المادة ${x.num || i + 1}: ممنوع تغيير المقاسات أو العدد أو التقسيم أو القواطع أو مكان التركيب (داخلي/خارجي) أو النظام`;
    return '';
  }
  const api = { polyFromSides, skySides, skyWalls, lockSig, lockCheck, SHAPE_LIB, shapeEdges, shapePoly, flCfg, foldCfg, foldTs, foldMainJ, skyGeom, makeLib, compute, price, optimise, importProject, guid, FN };
  if (typeof module !== 'undefined') module.exports = api; else root.Eng = api;
})(this);
