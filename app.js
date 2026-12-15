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

  /* ---------- 3D solar system (solar3d.js module) ---------- */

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
  window.GalaxyHost = {
    getData: function () { return state.data; },
    getSelected: function () { return state.selected; },
    getHovered: function () { return state.hovered; },
    getAgent: function (id) { return state.data ? state.data.agents.filter(function (a) { return a.id === id; })[0] : null; },
    matches: function (a) { return matches(a); },
    shareOf: function (a) { return shareOf(a); },
    shareText: function (a) { return shareText(a); },
    select: function (id) { if (id === null) { if (state.selected) select(null); return; } select(id); },
    hover: function (id) { if (state.selected) return; if (state.hovered !== id) { state.hovered = id; renderDetail(); } },
  };
  function renderGalaxy() {
    state.compact = $('stage').clientWidth < 640;
    if (window.GalaxySolar) window.GalaxySolar.refresh();
  }
  window.addEventListener('galaxy-solar-ready', function () { if (state.data) renderGalaxy(); });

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
