/* גלקסיית הסוכנים — standalone PWA. Data comes only from status.json (inline fallback if fetch fails). */
(function () {
  'use strict';
  var SVGNS = 'http://www.w3.org/2000/svg';
  var POLL_MS = 60000;
  var INK = '#EEF1FF', SPACE = '#070B1F';
  var KIND_LABEL = { active: 'משימה פעילה', ongoing: 'עבודה שוטפת', done: 'הושלם', idle: 'אין משימה פתוחה', unknown: 'אין נתון מאומת' };

  var state = { data: null, query: '', filter: 'הכול', selected: null, hovered: null, compact: false, lastOk: null, lastTry: null, failed: false };
  var $ = function (id) { return document.getElementById(id); };

  function el(tag, attrs, text) {
    var n = document.createElement(tag);
    if (attrs) for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    return n;
  }
  function sv(tag, attrs, text) {
    var n = document.createElementNS(SVGNS, tag);
    if (attrs) for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  var pctText = function (n) { return '\u200E' + n + '%\u200E'; };
  var fmt = function (iso, withDate) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d)) return '';
    var o = { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
    if (withDate) { o.day = 'numeric'; o.month = 'numeric'; }
    return new Intl.DateTimeFormat('he-IL', o).format(d);
  };
  var colorOf = function (cat) {
    var c = state.data.categories.filter(function (x) { return x.name === cat; })[0];
    return c ? c.color : '#9AA4C8';
  };
  var byKey = function (k) { return state.data.agents.filter(function (a) { return a.k === k; })[0]; };
  var pos = function (a) { return state.compact ? a.pos.c : a.pos.w; };

  /* ---------- data loading ---------- */
  function load(manual) {
    var btn = $('refresh'), dot = $('dot');
    btn.classList.add('spin'); dot.className = 'dot busy';
    state.lastTry = Date.now();
    return fetch('./status.json?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) {
        if (!j || !Array.isArray(j.agents) || !j.agents.length) throw new Error('bad data');
        state.data = j; state.lastOk = Date.now(); state.failed = false;
      })
      .catch(function () {
        state.failed = true;
        if (!state.data) {
          try { var fb = JSON.parse($('fallback-status').textContent); if (fb && fb.agents) state.data = fb; } catch (e) { /* none */ }
        }
      })
      .then(function () { btn.classList.remove('spin'); render(); });
  }

  /* ---------- rendering ---------- */
  function matches(a) {
    var inCat = state.filter === 'הכול' || a.category === state.filter || (a.k === 'main' && state.filter === 'ניהול ומרכזי');
    var q = state.query.trim();
    var hay = [a.name, a.alias || '', a.category, a.role, a.pairs, a.keywords].join(' ');
    return inCat && (q === '' || hay.indexOf(q) !== -1);
  }

  function renderHeader() {
    var d = state.data, dot = $('dot');
    $('updated').textContent = d ? 'עודכן ' + fmt(d.generatedAt, true) : 'אין נתונים';
    var chk = '';
    if (state.failed) chk = state.lastOk ? 'הרענון האחרון נכשל, מוצגים נתונים קודמים' : 'אין חיבור, מוצגים נתוני גיבוי';
    else if (state.lastOk) chk = 'נבדק ' + fmt(new Date(state.lastOk).toISOString(), false);
    $('checked').textContent = chk;
    dot.className = 'dot ' + (state.failed ? 'err' : 'ok');
  }

  function stripItems() {
    var items = [];
    state.data.agents.forEach(function (a) {
      var p = a.progress;
      if (p.kind === 'active' && typeof p.pct === 'number') items.push({ a: a, label: p.task, pct: p.pct });
      if (p.extra) items.push({ a: a, label: p.extra.task, pct: p.extra.pct });
    });
    return items;
  }

  function renderStrip() {
    var box = $('strip'); clear(box);
    var items = stripItems();
    $('strip-note').textContent = items.length + ' משימות פתוחות, הערכה לפי שלבים בצ\'אט של כל סוכן. נכון ל־' + fmt(state.data.progressAsOf, true);
    if (!items.length) box.appendChild(el('p', { class: 'hint' }, 'אין כרגע משימות פעילות עם אחוזי התקדמות.'));
    items.forEach(function (s) {
      var c = colorOf(s.a.category);
      var b = el('button', { type: 'button', class: 'chip' + (state.selected === s.a.id ? ' sel' : ''), style: '--c:' + c });
      var r1 = el('div', { class: 'r1' });
      r1.appendChild(el('span', { class: 'nm' }, s.a.short));
      r1.appendChild(el('span', { class: 'pc' }, pctText(s.pct)));
      b.appendChild(r1);
      b.appendChild(el('div', { class: 'tk' }, s.label));
      var bar = el('div', { class: 'bar' }); var i = el('i'); i.style.width = s.pct + '%'; bar.appendChild(i); b.appendChild(bar);
      b.addEventListener('click', function () { select(s.a.id); });
      box.appendChild(b);
    });
  }

  function renderPills() {
    var box = $('pills'); clear(box);
    var all = ['הכול'].concat(state.data.categories.map(function (c) { return c.name; }));
    all.forEach(function (name) {
      var c = name === 'הכול' ? '#cfd6ff' : colorOf(name);
      var n = name === 'הכול' ? state.data.agents.length : state.data.agents.filter(function (a) { return a.category === name; }).length;
      var b = el('button', { type: 'button', class: 'pill', 'aria-pressed': String(state.filter === name), style: '--c:' + c }, name + ' (' + n + ')');
      b.addEventListener('click', function () { state.filter = name; render(); });
      box.appendChild(b);
    });
  }

  function related(active) {
    var s = {};
    if (!active) return s;
    s[active.k] = 1; (active.rel || []).forEach(function (r) { s[r] = 1; });
    state.data.agents.forEach(function (a) { if (a.category === active.category) s[a.k] = 1; });
    s.main = 1;
    if (active.k === 'main') state.data.agents.forEach(function (a) { s[a.k] = 1; });
    return s;
  }

  /* ---------- solar system view (canvas 2D) ---------- */
  var solar = { ctx: null, W: 0, H: 0, dpr: 1, t: 0, last: 0, raf: 0, bodies: [], bg: null, tex: {}, wired: false, pointer: null };
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var BANDS = ['פיתוח ואפליקציות', 'בדיקות QA', 'שיווק ומכירות', 'תפעול ורכש'];

  function usageEntry(a) {
    var u = state.data && state.data.usage;
    if (!u || !u.agents) return null;
    for (var i = 0; i < u.agents.length; i++) if (u.agents[i].name === a.name) return u.agents[i];
    return null;
  }
  function shareOf(a) { var e = usageEntry(a); return e ? e.share_pct : 0; }
  function shareText(a) {
    var e = usageEntry(a);
    if (!e) return '—';
    if (e.display) return '\u200E' + e.display + '\u200E';
    if (e.share_pct < 1) return '\u200E<1%\u200E';
    return pctText(e.share_pct);
  }
  var USAGE_LABEL = 'ניצול יחסי (% מסך השימוש, 7 ימים אחרונים)';

  function hexRgb(h) {
    h = h.replace('#', ''); if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function shade(h, f) { var c = hexRgb(h); return 'rgb(' + c.map(function (v) { return Math.round(Math.max(0, Math.min(255, f < 0 ? v * (1 + f) : v + (255 - v) * f))); }).join(',') + ')'; }
  function seeded(seed) { var s = seed; return function () { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }
  function hashStr(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  // texture tile: category-colored surface with bands / spots / craters
  function texture(a, color) {
    if (solar.tex[a.k]) return solar.tex[a.k];
    var S = 256, c = document.createElement('canvas'); c.width = S; c.height = S;
    var g = c.getContext('2d'), rnd = seeded(hashStr(a.k) || 7);
    var base = g.createLinearGradient(0, 0, 0, S);
    base.addColorStop(0, shade(color, 0.25)); base.addColorStop(0.5, color); base.addColorStop(1, shade(color, -0.35));
    g.fillStyle = base; g.fillRect(0, 0, S, S);
    var gaseous = shareOf(a) >= 9;
    if (gaseous) {
      var y = 0;
      while (y < S) {
        var hgt = 6 + rnd() * 22;
        g.fillStyle = rnd() > 0.5 ? shade(color, 0.3) : shade(color, -0.4);
        g.globalAlpha = 0.18 + rnd() * 0.3;
        g.beginPath(); g.moveTo(0, y);
        for (var x = 0; x <= S; x += 8) g.lineTo(x, y + Math.sin(x / 23 + rnd() * 0.2) * 3);
        g.lineTo(S, y + hgt); g.lineTo(0, y + hgt); g.closePath(); g.fill();
        y += hgt;
      }
      // storm spot
      g.globalAlpha = 0.45; g.fillStyle = shade(color, -0.55);
      g.beginPath(); g.ellipse(S * (0.25 + rnd() * 0.5), S * (0.45 + rnd() * 0.2), 26, 13, 0, 0, Math.PI * 2); g.fill();
    } else {
      for (var i = 0; i < 60; i++) {
        var r = 3 + rnd() * 16, cx = rnd() * S, cy = rnd() * S;
        g.globalAlpha = 0.12 + rnd() * 0.25;
        g.fillStyle = rnd() > 0.45 ? shade(color, -0.5) : shade(color, 0.35);
        g.beginPath(); g.ellipse(cx, cy, r, r * (0.5 + rnd() * 0.5), rnd() * 3, 0, Math.PI * 2); g.fill();
        if (rnd() > 0.7) { g.globalAlpha = 0.25; g.strokeStyle = shade(color, 0.5); g.lineWidth = 1.5; g.stroke(); }
      }
    }
    // fine grain
    g.globalAlpha = 0.08;
    for (var j = 0; j < 900; j++) { g.fillStyle = rnd() > 0.5 ? '#fff' : '#000'; g.fillRect(rnd() * S, rnd() * S, 1.5, 1.5); }
    g.globalAlpha = 1;
    solar.tex[a.k] = c;
    return c;
  }

  function layout() {
    var d = state.data, W = solar.W, H = solar.H, compact = state.compact;
    var cx = W / 2, cy = H / 2 + (compact ? 6 : 0);
    var cats = BANDS.filter(function (c) { return d.agents.some(function (a) { return a.k !== 'main' && a.category === c; }); });
    d.agents.forEach(function (a) { if (a.k !== 'main' && cats.indexOf(a.category) === -1) cats.push(a.category); });
    var inner = compact ? 78 : 118;
    var outerX = W / 2 - (compact ? 40 : 70);
    var outerY = H / 2 - (compact ? 64 : 58);
    var bodies = [];
    var sun = byKey('main');
    if (sun) bodies.push({ a: sun, sun: true, x: cx, y: cy, r: compact ? 30 : 42 });
    cats.forEach(function (cat, bi) {
      var list = d.agents.filter(function (a) { return a.k !== 'main' && a.category === cat; });
      var f0 = cats.length > 1 ? bi / (cats.length - 1) : 0.5;
      list.forEach(function (a, j) {
        var spread = (j - (list.length - 1) / 2) * (compact ? 9 : 14);
        var rx = inner + (outerX - inner) * f0 + spread;
        var ry = inner * 0.95 + (outerY - inner * 0.95) * f0 + spread * (compact ? 0.9 : 0.55);
        var share = shareOf(a);
        var r = (compact ? 6 : 8) + (compact ? 13 : 18) * Math.sqrt(Math.min(share, 50) / 41);
        var period = 70 + bi * 45 + j * 6; // seconds per revolution, slow
        var phase = (j / list.length) * Math.PI * 2 + bi * 0.9 + 0.4;
        bodies.push({ a: a, cat: cat, band: bi, rx: rx, ry: ry, r: r, period: period, phase: phase, share: share });
      });
    });
    // rings on the two biggest planets
    var ranked = bodies.filter(function (b) { return !b.sun; }).sort(function (p, q) { return q.share - p.share; });
    ranked.slice(0, 2).forEach(function (b) { if (b.share > 0) b.rings = true; });
    solar.bodies = bodies; solar.cx = cx; solar.cy = cy;
  }

  function positionAt(b, t) {
    if (b.sun) return;
    var th = b.phase + (t / b.period) * Math.PI * 2;
    b.x = solar.cx + b.rx * Math.cos(th);
    b.y = solar.cy + b.ry * Math.sin(th);
    b.depth = Math.sin(th); // >0 = front (lower on screen)
  }

  function buildBackground() {
    var W = solar.W, H = solar.H, dpr = solar.dpr;
    var c = document.createElement('canvas'); c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
    var g = c.getContext('2d'); g.scale(dpr, dpr);
    var bg = g.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, Math.max(W, H) * 0.75);
    bg.addColorStop(0, '#0B1030'); bg.addColorStop(0.55, '#060918'); bg.addColorStop(1, '#02030A');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    // faint milky band
    g.save(); g.translate(W / 2, H / 2); g.rotate(-0.35);
    var mw = g.createLinearGradient(0, -H * 0.35, 0, H * 0.35);
    mw.addColorStop(0, 'rgba(120,130,220,0)'); mw.addColorStop(0.5, 'rgba(150,150,230,0.07)'); mw.addColorStop(1, 'rgba(120,130,220,0)');
    g.fillStyle = mw; g.fillRect(-W, -H * 0.35, W * 2, H * 0.7); g.restore();
    var rnd = seeded(99), n = Math.round(W * H / 1400);
    for (var i = 0; i < n; i++) {
      var x = rnd() * W, y = rnd() * H, s = rnd(), r = 0.3 + s * s * 1.4;
      g.globalAlpha = 0.25 + rnd() * 0.7;
      g.fillStyle = rnd() > 0.85 ? '#FFE9C4' : (rnd() > 0.7 ? '#CFDBFF' : '#FFFFFF');
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
    solar.bg = c;
  }

  function drawSun(g, b, t) {
    var x = b.x, y = b.y, R = b.r, pulse = reduceMotion ? 1 : 1 + 0.03 * Math.sin(t * 1.3);
    var corona = g.createRadialGradient(x, y, R * 0.8, x, y, R * 3.6 * pulse);
    corona.addColorStop(0, 'rgba(255,200,90,0.55)'); corona.addColorStop(0.35, 'rgba(255,150,50,0.18)'); corona.addColorStop(1, 'rgba(255,120,30,0)');
    g.fillStyle = corona; g.beginPath(); g.arc(x, y, R * 3.6 * pulse, 0, Math.PI * 2); g.fill();
    var s = g.createRadialGradient(x - R * 0.25, y - R * 0.25, R * 0.1, x, y, R);
    s.addColorStop(0, '#FFFBEA'); s.addColorStop(0.35, '#FFE08A'); s.addColorStop(0.75, '#FFB13B'); s.addColorStop(1, '#F07A1A');
    g.fillStyle = s; g.beginPath(); g.arc(x, y, R, 0, Math.PI * 2); g.fill();
    // granulation
    var rnd = seeded(5); g.save(); g.beginPath(); g.arc(x, y, R, 0, Math.PI * 2); g.clip();
    for (var i = 0; i < 70; i++) { g.globalAlpha = 0.08 + rnd() * 0.12; g.fillStyle = rnd() > 0.5 ? '#FFF6D0' : '#E8741A'; g.beginPath(); g.arc(x + (rnd() - 0.5) * 2 * R, y + (rnd() - 0.5) * 2 * R, 2 + rnd() * 5, 0, Math.PI * 2); g.fill(); }
    g.restore(); g.globalAlpha = 1;
  }

  function drawRings(g, b, front) {
    var color = colorOf(b.a.category), R = b.r;
    g.save(); g.translate(b.x, b.y); g.rotate(-0.38);
    g.beginPath();
    if (front) g.rect(-R * 3, 0, R * 6, R * 3); else g.rect(-R * 3, -R * 3, R * 6, R * 3);
    g.clip();
    [[1.45, 1.75, 0.55], [1.85, 2.25, 0.4], [2.32, 2.45, 0.25]].forEach(function (rg) {
      g.beginPath(); g.ellipse(0, 0, R * rg[1], R * rg[1] * 0.32, 0, 0, Math.PI * 2);
      g.ellipse(0, 0, R * rg[0], R * rg[0] * 0.32, 0, 0, Math.PI * 2, true);
      g.fillStyle = shade(color, 0.35); g.globalAlpha = rg[2]; g.fill('evenodd');
    });
    g.restore(); g.globalAlpha = 1;
  }

  function drawPlanet(g, b, t) {
    var a = b.a, R = b.r, x = b.x, y = b.y, color = colorOf(a.category);
    var op = !matches(a) ? 0.18 : 1;
    g.save(); g.globalAlpha = op;
    if (b.rings) drawRings(g, b, false);
    // atmosphere
    var atm = g.createRadialGradient(x, y, R * 0.9, x, y, R * 1.45);
    atm.addColorStop(0, color + '55'); atm.addColorStop(1, color + '00');
    g.fillStyle = atm; g.beginPath(); g.arc(x, y, R * 1.45, 0, Math.PI * 2); g.fill();
    // surface
    g.save(); g.beginPath(); g.arc(x, y, R, 0, Math.PI * 2); g.clip();
    var tex = texture(a, color), off = reduceMotion ? 0 : ((t / 90) % 1) * tex.width;
    var sc = (2 * R) / tex.height;
    g.save(); g.translate(x - R, y - R); g.scale(sc, sc);
    g.drawImage(tex, -off, 0); g.drawImage(tex, tex.width - off, 0);
    g.restore();
    // lighting from the sun: bright spot toward the sun, dark limb away from it
    var dx = solar.cx - x, dy = solar.cy - y, len = Math.sqrt(dx * dx + dy * dy) || 1;
    var lx = x + (dx / len) * R * 0.5, ly = y + (dy / len) * R * 0.5;
    var light = g.createRadialGradient(lx, ly, R * 0.05, x - (dx / len) * R * 0.2, y - (dy / len) * R * 0.2, R * 1.55);
    light.addColorStop(0, 'rgba(255,250,235,0.55)');
    light.addColorStop(0.35, 'rgba(255,240,210,0.08)');
    light.addColorStop(0.62, 'rgba(0,0,0,0.35)');
    light.addColorStop(1, 'rgba(0,0,0,0.92)');
    g.fillStyle = light; g.fillRect(x - R, y - R, 2 * R, 2 * R);
    g.restore();
    if (b.rings) drawRings(g, b, true);
    var sel = state.selected === a.id, hov = state.hovered === a.id;
    if (sel || hov) { g.beginPath(); g.arc(x, y, R + 6, 0, Math.PI * 2); g.strokeStyle = sel ? '#fff' : color; g.lineWidth = sel ? 2 : 1.5; if (sel) g.setLineDash([4, 4]); g.stroke(); g.setLineDash([]); }
    g.restore();
  }

  function drawLabel(g, b) {
    var a = b.a, op = !matches(a) ? 0.25 : 1;
    var fs = state.compact ? 12 : 13.5;
    g.save(); g.globalAlpha = op;
    g.font = (b.sun ? '600 ' : '500 ') + fs + 'px -apple-system, "Segoe UI", Heebo, Arial, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'top'; g.direction = 'rtl';
    var ly = b.y + b.r + (b.rings ? 5 : 0) + 6;
    if (b.sun) ly = b.y + b.r + 10;
    var half = g.measureText(a.short).width / 2 + 4;
    var lx = Math.max(half, Math.min(solar.W - half, b.x));
    g.lineWidth = 3.5; g.strokeStyle = 'rgba(2,3,10,0.85)'; g.strokeText(a.short, lx, ly);
    g.fillStyle = b.sun ? '#FFE9B0' : INK; g.fillText(a.short, lx, ly);
    if (!b.sun) {
      var st = shareText(a);
      g.font = '600 ' + (fs - 1.5) + 'px -apple-system, "Segoe UI", Arial, sans-serif';
      g.strokeText(st, lx, ly + fs + 2); g.fillStyle = colorOf(a.category); g.fillText(st, lx, ly + fs + 2);
    }
    g.restore();
  }

  function drawFrame() {
    var g = solar.ctx; if (!g || !solar.bodies.length) return;
    var t = solar.t, W = solar.W, H = solar.H;
    g.setTransform(solar.dpr, 0, 0, solar.dpr, 0, 0);
    if (solar.bg) g.drawImage(solar.bg, 0, 0, W, H);
    solar.bodies.forEach(function (b) { positionAt(b, t); });
    // orbit lines, grouped by band color
    solar.bodies.forEach(function (b) {
      if (b.sun) return;
      var a = b.a, col = colorOf(a.category);
      g.beginPath(); g.ellipse(solar.cx, solar.cy, b.rx, b.ry, 0, 0, Math.PI * 2);
      g.strokeStyle = col; g.globalAlpha = !matches(a) ? 0.06 : (state.selected === a.id || state.hovered === a.id ? 0.6 : 0.2);
      g.lineWidth = 1; g.stroke(); g.globalAlpha = 1;
    });
    var sun = solar.bodies.filter(function (b) { return b.sun; })[0];
    var planets = solar.bodies.filter(function (b) { return !b.sun; });
    planets.filter(function (b) { return b.depth < 0; }).sort(function (p, q) { return p.y - q.y; }).forEach(function (b) { drawPlanet(g, b, t); });
    if (sun) drawSun(g, sun, t);
    planets.filter(function (b) { return b.depth >= 0; }).sort(function (p, q) { return p.y - q.y; }).forEach(function (b) { drawPlanet(g, b, t); });
    if (sun) {
      var selS = state.selected === sun.a.id || state.hovered === sun.a.id;
      if (selS) { g.beginPath(); g.arc(sun.x, sun.y, sun.r + 8, 0, Math.PI * 2); g.strokeStyle = '#fff'; g.setLineDash([4, 4]); g.lineWidth = 2; g.stroke(); g.setLineDash([]); }
    }
    planets.forEach(function (b) { drawLabel(g, b); });
    if (sun) drawLabel(g, sun);
  }

  function tick(now) {
    solar.raf = 0;
    if (document.hidden) return;
    var dt = solar.last ? Math.min(0.1, (now - solar.last) / 1000) : 0;
    solar.last = now; solar.t += dt;
    drawFrame();
    solar.raf = requestAnimationFrame(tick);
  }
  function startLoop() {
    if (reduceMotion || solar.raf) { drawFrame(); return; }
    solar.last = 0; solar.raf = requestAnimationFrame(tick);
  }

  function resizeSolar() {
    var cv = $('solar'), stage = $('stage');
    if (!solar.ctx) solar.ctx = cv.getContext('2d');
    state.compact = stage.clientWidth < 640;
    var W = stage.clientWidth, H = state.compact ? Math.round(Math.min(680, Math.max(520, W * 1.45))) : Math.round(Math.min(660, Math.max(520, W * 0.62)));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (W !== solar.W || H !== solar.H || dpr !== solar.dpr) {
      solar.W = W; solar.H = H; solar.dpr = dpr;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      cv.style.height = H + 'px';
      buildBackground();
    }
  }

  function hitTest(px, py) {
    var best = null, bd = 1e9;
    solar.bodies.forEach(function (b) {
      var dx = px - b.x, dy = py - b.y, d = Math.sqrt(dx * dx + dy * dy);
      var reach = Math.max(b.r + (b.rings ? b.r * 1.2 : 6), 20);
      if (d <= reach && d < bd) { best = b; bd = d; }
    });
    return best;
  }
  function wireSolar() {
    if (solar.wired) return; solar.wired = true;
    var cv = $('solar');
    function pt(e) { var r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
    cv.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') return;
      var p = pt(e), b = hitTest(p[0], p[1]);
      cv.style.cursor = b ? 'pointer' : 'default';
      var id = b ? b.a.id : null;
      if (!state.selected && id !== state.hovered) { state.hovered = id; renderDetail(); if (reduceMotion) drawFrame(); }
    });
    cv.addEventListener('pointerleave', function () { if (state.hovered) { state.hovered = null; if (!state.selected) renderDetail(); if (reduceMotion) drawFrame(); } });
    cv.addEventListener('pointerdown', function (e) { solar.pointer = [e.clientX, e.clientY]; });
    cv.addEventListener('pointerup', function (e) {
      if (solar.pointer && Math.abs(e.clientX - solar.pointer[0]) + Math.abs(e.clientY - solar.pointer[1]) > 12) return;
      var p = pt(e), b = hitTest(p[0], p[1]);
      select(b ? b.a.id : null);
    });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) startLoop(); });
  }

  function renderGalaxy() {
    if (!$('solar')) return;
    resizeSolar(); wireSolar(); layout();
    if (reduceMotion) drawFrame(); else startLoop();
    drawFrame();
  }

  /* ---------- usage panel ---------- */
  function renderUsage() {
    var host = $('usage'); if (!host) return; clear(host);
    var u = state.data.usage;
    if (!u) { host.style.display = 'none'; return; }
    host.style.display = '';
    var head = el('div', { class: 'strip-head' });
    head.appendChild(el('h2', { id: 'usage-title' }, 'ניצול לפי סוכן'));
    head.appendChild(el('span', { class: 'muted' }, (u.label || USAGE_LABEL) + ' · עודכן ' + fmt(u.updated, true)));
    host.appendChild(head);
    // weekly gauge
    var gauge = el('div', { class: 'gauge' });
    var g1 = el('div', { class: 'gauge-top' });
    g1.appendChild(el('span', null, 'מגבלה שבועית כוללת'));
    g1.appendChild(el('b', { dir: 'ltr' }, pctText(u.weekly_limit_pct_used) + ' נוצלו'));
    gauge.appendChild(g1);
    var bar = el('div', { class: 'bar gauge-bar', role: 'meter', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(u.weekly_limit_pct_used) });
    var i = el('i'); i.style.width = Math.max(1.5, u.weekly_limit_pct_used) + '%'; bar.appendChild(i); gauge.appendChild(bar);
    var reset = u.resets_at ? 'מתאפסת ביום שלישי ' + fmt(u.resets_at, true) + ' בשעה ' + fmt(u.resets_at, false) : '';
    gauge.appendChild(el('div', { class: 'muted gauge-note' }, [reset, u.weekly_limit_note].filter(Boolean).join(' · ')));
    host.appendChild(gauge);
    // sorted bars, all dashboard agents
    var max = 1;
    var rows = state.data.agents.map(function (a) { return { a: a, s: shareOf(a), e: usageEntry(a) }; });
    rows.forEach(function (r) { max = Math.max(max, r.s); });
    rows.sort(function (p, q) { return q.s - p.s; });
    var list = el('div', { class: 'ubars' });
    rows.forEach(function (r) {
      var c = colorOf(r.a.category);
      var b = el('button', { type: 'button', class: 'ubar' + (state.selected === r.a.id ? ' sel' : ''), style: '--c:' + c, 'aria-label': r.a.name + ' ' + shareText(r.a) });
      b.appendChild(el('span', { class: 'un' }, r.a.name));
      var track = el('span', { class: 'ut' }); var f = el('i');
      f.style.width = r.e ? Math.max(1.5, (r.s / max) * 100) + '%' : '0';
      track.appendChild(f); b.appendChild(track);
      b.appendChild(el('span', { class: 'uv', dir: 'ltr' }, shareText(r.a)));
      b.addEventListener('click', function () { select(r.a.id); });
      list.appendChild(b);
    });
    host.appendChild(list);
  }

  function box(title, text) {
    var b = el('div', { class: 'box' }); b.appendChild(el('b', null, title)); b.appendChild(el('p', null, text)); return b;
  }

  function renderDetail() {
    var host = $('detail'); clear(host);
    var id = state.selected || state.hovered;
    var a = state.data.agents.filter(function (x) { return x.id === id; })[0];
    if (!a) { host.appendChild(el('p', { class: 'hint' }, 'לחיצה על כוכב הלכת (או על השמש) מציגה את תפקיד הסוכן, הניצול שלו, מה הושלם ומה נשאר.')); return; }
    var color = colorOf(a.category), p = a.progress;
    host.style.borderColor = color + '88'; host.style.setProperty('--c', color);
    var head = el('div', { class: 'd-head' });
    head.appendChild(el('h3', null, a.name));
    head.appendChild(el('span', { class: 'tag' }, a.category));
    head.appendChild(el('span', { class: 'tag' }, KIND_LABEL[p.kind] || p.kind));
    if (state.selected) { var x = el('button', { type: 'button', class: 'close' }, 'סגירה'); x.addEventListener('click', function () { select(null); }); head.appendChild(x); }
    host.appendChild(head);
    if (a.alias) host.appendChild(el('p', { class: 'meta' }, a.alias));

    if (p.task) {
      var t = el('div', { class: 'task' });
      t.appendChild(el('b', null, p.task + (typeof p.pct === 'number' ? ' — ' + pctText(p.pct) + (p.steps ? ' (' + p.steps + ')' : '') : '')));
      if (typeof p.pct === 'number') { var bar = el('div', { class: 'bar', style: '--c:' + color }); var i = el('i'); i.style.width = p.pct + '%'; bar.appendChild(i); t.appendChild(bar); }
      host.appendChild(t);
    }
    var grid = el('div', { class: 'd-grid' });
    if (p.done) grid.appendChild(box('מה הושלם', p.done));
    if (p.left) grid.appendChild(box('מה נשאר', p.left));
    if (p.extra) {
      grid.appendChild(box('משימה נוספת: ' + p.extra.task + ' — ' + pctText(p.extra.pct) + ' (' + p.extra.steps + ')', 'הושלם: ' + p.extra.done + '. נשאר: ' + p.extra.left));
    }
    if (state.data.usage) grid.appendChild(box(state.data.usage.label || USAGE_LABEL, shareText(a)));
    grid.appendChild(box('תפקיד', a.role));
    grid.appendChild(box('עובד עם', a.pairs));
    host.appendChild(grid);
    var meta = [];
    if (p.asOf) meta.push('נתוני ההתקדמות נכון ל־' + fmt(p.asOf, true));
    if (p.source) meta.push('מקור: ' + p.source);
    if (a.lastActivity) meta.push('פעילות אחרונה בקבצי הסוכן: ' + fmt(a.lastActivity, true));
    if (meta.length) host.appendChild(el('p', { class: 'meta' }, meta.join(' · ')));
    host.appendChild(el('a', { class: 'open', href: 'grokbot://app/v1/agent?id=' + a.id }, 'פתיחת הסוכן באפליקציה'));
  }

  function renderList() {
    var host = $('list'); clear(host);
    state.data.categories.forEach(function (c) {
      var list = state.data.agents.filter(function (a) { return a.category === c.name && matches(a); });
      if (!list.length) return;
      var d = el('details', { class: 'cat', style: '--c:' + c.color }); d.open = true;
      d.appendChild(el('summary', null, c.name + ' (' + list.length + ')'));
      list.forEach(function (a) {
        var r = el('button', { type: 'button', class: 'row' });
        r.appendChild(el('span', null, a.name));
        var p = a.progress;
        r.appendChild(el('span', { class: 'muted' }, (KIND_LABEL[p.kind] || '') + (typeof p.pct === 'number' ? ' · ' + pctText(p.pct) : '')));
        if (p.task) r.appendChild(el('span', { class: 't' }, p.task));
        r.addEventListener('click', function () { select(a.id); window.scrollTo({ top: $('stage').offsetTop - 10, behavior: 'smooth' }); });
        d.appendChild(r);
      });
      host.appendChild(d);
    });
  }

  function select(id) { state.selected = (state.selected === id ? null : id); state.hovered = null; render(); }

  function render() {
    if (!state.data) { $('updated').textContent = 'לא ניתן לטעון נתונים'; $('dot').className = 'dot err'; return; }
    state.compact = $('stage').clientWidth < 640;
    renderHeader(); renderStrip(); renderPills(); renderDetail(); renderUsage(); renderList(); renderGalaxy();
  }

  /* ---------- wiring ---------- */
  $('refresh').addEventListener('click', function () { load(true); });
  $('q').addEventListener('input', function (e) { state.query = e.target.value; if (state.data) { renderGalaxy(); renderList(); } });
  var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { if (state.data && (($('stage').clientWidth < 640) !== state.compact)) render(); }, 150); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && (!state.lastTry || Date.now() - state.lastTry > 15000)) load(false); });
  setInterval(function () { if (!document.hidden) load(false); }, POLL_MS);
  setInterval(function () { if (state.data) renderHeader(); }, 30000);
  load(false);
})();
