#!/usr/bin/env node
// generate-status.mjs — zero-dependency. Rebuilds status.json (and the inline fallback in index.html).
//
// Sources (all real, nothing invented):
//   1. <AGENTS_DIR>/*/profile.json   -> the live roster (names). Descriptions are NOT published (site is public).
//   2. <AGENTS_DIR>/*/store.db(-wal) -> file mtime = "last activity in the agent's files".
//   3. data/agents.json              -> hand-maintained layout/category/role text per agent.
//   4. data/progress.json            -> verified progress per agent (task, %, steps, done/left, asOf, source).
//      Agent transcripts are encrypted/not readable from disk, so progress is NOT derived automatically:
//      the daily routine must read each agent's real state and update data/progress.json first.
//
// Agents with a profile but no entry in data/agents.json appear as "לא מסווג" with no progress (never guessed).
// Agents in data/agents.json without a profile are dropped and reported on stderr.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const AGENTS_DIR = process.env.AGENTS_DIR || '/home/box/agent-data/agents';
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const iso = (d) => {
  // ISO with Asia/Jerusalem offset, e.g. 2026-12-11T12:40:00+02:00
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(d);
  const g = (t) => parts.find((p) => p.type === t).value;
  const local = Date.UTC(+g('year'), +g('month') - 1, +g('day'), +g('hour'), +g('minute'), +g('second'));
  const off = Math.round((local - Math.floor(d.getTime() / 1000) * 1000) / 60000);
  const sign = off >= 0 ? '+' : '-';
  const hh = String(Math.floor(Math.abs(off) / 60)).padStart(2, '0');
  const mm = String(Math.abs(off) % 60).padStart(2, '0');
  return `${g('year')}-${g('month')}-${g('day')}T${g('hour')}:${g('minute')}:${g('second')}${sign}${hh}:${mm}`;
};

const seed = readJson(path.join(ROOT, 'data/agents.json'));
const prog = readJson(path.join(ROOT, 'data/progress.json'));

// 1. roster from profiles
const live = new Map();
for (const id of fs.existsSync(AGENTS_DIR) ? fs.readdirSync(AGENTS_DIR) : []) {
  const dir = path.join(AGENTS_DIR, id);
  const pf = path.join(dir, 'profile.json');
  if (!fs.existsSync(pf)) continue;
  let profile;
  try { profile = readJson(pf); } catch { continue; }
  let last = 0;
  for (const f of ['store.db', 'store.db-wal']) {
    try { last = Math.max(last, fs.statSync(path.join(dir, f)).mtimeMs); } catch { /* missing */ }
  }
  live.set(id, { name: profile.name || id, lastActivity: last ? iso(new Date(last)) : null });
}
if (live.size === 0) { console.error(`No agent profiles found in ${AGENTS_DIR}; refusing to overwrite status.json`); process.exit(1); }

const warnings = [];
const agents = [];
const seen = new Set();
for (const a of seed.agents) {
  const l = live.get(a.id);
  if (!l) { warnings.push(`seed agent without profile (dropped): ${a.name} ${a.id}`); continue; }
  seen.add(a.id);
  const p = prog.progress[a.k];
  if (!p) warnings.push(`no progress entry for ${a.k}`);
  const nameChanged = l.name !== a.name;
  if (nameChanged) warnings.push(`name differs: seed "${a.name}" vs profile "${l.name}" (profile used)`);
  agents.push({
    ...a,
    name: l.name,
    short: nameChanged ? l.name : a.short,
    lastActivity: l.lastActivity,
    progress: p ? { ...p, asOf: p.asOf || prog.asOf } : { kind: 'unknown', task: 'אין נתון מאומת', done: '', left: '', asOf: null },
  });
}
// 2. new agents not yet classified
let n = 0;
for (const [id, l] of live) {
  if (seen.has(id)) continue;
  warnings.push(`new unclassified agent: ${l.name} ${id}`);
  const x = 110 + (n % 6) * 160, y = 600 + Math.floor(n / 6) * 70; n++;
  agents.push({
    id, k: `new-${id.slice(0, 8)}`, name: l.name, short: l.name, category: 'לא מסווג',
    role: 'סוכן חדש שעדיין לא סווג. יש להוסיף אותו ל־data/agents.json.', pairs: '—', keywords: l.name, rel: ['main'],
    pos: { w: [x, y], c: [60 + (n % 3) * 150, 760 + Math.floor(n / 3) * 60] },
    lastActivity: l.lastActivity,
    progress: { kind: 'unknown', task: 'אין נתון מאומת', done: '', left: '', asOf: null },
  });
}

const categories = [...seed.categories];
if (agents.some((a) => a.category === 'לא מסווג')) categories.push({ name: 'לא מסווג', color: '#9AA4C8' });

const status = {
  schema: 1,
  generatedAt: iso(new Date()),
  progressAsOf: prog.asOf,
  timezone: 'Asia/Jerusalem',
  note: 'אחוזי ההתקדמות הם הערכה לפי שלבים, נלקחו מהצ\'אט של כל סוכן ומסומנים ב־asOf. לא מומצאים.',
  categories,
  agents,
  flow: seed.flow,
  constellations: seed.constellations,
};
// usage per agent (data/usage.json, hand-maintained from the usage report). Kept so daily regeneration does not drop it.
const usagePath = path.join(ROOT, 'data/usage.json');
if (fs.existsSync(usagePath)) {
  status.usage = readJson(usagePath);
  const names = new Set(agents.map((a) => a.name));
  for (const u of status.usage.agents || []) if (!names.has(u.name)) warnings.push('usage name not on dashboard: ' + u.name);
} else warnings.push('data/usage.json missing; status.json has no usage');

fs.writeFileSync(path.join(ROOT, 'status.json'), JSON.stringify(status, null, 2) + '\n');

// 3. refresh the inline fallback in index.html (used only if fetch fails)
const htmlPath = path.join(ROOT, 'index.html');
if (fs.existsSync(htmlPath)) {
  let html = fs.readFileSync(htmlPath, 'utf8');
  const re = /(<script type="application\/json" id="fallback-status">)[\s\S]*?(<\/script>)/;
  if (re.test(html)) {
    const safe = JSON.stringify(status).replace(/</g, '\\u003c');
    html = html.replace(re, (_, a, b) => `${a}${safe}${b}`);
    fs.writeFileSync(htmlPath, html);
  }
}
console.log(`status.json: ${agents.length} agents, generatedAt ${status.generatedAt}`);
for (const w of warnings) console.error('warn:', w);
