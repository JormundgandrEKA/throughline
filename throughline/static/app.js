// Throughline: one road, six stops, over one site's workspace (docs/THROUGHLINE.md, "The road").
'use strict';
const S = { scenarios: [], site: null, stop: 0, trial: null, request: null, sankeyScale: localStorage.getItem('throughline.sankey') || 'log' };
const $ = id => document.getElementById(id);
const PALETTE = ['#0e6e68', '#4f9a90', '#8cc0b6', '#2b5c7a', '#6b93b3', '#a7c3d6', '#7a6a9e', '#a996c8', '#9a8a5c'];

// ---------- small tools ----------
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) e.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return e;
}
function svg(tag, attrs, ...kids) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v);
  }
  for (const c of kids.flat(Infinity)) if (c != null) e.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return e;
}
function tip(el, main, pro) {                     // hover readout: the plain line first, the trial-terms line under it
  const t = $('tip');
  el.addEventListener('mouseenter', () => { t.replaceChildren(h('div', {}, ...[].concat(main)), pro ? h('div', { class: 'p' }, pro) : null); t.classList.add('show'); });
  el.addEventListener('mousemove', e => { const w = t.offsetWidth, x = e.clientX + 16 + w > innerWidth ? e.clientX - w - 12 : e.clientX + 16; t.style.left = x + 'px'; t.style.top = (e.clientY + 14) + 'px'; });
  el.addEventListener('mouseleave', () => t.classList.remove('show'));
  return el;
}
const say = (plain, pro, cls = '') => h('div', { class: 'say ' + cls }, h('div', { class: 'plain' }, plain), pro ? h('div', { class: 'pro' }, h('b', {}, 'In trial terms'), pro) : null);
const api = async (path, body) => {
  const r = await fetch(path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.statusText);
  return r.json();
};
function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('show'), 2200); }
let saveTimer = null;
function save() { clearTimeout(saveTimer); saveTimer = setTimeout(() => api('/api/site/' + S.site.id, S.site).catch(e => toast('Not saved: ' + e.message)), 300); }
const D = s => new Date(s + 'T00:00:00');
const iso = d => d.toISOString().slice(0, 10);
const addDays = (d, n) => new Date(d.getTime() + n * 86400000);
const fmt = d => (typeof d === 'string' ? D(d) : d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtShort = d => (typeof d === 'string' ? D(d) : d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const monday = d => addDays(d, -((d.getDay() + 6) % 7));
const today = () => D(S.site.today);
const daysTo = s => Math.round((D(s) - today()) / 86400000);
const r1 = x => Math.round(x * 10) / 10;
const pct = x => Math.round(x * 100) + '%';
const IRREG = { person: 'people', criterion: 'criteria', 'enrolling trial': 'enrolling trials' };
const plural = (n, w) => `${n} ${n === 1 ? w : IRREG[w] || w + 's'}`;
const person = id => S.site.staff.find(p => p.id === id) || { name: '—', role: '' };
const first = n => n.startsWith('Dr. ') ? 'Dr ' + n.split(' ').slice(-1)[0] : n.split(' ')[0];

// ---------- the model ----------
const staffBy = role => S.site.staff.filter(p => p.role === role);
const available = p => p.hours * p.research_share;
function activePatients(t) {
  if (t.status === 'Closed') return 0;
  const cut = addDays(today(), -t.treatment_months * 30.4);
  return t.log.reduce((n, w) => n + (D(w.week) > cut ? w.enrolled : 0), 0);
}
function recent(t, key, weeks = 8) {
  const from = addDays(today(), -weeks * 7);
  return t.log.filter(w => D(w.week) > from).reduce((n, w) => n + w[key], 0) / weeks;
}
function loadOf(o, patients, screenedWk, status) {      // hours a week by staff id, for a trial or a request
  const out = {}, add = (id, x) => { if (id && x > 0) out[id] = (out[id] || 0) + x; };
  const nurse = staffBy('Research nurse')[0], reg = staffBy('Regulatory')[0];
  const visitsWk = patients * o.visits_per_month / GUIDE.weeksPerMonth, visitH = visitsWk * o.coord_hours_per_visit;
  add(o.coordinator, visitH * (nurse ? 1 - GUIDE.nurseShare : 1) + (GUIDE.adminHours[status] ?? GUIDE.adminHours.Enrolling) + screenedWk * GUIDE.screeningHours);
  if (nurse) add(nurse.id, visitH * GUIDE.nurseShare);
  if (status !== 'Closed') add(o.investigator, visitsWk * o.pi_hours_per_visit + GUIDE.piAdminHours);
  if ((status === 'Start-up' || status === 'New') && reg) add(reg.id, (o.startup_hours || 80) / GUIDE.startupWeeks);
  return out;
}
const trialLoad = t => loadOf(t, activePatients(t), t.status === 'Enrolling' ? recent(t, 'screened') : 0, t.status);
function requestLoad(r, patients) { return loadOf(r, patients, patients / Math.max(1, r.months * GUIDE.weeksPerMonth) / (1 - SFR()), 'New'); }
let LOADMEMO = new Map();                         // the week planner's load, worked out once per render
function siteLoad() {                             // research hours a week per person, from the stop 4 planner (one measure everywhere)
  const key = typeof LEVER_KEY === 'undefined' ? '' : LEVER_KEY;
  if (LOADMEMO.has(key)) return LOADMEMO.get(key);
  const W = weekPlan(null), idx = Object.fromEntries(S.site.trials.map((t, i) => [t.id, i]));
  const rows = S.site.staff.map(p => {
    const ds = daysOf(p), avail = ds.reduce((m, d) => m + (W.cap[p.id + d] || 0), 0) * SLOT / 60, parts = {};
    for (const t of W.place) if (t.p === p.id) { const k = t.src.id; parts[k] = parts[k] || { name: t.src.name, x: 0, color: PALETTE[(idx[k] ?? 0) % PALETTE.length] }; parts[k].x += t.slots * SLOT / 60; }
    const used = Object.values(parts).reduce((m, x) => m + x.x, 0);
    return { p, avail, used, parts: Object.values(parts) };
  });
  rows.unplaced = W.unplaced.reduce((m, t) => m + t.slots, 0) * SLOT / 60;
  rows.unplacedBy = W.unplaced.reduce((m, t) => { m[t.src.name] = (m[t.src.name] || 0) + t.slots * SLOT / 60; return m; }, {});
  LOADMEMO.set(key, rows); return rows;
}
function enrollment(t) {
  const sum = k => t.log.reduce((n, w) => n + w[k], 0);
  const enrolled = sum('enrolled'), screened = sum('screened'), failed = sum('failed');
  const s = D(t.start), e = D(t.enroll_end), now = today();
  const frac = Math.max(0, Math.min(1, (now - s) / (e - s)));
  const expected = t.target * frac, pace = recent(t, 'enrolled'), left = Math.max(0, t.target - enrolled);
  const finish = left === 0 ? null : pace > 0 ? addDays(now, left / pace * 7) : Infinity;
  let state = 'good', label = 'On track';
  if (t.status !== 'Enrolling') { state = 'plain'; label = t.status; }
  else if (left === 0) label = 'Target reached';
  else if (enrolled < expected - Math.max(1, t.target * 0.1)) { state = finish === Infinity || finish > e ? 'bad' : 'warn'; label = `Behind by ${Math.round(expected - enrolled)}`; }
  else if (enrolled > expected + Math.max(1, t.target * 0.1)) label = 'Ahead';
  return { enrolled, screened, failed, expected, frac, pace, finish, left, state, label, sf: screened ? failed / screened : 0 };
}
function guessKind(text) { for (const [k, re] of GUIDE.kindWords) if (re.test(text)) return k; return 'other'; }
const rateOf = c => rateInfo(c).rate;
const AG = () => S.site && S.site.own && S.site.own.agree != null ? S.site.own.agree : GUIDE.agree;          // the site's own rates once it chooses to use them
const SFR = () => S.site && S.site.own && S.site.own.screenFail != null ? S.site.own.screenFail : GUIDE.screenFail;
const binBand = (p, n) => { const se = Math.sqrt(p * (1 - p) / Math.max(1, n)); return [Math.max(0.01, p - 1.96 * se), Math.min(0.99, p + 1.96 * se)]; };
const agreeBand = () => S.site.own && S.site.own.agree != null ? binBand(S.site.own.agree, S.site.own.agreeN) : [0.35, 0.55];
const passBand = () => S.site.own && S.site.own.screenFail != null ? binBand(1 - S.site.own.screenFail, S.site.own.sfN) : [0.6, 0.8];
let PLANMEMO = new WeakMap();                     // planner limits, worked out once per render
function planLimit(r, upTo) {                     // the most patients whose weekly tasks the stop 4 planner can fit, with nothing new left over
  if (typeof weekPlan !== 'function' || !S.site.staff.length) return Infinity;
  const U = Math.max(1, Math.min(40, Math.ceil(upTo)));
  const key = [LEVER_KEY, r.coordinator, r.investigator, r.months, U, r.visits_per_month, r.coord_hours_per_visit, r.pi_hours_per_visit, JSON.stringify(r.needs || {})].join('|');
  let m = PLANMEMO.get(r); if (!m) PLANMEMO.set(r, m = new Map());
  if (m.has(key)) return m.get(key);
  const fits = n => !weekPlan({ r, n }).unplaced.some(t => t.src.isNew && S.site.staff.some(p => can(p, t.kind)));   // training nobody holds is a gap, counted there
  let out;
  if (fits(U)) out = Infinity; else if (!fits(1)) out = 0; else { let lo = 1, hi = U; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (fits(mid)) lo = mid; else hi = mid; } out = lo; }
  m.set(key, out); return out;
}
function feasibility(r) {
  const year = S.site.population[r.condition] || 0, pop = Math.round(year * r.months / 12);
  const pl = poolFor(r); if (pl) poolStats(r, pl);
  let w2lo = 0, w2hi = 0;                        // uncertainty: log half-widths combined in quadrature
  const unc = (rate, lo, hi) => { w2lo += Math.log(rate / Math.max(lo, rate * 0.2)) ** 2; w2hi += Math.log(Math.max(hi, rate) / rate) ** 2; };
  const steps = [{ short: 'Seen', label: `People with ${r.condition.toLowerCase()} the site sees in the ${r.months}-month window (${year.toLocaleString()} a year)`, n: pop, kind: 'base' }];
  let n = pop;
  r.criteria.forEach((c, i) => { if (c.off) return; const ri = rateInfo(c); n *= ri.rate; if (ri.rate > 0) unc(ri.rate, ri.lo, ri.hi); steps.push({ short: GUIDE.kindLabels[c.kind] || c.kind, label: c.text, n, kind: 'crit', rate: ri.rate, src: ri.src, srcLabel: ri.label, i }); });
  const onPaper = n;
  const rivals = S.site.trials.filter(t => t.status === 'Enrolling' && t.condition === r.condition);
  if (rivals.length) { n /= 1 + GUIDE.competingShare * rivals.length; unc(1, 1 / (1 + GUIDE.competingShare * rivals.length), 1 + GUIDE.competingShare * rivals.length * 0.5); steps.push({ short: 'Not taken', label: `Not already taken by ${rivals.map(t => t.name).join(', ')}, which recruit the same people here`, n, kind: 'step' }); }
  n *= AG(); steps.push({ short: 'Say yes', label: `Agree to take part (about ${pct(AG())} of those asked)`, n, kind: 'step' });
  unc(AG(), ...agreeBand()); unc(1 - SFR(), ...passBand());
  n *= 1 - SFR(); steps.push({ short: 'Pass checks', label: `Pass the screening tests (about ${pct(1 - SFR())})`, n, kind: 'end' });
  const byPatients = n;
  const base = Object.fromEntries(siteLoad().map(x => [x.p.id, x]));
  const room = id => base[id] ? Math.max(0, base[id].avail * GUIDE.targetLoad - base[id].used) : 0;
  const per = requestLoad(r, 1), fixed = requestLoad(r, 0);
  const cap = id => { const d = (per[id] || 0) - (fixed[id] || 0); return d > 0 ? Math.max(0, (room(id) - (fixed[id] || 0)) / d) : Infinity; };
  const byCoord = cap(r.coordinator), byPI = cap(r.investigator);
  const c = S.site.staff.find(p => p.id === r.coordinator), pi = S.site.staff.find(p => p.id === r.investigator);
  const both = c && pi ? shared(c, pi) : SETUP.days.slice(0, 5), dayShare = c ? both.length / Math.max(1, daysOf(c).length) : 1;
  const visitPer = r.visits_per_month / GUIDE.weeksPerMonth * r.coord_hours_per_visit * (staffBy('Research nurse').length ? 1 - GUIDE.nurseShare : 1);
  const byDays = dayShare >= 1 ? Infinity : visitPer > 0 ? Math.max(0, room(r.coordinator) * dayShare / visitPer) : Infinity;   // visits only on days both are in
  const byStaff = Math.min(byCoord, byPI, byDays), byPlan = planLimit(r, Math.max(byPatients, r.ask));
  const teamWide = byPlan !== Infinity || S.site.staff.length > 0;   // the planner spreads work over the whole team; the lead people's own room is shown, not binding
  const realistic = Math.max(0, Math.floor(Math.min(byPatients, teamWide ? byPlan : byStaff)));
  const limit = [['patients', byPatients], ...(teamWide ? [['planner', byPlan]] : [['schedule', byDays], ['coordinator', byCoord], ['investigator', byPI]])].reduce((b, x) => x[1] < b[1] ? x : b)[0];
  const all = gapsOf(r), gaps = all.filter(g => g.kind !== 'thin'), thin = all.filter(g => g.kind === 'thin');
  return { pop, year, steps, onPaper, byPatients, byCoord, byPI, byDays, both, byStaff, byPlan, realistic, limit, rivals, gaps, thin, low: Math.floor(byPatients * Math.exp(-Math.sqrt(w2lo))), high: Math.ceil(byPatients * Math.exp(Math.sqrt(w2hi))) };
}
function verdictOf(r, f) {
  if (f.realistic >= r.ask) return f.gaps.length ? { state: 'warn', v: `Go once ${f.gaps.length === 1 ? 'the gap is' : 'the gaps are'} closed`, promise: r.ask } : { state: 'good', v: `Go: promise ${r.ask}`, promise: r.ask };
  if (f.realistic >= Math.ceil(r.ask * GUIDE.goLower)) return { state: 'warn', v: `Go lower: offer ${f.realistic}`, promise: f.realistic };
  return { state: 'bad', v: f.realistic ? 'Negotiate or decline' : 'Decline', promise: f.realistic };
}
function bestStaff(role) {
  const rows = siteLoad().filter(x => x.p.role === role).sort((a, b) => (b.avail - b.used) - (a.avail - a.used));
  return rows[0] && rows[0].p.id;
}
function currentRequest() {
  const rs = S.site.requests;
  const r = rs.find(x => x.id === S.request) || rs.find(x => !x.decision) || rs[0];
  if (!r) return null;
  S.request = r.id;
  r.coordinator = r.coordinator || bestStaff('Coordinator');
  if (!r.investigator) {
    const c = S.site.staff.find(p => p.id === r.coordinator), rows = siteLoad().filter(x => x.p.role === 'Investigator');
    rows.sort((a, b) => (c ? shared(c, b.p).length - shared(c, a.p).length : 0) || (b.avail - b.used) - (a.avail - a.used));
    r.investigator = rows[0] && rows[0].p.id;
  }
  for (const c of r.criteria) if (!c.kind) c.kind = guessKind(c.text);
  return r;
}

// ---------- the road ----------
const STOPS = [
  ['Site Summary', siteStop], ['Requests', requestStop], ['Recruitment Pool', patientsStop],
  ['Work & Scheduling', peopleStop], ['Enrollment Analysis', promiseStop], ['Logging & Follow-Up', trackStop]];
function road() {
  const W = Math.max(700, $('road').clientWidth), H = 104, n = STOPS.length;
  const xs = STOPS.map((_, i) => 80 + i * (W - 160) / (n - 1)), ys = xs.map((_, i) => i % 2 ? 40 : 62);
  let d = `M 0 ${ys[0]} L ${xs[0]} ${ys[0]}`;
  for (let i = 1; i < n; i++) { const mx = (xs[i - 1] + xs[i]) / 2; d += ` C ${mx} ${ys[i - 1]}, ${mx} ${ys[i]}, ${xs[i]} ${ys[i]}`; }
  d += ` L ${W} ${ys[n - 1]}`;
  const g = svg('svg', { viewBox: `0 0 ${W} ${H}` },
    svg('defs', {}, svg('clipPath', { id: 'done' }, svg('rect', { x: 0, y: 0, width: S.stop < 0 ? 30 : xs[S.stop], height: H }))),
    svg('path', { d, fill: 'none', stroke: '#2d343b', 'stroke-width': 18, 'stroke-linecap': 'round', opacity: .9 }),
    svg('path', { d, fill: 'none', stroke: '#f3f0e8', 'stroke-width': 1.6, 'stroke-dasharray': '10 12', opacity: .8 }),
    svg('path', { d, fill: 'none', stroke: '#c9572c', 'stroke-width': 4, 'clip-path': 'url(#done)', 'stroke-linecap': 'round' }));
  STOPS.forEach(([label], i) => {
    const on = i === S.stop, below = i % 2 === 0;
    g.append(svg('g', { class: 'stop' + (on ? ' on' : ''), onclick: () => go(i) },
      svg('circle', { class: 'halo', cx: xs[i], cy: ys[i], r: 22, fill: '#c9572c', opacity: on ? .2 : 0 }),
      svg('circle', { cx: xs[i], cy: ys[i], r: on ? 14 : 11, fill: i <= S.stop ? '#c9572c' : '#0e6e68', stroke: '#fff', 'stroke-width': 3 }),
      svg('text', { class: 'num', x: xs[i], y: ys[i] + 4, 'text-anchor': 'middle' }, i + 1),
      svg('text', { x: xs[i], y: below ? ys[i] + 34 : ys[i] - 24, 'text-anchor': 'middle' }, label)));
  });
  const on = S.stop < 0;
  g.append(svg('g', { class: 'stop' + (on ? ' on' : ''), onclick: () => go(-1) },
    svg('rect', { x: 22, y: ys[0] - 30, width: 3, height: 30, fill: '#1b2631' }), svg('path', { d: `M25 ${ys[0] - 30} h18 l-5 6 l5 6 h-18 z`, fill: on ? '#c9572c' : '#0e6e68' }),
    svg('text', { x: 22, y: ys[0] - 36, 'text-anchor': 'start' }, 'Set up')));
  $('road').replaceChildren(g);
}
function go(i, sel) {
  if (i !== 1) { S.editReq = null; S.draft = null; }
  if (i !== S.stop || sel) S.tryLever = null;
  S.stop = i;
  if (sel && i === 5) S.trial = sel;
  if (sel && i >= 1 && i <= 4) S.request = sel;
  road(); render(); $('main').scrollTop = 0;
}
function render() { PLANMEMO = new WeakMap(); LOADMEMO = new Map(); $('tip').classList.remove('show'); $('main').replaceChildren(h('div', { class: 'wrap' }, S.stop < 0 ? setupStop() : STOPS[S.stop][1]())); }
function head(i, title, sub, extra) {
  return h('div', { class: 'stop-head' }, h('div', { class: 'grow' }, h('div', { class: 'eyebrow' }, i < 0 ? 'Before the road · Site setup' : `Stop ${i + 1} of ${STOPS.length} · ${STOPS[i][0]}`), h('h1', {}, title),
    sub ? h('div', { class: 'muted', style: { marginTop: '6px', maxWidth: '760px', lineHeight: 1.45 } }, sub) : null), extra);
}
function next(i, why) {
  return h('div', { class: 'next' }, i > 0 ? h('button', { class: 'btn ghost', onclick: () => go(i - 1) }, '← ' + STOPS[i - 1][0]) : h('span'),
    i < STOPS.length - 1 ? h('div', { class: 'row' }, why ? h('span', { class: 'faint' }, why) : null, h('button', { class: 'btn go', onclick: () => go(i + 1) }, STOPS[i + 1][0] + ' →'))
      : h('button', { class: 'btn go', onclick: () => go(0) }, 'Back to the start ↺'));
}

// ---------- visual pieces ----------
let uid = 0;
function thermometers(rows) {                     // each person a thermometer of research hours: filled by trial, the dashed line the 85% limit
  const TW = 16, TH = 150, gap = 64, W = rows.length * (TW + gap) + 40, Hh = TH + 96;
  const g = svg('svg', { viewBox: `0 0 ${W} ${Hh}`, width: '100%', style: `max-width:${Math.round(W * 1.25)}px` });
  const top = 26, bottom = top + TH, y = f => bottom - Math.min(1.05, f) * TH;
  g.append(svg('text', { x: 4, y: y(GUIDE.targetLoad) + 3, 'font-size': 9.5, fill: '#b8700f' }, pct(GUIDE.targetLoad)), svg('text', { x: 4, y: y(1) + 3, 'font-size': 9.5, fill: '#8a949d' }, '100%'), svg('text', { x: 4, y: y(0.5) + 3, 'font-size': 9.5, fill: '#8a949d' }, '50%'));
  rows.forEach((x, i) => {
    const cx = 52 + i * (TW + gap), left = cx - TW / 2, f = x.used / Math.max(0.1, x.avail);
    g.append(svg('rect', { x: left, y: top - 4, width: TW, height: TH + 8, rx: TW / 2, fill: '#f3f0e8', stroke: '#cfc8b8' }));
    for (const t of [0.25, 0.5, 0.75, 1]) g.append(svg('line', { x1: left + TW, x2: left + TW + 5, y1: y(t), y2: y(t), stroke: '#cfc8b8' }));
    let yy = bottom;
    for (const pt of x.parts) {
      const hgt = pt.x / Math.max(0.1, x.avail) * TH; if (hgt <= 0) continue;
      const seg = svg('rect', { class: 'hov', x: left + 3, y: Math.max(top, yy - hgt), width: TW - 6, height: Math.min(hgt, yy - top), fill: pt.color }); yy -= hgt;
      tip(seg, [h('b', {}, pt.name), `: ${r1(pt.x)} h a week of ${first(x.p.name)}'s ${r1(x.avail)} research hours.`], `${x.p.role}: ${pct(pt.x / x.avail)} of research time`);
      g.append(seg);
    }
    g.append(svg('line', { x1: left - 4, x2: left + TW + 4, y1: y(GUIDE.targetLoad), y2: y(GUIDE.targetLoad), stroke: '#b8700f', 'stroke-dasharray': '3 2', 'pointer-events': 'none' }),
      svg('circle', { cx, cy: bottom + 14, r: 13, fill: x.parts.length ? x.parts[0].color : '#e7e2d6', stroke: '#cfc8b8' }),
      svg('rect', { x: left + 3, y: bottom - 2, width: TW - 6, height: 8, fill: x.parts.length ? x.parts[0].color : '#e7e2d6' }));
    const lbl = svg('text', { x: cx, y: 14, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, fill: '#1b2631' }, pct(f));
    tip(lbl, [h('b', {}, x.p.name), ` · ${x.p.role}`, h('br'), `${r1(x.used)} of ${r1(x.avail)} research hours a week booked in the Work & Scheduling planner; ${r1(Math.max(0, x.avail * GUIDE.targetLoad - x.used))} h below the ${pct(GUIDE.targetLoad)} line.`], `${daysOf(x.p).join(' ')}`);
    g.append(lbl, svg('text', { x: cx, y: bottom + 44, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 650, fill: '#1b2631' }, first(x.p.name)),
      svg('text', { x: cx, y: bottom + 58, 'text-anchor': 'middle', 'font-size': 10.5, fill: '#8a949d' }, x.p.role === 'Research nurse' ? 'Nurse' : x.p.role),
      svg('text', { x: cx, y: bottom + 71, 'text-anchor': 'middle', 'font-size': 10, fill: '#8a949d' }, `${r1(x.used)} / ${r1(x.avail)} h`));
  });
  return g;
}
function bubbles(pop) {                          // the site's patients by condition, as circles sized by count
  if (!Object.keys(pop).length) return h('p', { class: 'muted' }, 'No patients entered yet: add them in Set up.');
  const items = Object.entries(pop).sort((a, b) => b[1] - a[1]), max = items[0][1];
  const W = 900, Hh = 200, g = svg('svg', { viewBox: `0 0 ${W} ${Hh}`, width: '100%' });
  const rs = items.map(([, n]) => 22 + 62 * Math.sqrt(n / max));
  const total = rs.reduce((a, r) => a + 2 * r + 16, 0), squeeze = Math.min(1, (W - 20) / total);
  let x = (W - total * squeeze) / 2;
  items.forEach(([name, n], i) => {
    const r = rs[i] * squeeze, cx = x + r + 8, cy = 88 + (i % 2 ? 10 : -6);
    x += 2 * r + 16 * squeeze;
    const trials = S.site.trials.filter(t => t.condition === name && t.status !== 'Closed');
    const c = svg('circle', { class: 'hov', cx, cy, r, fill: trials.length ? '#0e6e68' : '#8cc0b6', opacity: .9 });
    tip(c, [h('b', {}, name), h('br'), `About ${n.toLocaleString()} people a year come to the site with this.`, trials.length ? ` ${plural(trials.length, 'trial')} here: ${trials.map(t => t.name).join(', ')}.` : ' No trial here yet.'],
      `Annual unique patients with ${name} (EHR count); active studies: ${trials.length}`);
    g.append(c, svg('text', { x: cx, y: cy + 5, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 700, fill: '#fff', 'pointer-events': 'none' }, r > 30 ? n.toLocaleString() : ''),
      svg('text', { x: cx, y: cy + r + 16, 'text-anchor': 'middle', 'font-size': 12, fill: '#4e5b67', 'pointer-events': 'none' }, name));
  });
  return g;
}
function signIcon(color, shape) {
  const s = svg('svg', { width: 22, height: 22, viewBox: '0 0 22 22' });
  if (shape === 'diamond') s.append(svg('rect', { x: 4, y: 4, width: 14, height: 14, transform: 'rotate(45 11 11)', fill: color, rx: 2 }), svg('text', { x: 11, y: 15, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 800, fill: '#fff' }, '!'));
  else if (shape === 'octagon') s.append(svg('polygon', { points: '7,2 15,2 20,7 20,15 15,20 7,20 2,15 2,7', fill: color }), svg('rect', { x: 6, y: 10, width: 10, height: 2.4, fill: '#fff' }));
  else s.append(svg('circle', { cx: 11, cy: 11, r: 9, fill: color }), svg('path', { d: 'M7 11h8M12 7l3 4-3 4', stroke: '#fff', 'stroke-width': 2, fill: 'none' }));
  return s;
}

// ---------- Stop 1: your site today ----------
function attention() {
  const s = S.site, out = [];
  for (const r of s.requests.filter(r => !r.decision)) out.push({ c: daysTo(r.due) <= 10 ? '#b4372c' : '#b8700f', shape: 'diamond', rank: daysTo(r.due) - 30,
    t: `${r.sponsor} wants an answer on ${r.name} in ${plural(daysTo(r.due), 'day')}`, s: `Feasibility due ${fmt(r.due)} · asks for ${r.ask} patients`, go: () => go(1, r.id) });
  for (const t of s.trials) {
    const e = enrollment(t);
    if (e.state === 'warn' || e.state === 'bad') out.push({ c: e.state === 'bad' ? '#b4372c' : '#b8700f', shape: 'octagon', rank: 5,
      t: `${t.name} is ${plural(Math.round(e.expected - e.enrolled), 'patient')} behind its promise`, s: `${e.enrolled} of ${t.target} enrolled · ${e.finish === Infinity ? 'no one enrolled in 8 weeks' : 'at this pace it ends ' + fmt(e.finish)} · window closes ${fmt(t.enroll_end)}`, go: () => go(5, t.id) });
  }
  { const L = siteLoad(); if (L.unplaced > 0) out.push({ c: '#b4372c', shape: 'octagon', rank: 8, t: `${r1(L.unplaced)} h a week of trial work has no one with time and training`, s: Object.entries(L.unplacedBy).map(([k, v]) => `${k} ${r1(v)} h`).join(' · ') + ' · see Work & Scheduling', go: () => go(3) }); }
  for (const x of notices().filter(x => x.c === '#b4372c' && !/^\S+: (nobody|the site has no)/.test(x.t))) out.push({ c: x.c, shape: 'octagon', rank: 6, t: x.t, s: x.s, go: x.go || (() => go(-1)) });
  for (const t of s.trials.filter(t => t.status === 'Start-up')) out.push({ c: '#0e6e68', shape: 'arrow', rank: 20, t: `${t.name} opens ${fmt(t.start)}`, s: 'In start-up: contracts, ethics and site initiation', go: () => go(5, t.id) });
  return out.sort((a, b) => a.rank - b.rank);
}
function siteStop() {
  const s = S.site, load = siteLoad();
  const enrolling = s.trials.filter(t => t.status === 'Enrolling'), behind = enrolling.filter(t => ['warn', 'bad'].includes(enrollment(t).state));
  const share = role => { const rs = load.filter(x => x.p.role === role); const a = rs.reduce((m, x) => m + x.avail, 0); return rs.length && a ? { f: rs.reduce((m, x) => m + x.used, 0) / a, free: rs.reduce((m, x) => m + Math.max(0, x.avail * GUIDE.targetLoad - x.used), 0), n: rs.length } : null; };
  const C = share('Coordinator'), I = share('Investigator'), N = share('Research nurse'), used = load.reduce((a, x) => a + x.used, 0) / Math.max(1, load.reduce((a, x) => a + x.avail, 0));
  const signs = attention(), mood = load.unplaced > 0 ? 'bad' : behind.length ? 'warn' : 'good';
  const legend = h('div', { class: 'row', style: { marginTop: '8px', fontSize: '12px', color: 'var(--ink2)' } },
    s.trials.map((t, i) => h('span', {}, h('span', { style: { display: 'inline-block', width: '10px', height: '10px', borderRadius: '3px', background: PALETTE[i % PALETTE.length], marginRight: '5px' } }), t.name)));
  const parts = [C && `Coordinators ${pct(C.f)} booked (${r1(C.free)} h a week below the ${pct(GUIDE.targetLoad)} line)`, I && `investigators ${pct(I.f)}`, N && `nurses ${pct(N.f)}`].filter(Boolean);
  const plainLoad = parts.length ? parts.join(', ') + '.' : 'No team entered yet.';
  return h('div', {}, head(0, s.name, s.story, h('span', { class: 'row', style: { gap: '8px' } }, s.trials.some(t => t.status === 'Enrolling') ? h('button', { class: 'btn primary', onclick: () => go(5) }, 'Log this week') : null, h('button', { class: 'btn', onclick: () => go(-1) }, 'Edit site'))),
    say(`${plainLoad[0].toUpperCase() + plainLoad.slice(1)}${load.unplaced > 0 ? ` ${r1(load.unplaced)} h a week of current trial work has no one with time and training.` : ''} ${enrolling.length ? `${enrolling.length - behind.length} of ${plural(enrolling.length, 'enrolling trial')} on pace.` : 'No trial is enrolling.'}`,
      `Research time booked ${pct(used)} across ${plural(load.length, 'person')} (limit ${pct(GUIDE.targetLoad)}); unscheduled ${r1(load.unplaced)} h/wk; ${enrolling.length} studies enrolling, ${behind.length} behind plan; ${s.trials.reduce((n, t) => n + activePatients(t), 0)} subjects on treatment. Load from the Work & Scheduling planner.`, mood),
    demoCard(),
    h('div', { class: 'grid g-wide' },
      h('div', { class: 'card' }, h('h2', {}, 'Team load'), h('div', { class: 'hint', style: { marginBottom: '8px' } }, `Each bar is one person's research hours a week, filled by trial with the tasks the Work & Scheduling planner gives them. Dashed line: ${pct(GUIDE.targetLoad)}. Hover a segment for hours.`), thermometers(load), legend),
      h('div', { class: 'card' }, h('h2', {}, 'Flags'), signs.length ? signs.map(x => h('div', { class: 'sign', onclick: x.go }, signIcon(x.c, x.shape), h('div', {}, h('div', { class: 't' }, x.t), h('div', { class: 's' }, x.s)))) : h('p', { class: 'muted' }, 'Nothing flagged.'))),
    h('div', { class: 'card', style: { marginTop: '18px' } }, h('h2', {}, 'Your patients'), h('div', { class: 'hint' }, 'People the site sees in a year, by condition. Dark circles already have a trial here. Hover for counts.'), bubbles(s.population)),
    next(0, signs.some(x => x.shape === 'diamond') ? 'A sponsor is waiting for an answer.' : null));
}

// ---------- Stop 2: a request arrives ----------
function factIcon(kind) {
  const s = svg('svg', { width: 34, height: 34, viewBox: '0 0 34 34', fill: 'none', stroke: '#0e6e68', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  const P = { people: 'M7 14a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M19 14a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M3 29c1-5 4-7 8-7s7 2 8 7M15 29c1-5 4-7 8-7s7 2 8 7', clock: 'M4 17a13 13 0 1 0 26 0a13 13 0 1 0 -26 0M17 10v7l5 3', visit: 'M6 8h22v20H6zM6 14h22M12 4v6M22 4v6M13 21h8', hours: 'M10 4h14M10 30h14M12 4c0 8 10 8 10 13S12 22 12 30M22 4c0 8-10 8-10 13s10 5 10 13' };
  s.append(svg('path', { d: P[kind] }));
  return s;
}
function requestStop() {
  if (S.editReq) return requestForm();
  const r = currentRequest();
  const newBtn = h('div', { class: 'row', style: { gap: '8px' } }, h('button', { class: 'btn', onclick: simulatedInbox }, '✦ Simulated requests'), h('button', { class: 'btn primary', onclick: newRequest }, '+ Enter a request'));
  if (!r) return h('div', {}, head(1, 'Requests', 'Enter a sponsor\'s feasibility questionnaire, or pick a simulated one.', newBtn), h('div', { class: 'card' }, h('p', { class: 'muted' }, 'No requests yet.')), next(1));
  const list = S.site.requests.map(x => h('div', { class: 'letter' + (x.id === r.id ? ' on' : ''), onclick: () => { S.request = x.id; render(); } },
    h('div', { class: 'row' }, h('span', { class: 'n' }, x.name), h('span', { style: { marginLeft: 'auto' }, class: 'chip ' + (x.decision ? (x.decision.accepted ? 'good' : 'plain') : daysTo(x.due) <= 10 ? 'bad' : 'warn') },
      x.decision ? (x.decision.accepted ? 'Accepted' : 'Answered') : `due in ${daysTo(x.due)} d`)),
    h('div', { class: 's' }, `From ${x.sponsor}${x.cro ? ' via ' + x.cro : ''}`), h('div', { class: 's' }, `${x.condition} · asks for ${x.ask}`)));
  const rivals = S.site.trials.filter(t => t.status === 'Enrolling' && t.condition === r.condition);
  const facts = [['people', r.ask, 'patients asked of you'], ['clock', r.months, 'months to enroll them'], ['visit', r.visits_per_month, 'visits a month each'], ['hours', r.coord_hours_per_visit, 'coordinator hours a visit']];
  const often = r.visits_per_month === 1 ? 'once' : r.visits_per_month === 2 ? 'twice' : r.visits_per_month + ' times';
  return h('div', {}, head(1, 'Requests', 'What the sponsor asks: how many patients, over how long, with which rules and procedures.', newBtn),
    h('div', { class: 'grid', style: { gridTemplateColumns: '260px 1fr', alignItems: 'start' } }, h('div', {}, list),
      h('div', { class: 'card' }, h('div', { class: 'row' }, h('h2', {}, r.name), h('span', { class: 'chip plain' }, 'Phase ' + r.phase), r.decision ? h('span', { class: 'chip info' }, 'answered ' + fmtShort(r.decision.date)) : null,
          r.source === 'simulated' ? h('span', { class: 'chip warn' }, 'simulated') : r.source === 'entered' ? h('span', { class: 'chip plain' }, 'entered here') : null, h('span', { style: { flex: 1 } }),
          h('button', { class: 'btn small', onclick: () => { S.editReq = r.id; render(); } }, 'Edit')),
        h('div', { class: 'muted', style: { margin: '4px 0 14px' } }, r.title),
        say(`${r.sponsor} hopes ${r.ask} of your ${r.condition.toLowerCase()} patients will join over ${r.months} months, each coming in about ${often} a month.`,
          `Phase ${r.phase}; site target N=${r.ask}; enrollment ${fmt(r.start)} – ${fmt(addDays(D(r.start), r.months * 30.4))}; ${r.visits_per_month} visits/mo; ~${r.coord_hours_per_visit} CRC h and ${r.pi_hours_per_visit} PI h per visit; ${r.criteria.length} eligibility criteria; start-up ~${r.startup_hours} regulatory h. Response due ${fmt(r.due)}.`),
        h('div', { class: 'grid g4' }, facts.map(([k, v, l]) => h('div', { class: 'fact' }, factIcon(k), h('div', { class: 'v' }, v), h('div', { class: 'l' }, l)))),
        needsRow(r),
        rivals.length ? say(`Heads up: ${rivals.map(t => t.name).join(' and ')} already ${rivals.length === 1 ? 'looks' : 'look'} for the same patients here.`, `Competing enrolling studies in ${r.condition} at this site: ${rivals.length}.`, 'small warn') : null,
        h('div', { class: 'hint', style: { marginTop: '6px' } }, `Answer due ${fmt(r.due)} · ${plural(r.criteria.length, 'criterion')} to check`))),
    next(1, `Next: ${r.name}'s rules against your patients.`));
}

// ---------- Stop 3: who could join ----------
function sankey(f, r) {                         // patients flow along the top; at each step the people who drop out hang just below, where they separate
  const st = f.steps, n = st.length, W = 940, L = 24, R = 64, NW = 9, top = 30, band = 170, gap = 16;
  const log = S.sankeyScale === 'log';
  const hs = v => log ? band * Math.log1p(v) / Math.log1p(Math.max(1, f.pop)) : v * band / Math.max(1, f.pop);
  const H = st.map(s => Math.max(2, hs(s.n)));
  const xs = st.map((_, i) => L + i * (W - L - R - NW) / (n - 1));
  const fmtN = v => v >= 10 ? Math.round(v).toLocaleString() : r1(v);
  const scaleNote = log ? 'Compressed scale: widths are not in proportion; numbers are.' : null;
  const ribbon = (x0, a0, a1, x1, b0, b1) => { const m = (x0 + x1) / 2; return `M ${x0} ${a0} C ${m} ${a0}, ${m} ${b0}, ${x1} ${b0} L ${x1} ${b1} C ${m} ${b1}, ${m} ${a1}, ${x0} ${a1} Z`; };
  const toggle = s => s.kind === 'crit' ? () => { r.criteria[s.i].off = true; save(); render(); toast('Switched off: the flow now shows the trial without that rule'); } : null;
  const drops = st.slice(1).map((s, j) => {
    const i = j, lost = Math.max(0, st[i].n - s.n), bh = Math.max(2, H[i] - H[i + 1]);
    const bx = xs[i] + NW + (xs[i + 1] - xs[i] - NW) * 0.5 - 4, by = top + H[i + 1] + gap;
    return { s, i, lost, bx, by, bh };
  });
  const Hh = Math.max(top + band, ...drops.filter(d => d.lost > 0).map(d => d.by + d.bh + 34)) + 44;
  const g = svg('svg', { viewBox: `0 0 ${W} ${Hh}`, width: '100%' },
    svg('defs', {}, svg('linearGradient', { id: 'sk', gradientUnits: 'userSpaceOnUse', x1: L, x2: W - R, y1: 0, y2: 0 }, svg('stop', { offset: 0, 'stop-color': '#4f9a90' }), svg('stop', { offset: .75, 'stop-color': '#0e6e68' }), svg('stop', { offset: 1, 'stop-color': '#c9572c' }))));
  for (const d of drops) {                       // ribbons first, so the columns and boxes sit on top
    const a = xs[d.i] + NW;
    const keep = svg('path', { class: 'hov', d: ribbon(a, top, top + H[d.i + 1], xs[d.i + 1], top, top + H[d.i + 1]), fill: 'url(#sk)', opacity: .85 });
    tip(keep, [h('b', {}, `${fmtN(st[d.i + 1].n)} carry on`), ' past ', h('b', {}, d.s.short.toLowerCase())], [d.s.kind === 'crit' ? `Pass rate ${pct(d.s.rate)}. ` : '', scaleNote || ''].join('') || null);
    g.append(keep);
    if (d.lost <= 0) continue;
    const out = svg('path', { class: 'hov', d: ribbon(a, top + H[d.i + 1], top + H[d.i + 1] + d.bh, d.bx, d.by, d.by + d.bh), fill: '#d9a99a', opacity: .6, style: d.s.kind === 'crit' ? 'cursor:pointer' : null, onclick: toggle(d.s) });
    tip(out, [h('b', {}, `${fmtN(d.lost)} drop out`), h('br'), d.s.label, d.s.kind === 'crit' ? h('div', {}, 'Click to see the flow without this rule.') : null],
      [d.s.kind === 'crit' ? `Criterion pass rate ${pct(d.s.rate)} (${d.s.srcLabel}); excludes ${pct(1 - d.s.rate)} of those reaching it. ` : '', scaleNote || ''].join('') || null);
    g.append(out);
  }
  st.forEach((s, i) => {
    const node = svg('rect', { class: 'hov', x: xs[i], y: top, width: NW, height: H[i], rx: 2, fill: i === n - 1 ? '#c9572c' : '#08504b' });
    tip(node, [h('b', {}, s.label), h('br'), `${fmtN(s.n)} people ${i ? 'left at this point' : 'to start with'}.`], i ? `Cumulative ${(s.n / Math.max(1, f.pop) * 100).toFixed(1)}% of base` : null);
    g.append(node, svg('text', { x: xs[i] + NW / 2, y: top - 9, 'text-anchor': 'middle', 'font-size': 12.5, 'font-weight': 700, fill: '#1b2631' }, fmtN(s.n)));
  });
  g.append(svg('text', { x: xs[n - 1] + NW + 8, y: top + H[n - 1] / 2 + 4, 'font-size': 12, 'font-weight': 700, fill: '#c9572c' }, 'enroll'));
  let prevLy = -99;
  for (const d of drops) {
    if (d.lost <= 0) continue;
    const box = svg('rect', { class: 'hov', x: d.bx, y: d.by, width: 8, height: d.bh, rx: 2, fill: '#b98576', style: d.s.kind === 'crit' ? 'cursor:pointer' : null, onclick: toggle(d.s) });
    tip(box, [h('b', {}, d.s.label), h('br'), `${fmtN(d.lost)} people stop here.`]);
    let ly = d.by + d.bh + 13;
    if (Math.abs(ly - prevLy) < 24) ly = prevLy + 26;          // stagger a label that would run into its neighbour's
    prevLy = ly;
    if (ly > d.by + d.bh + 14) g.append(svg('line', { x1: d.bx + 4, x2: d.bx + 4, y1: d.by + d.bh + 2, y2: ly - 10, stroke: '#cfc6b6', 'stroke-dasharray': '2 3' }));
    g.append(box, svg('text', { x: d.bx + 4, y: ly, 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 700, fill: d.s.kind === 'crit' ? '#4e5b67' : '#c9572c', 'letter-spacing': '.03em', 'pointer-events': 'none' }, d.s.short.toUpperCase()),
      svg('text', { x: d.bx + 4, y: ly + 12, 'text-anchor': 'middle', 'font-size': 11, fill: '#8a949d', 'pointer-events': 'none' }, '−' + fmtN(d.lost)),
      d.s.src ? svg('text', { x: d.bx + 4, y: ly + 23, 'text-anchor': 'middle', 'font-size': 9.5, 'font-style': 'italic', fill: d.s.src === 'guess' || d.s.src === 'estimate' ? '#b8700f' : '#0e6e68', 'pointer-events': 'none' }, d.s.src === 'list' ? 'from list' : d.s.src === 'count' ? 'your count' : d.s.src === 'you' ? 'set by you' : d.s.src) : null);
  }
  return g;
}
function scaleSwitch() {
  const b = (key, label) => h('button', { class: 'btn small' + (S.sankeyScale === key ? ' primary' : ''),
    onclick: () => { S.sankeyScale = key; localStorage.setItem('throughline.sankey', key); render(); } }, label);
  return h('div', { class: 'row', style: { gap: '4px' } }, b('true', 'True scale'), b('log', 'Compressed'));
}
function dots(f, r) {                            // of every 1,000 people like these
  const per = 1000 / Math.max(1, f.pop), onPaper = f.onPaper * per, join = f.byPatients * per;
  const cols = 50, size = 8, g = svg('svg', { viewBox: `0 0 ${cols * size} ${20 * size}`, width: '100%' });
  for (let i = 0; i < 1000; i++) {
    const c = i < Math.round(join) ? '#c9572c' : i < Math.round(onPaper) ? '#0e6e68' : '#ddd7c9';
    g.append(svg('circle', { cx: (i % cols) * size + size / 2, cy: Math.floor(i / cols) * size + size / 2, r: size / 2 - 1, fill: c }));
  }
  return { g, onPaper, join };
}
// ---------- recruitment pools: the rules checked against each person on a candidate list ----------
const ULN = { creatinine: 1.2, alt: 40, ast: 40, bilirubin: 1.2, alkaline_phosphatase: 120 };
const FLAG_IS_CONDITION = { diabetes: /diabet/i, asthma: /asthma/i, copd: /copd/i, heart_failure: /heart failure/i, renal_impairment: /kidney|renal/i, dementia_cognitive: /alzheimer|dementia/i,
  seizure_epilepsy: /epilep/i, autoimmune: /lupus|rheumatoid|sclerosis/i, uncontrolled_hypertension: /hypert/i, coronary_heart_disease: /coronary/i };
const POOLSTAT = new WeakMap();                  // rule -> {pass, known} on the list in use; never saved
function toPersonUnits(field, value, unit) {
  const u = String(unit || '').toLowerCase().replace(/\s/g, '');
  if (typeof value !== 'number') return value;
  if (u === 'xuln') return ULN[field] ? value * ULN[field] : null;
  if (['platelets', 'anc', 'wbc', 'lymphocytes'].includes(field) && /\/(mm3|ul|µl|mcl|cumm)/.test(u)) return value / 1000;
  if (field === 'hemoglobin' && u === 'g/l') return value / 10;
  if (field === 'hemoglobin' && u === 'mmol/l') return value * 1.611;
  if (field === 'creatinine' && /[uµ]mol\/l/.test(u)) return value / 88.4;
  if (field === 'bilirubin' && /[uµ]mol\/l/.test(u)) return value / 17.1;
  if (field === 'ldl' && u === 'mg/dl') return value / 38.67;
  if (field === 'hba1c' && u === 'mmol/mol') return value / 10.929 + 2.15;
  return value;
}
function personValue(p, field) {
  if (field === 'age') return p.age ?? null;
  if (field === 'sex') return p.sex ?? null;
  if (field === 'ecog') return p.ecog ?? null;
  if (field === 'karnofsky') return p.ecog == null ? null : [100, 80, 60, 40, 20][p.ecog];
  return p.labs && p.labs[field] != null ? p.labs[field] : null;
}
const cmp = (v, op, a, b) => op === '>=' ? v >= a : op === '>' ? v > a : op === '<=' ? v <= a : op === '<' ? v < a : op === 'between' ? v >= a && v <= b : String(v).toLowerCase() === String(a).toLowerCase();
function ruleOn(c, p, pool, r) {                  // 'pass' | 'fail' | 'unknown', with the reason for a fail
  let known = 0;
  for (const k of c.checks || []) {
    const raw = personValue(p, k.field);
    if (raw == null) continue;
    const a = toPersonUnits(k.field, k.value, k.unit), b = k.value2 != null ? toPersonUnits(k.field, k.value2, k.unit) : null;
    if (a == null) continue;
    known++;
    const met = cmp(raw, k.op, a, b);
    if (k.applies === 'excludes' ? met : !met) return { s: 'fail', why: `${k.field === 'ecog' ? 'ECOG' : k.field.length <= 4 ? k.field.toUpperCase() : k.field.replace(/_/g, ' ')} ${raw}` };
  }
  if (c.excl) for (const fl of c.flags || []) {
    if (!(pool.recorded || []).includes(fl) || (FLAG_IS_CONDITION[fl] && FLAG_IS_CONDITION[fl].test(r.condition))) continue;
    known++;
    if ((p.flags || []).includes(fl)) return { s: 'fail', why: fl.replace(/_/g, ' ') + ' on the problem list' };
  }
  return { s: known ? 'pass' : 'unknown' };
}
const inPool = (p, r) => (p.conditions || []).some(c => c.toLowerCase() === String(r.condition).toLowerCase());
function poolFor(r) { const ps = S.site.pools || []; return ps.find(p => p.id === r.pool) || ps.find(p => p.condition === r.condition) || null; }
function poolStats(r, pool) {
  const rules = r.criteria.filter(c => !c.off), base = pool.people.filter(p => inPool(p, r));
  for (const c of rules) {
    let pass = 0, known = 0;
    for (const p of base) { const x = ruleOn(c, p, pool, r); if (x.s !== 'unknown') { known++; if (x.s === 'pass') pass++; } }
    POOLSTAT.set(c, { pass, known, of: base.length });
  }
  return base.length;
}
function band(p, n, src, label) { const se = Math.sqrt(Math.max(p * (1 - p), 0.25 / n) / Math.max(1, n)); return { rate: p, src, label, lo: Math.max(0, p - 1.96 * se), hi: Math.min(1, p + 1.96 * se) }; }
function rateInfo(c) {                            // where a rule's pass rate comes from, best source first, with a likely range
  if (c.count && c.count.of > 0) return band(Math.min(1, c.count.n / c.count.of), c.count.of, 'count', `your count: ${c.count.n} of ${c.count.of}`);
  if (c.rate != null && c.rateBy === 'you') return { rate: c.rate, src: 'you', label: 'set by you', lo: c.rate * .85, hi: Math.min(1, c.rate * 1.15) };
  const ps = POOLSTAT.get(c);
  if (ps && ps.known >= 8) return band(ps.pass / ps.known, ps.known, 'list', `from your list: ${ps.pass} of ${ps.known}`);
  if (c.rate != null) return { rate: c.rate, src: 'estimate', label: 'estimate', lo: c.rate * .7, hi: Math.min(1, c.rate * 1.3) };
  const g = GUIDE.kindRates[c.kind] ?? GUIDE.kindRates.other;
  return { rate: g, src: 'guess', label: 'guess by kind of rule', lo: g * .6, hi: Math.min(1, g * 1.4) };
}
function poolEval(r, pool) {                      // every person on the list: other condition, ruled out (by which rule), fits, or could fit
  const rules = r.criteria.filter(c => !c.off), agreePass = AG() * (1 - SFR());
  const rows = pool.people.map(p => {
    if (!inPool(p, r)) return { p, cat: 'other' };
    const unk = [];
    for (const c of rules) { const x = ruleOn(c, p, pool, r); if (x.s === 'fail') return { p, cat: 'out', fail: c, why: x.why }; if (x.s === 'unknown') unk.push(c); }
    return { p, cat: unk.length ? 'maybe' : 'fits', unk, pf: unk.reduce((a, c) => a * rateOf(c), 1) };
  });
  const cand = rows.filter(x => x.pf != null).sort((a, b) => b.pf - a.pf || String(b.p.last_seen || '').localeCompare(String(a.p.last_seen || '')));
  const should = cand.reduce((a, x) => a + x.pf, 0), would = should * agreePass;
  cand.slice(0, Math.round(would)).forEach(x => { x.would = true; });
  const outBy = new Map();
  for (const x of rows.filter(x => x.cat === 'out')) outBy.set(x.fail, (outBy.get(x.fail) || 0) + 1);
  return { rows, cand, should, would, fits: rows.filter(x => x.cat === 'fits').length, maybe: rows.filter(x => x.cat === 'maybe').length,
    out: rows.filter(x => x.cat === 'out').length, other: rows.filter(x => x.cat === 'other').length, outBy: [...outBy].sort((a, b) => b[1] - a[1]) };
}
function ensurePools() {                          // fictional lists for the demo: open requests, the two biggest conditions, and every running trial's condition
  const s = S.site; let changed = false;
  const mk = c => GEN.pool(s, c, Math.max(60, Math.min(400, Math.round(s.population[c] * 0.28))), `${s.id}-${c}`);
  if (!s.pools) {
    const conds = Object.entries(s.population || {}).sort((a, b) => b[1] - a[1]).map(([c]) => c);
    const want = [...new Set([...s.requests.filter(r => !r.decision).map(r => r.condition), ...conds.slice(0, 2)])].filter(c => s.population[c]);
    s.pools = want.map(mk); changed = true;
  }
  if (!s.pools.some(p => !p.fictional))             // a site with its own imported lists gets no invented ones
    for (const c of new Set(s.trials.filter(t => ['Enrolling', 'Start-up'].includes(t.status)).map(t => t.condition)))
      if (s.population[c] && !s.pools.some(p => p.condition === c)) { s.pools.push(mk(c)); changed = true; }
  return changed;
}
async function readRuleChecks(r) {                // rules entered before 0.7 (or by hand) get their limits read once
  const todo = r.criteria.filter(c => !('checks' in c));
  if (!todo.length || readRuleChecks.busy) return;
  readRuleChecks.busy = true;
  try {
    const res = await api('/api/read', { text: critText(r.criteria) });
    const key = t => String(t).toLowerCase().replace(/[^a-z0-9]/g, '');
    const by = new Map(res.criteria.map(c => [key(c.text), c]));
    for (const c of todo) { const x = by.get(key(c.text)); c.checks = x ? x.checks : []; c.flags = x ? x.flags : []; if (x && !c.limits) c.limits = x.limits; }
    save(); render();
  } catch (e) { toast('Could not read the rules: ' + e.message); } finally { readRuleChecks.busy = false; }
}
function likelyShade(pf) {                       // pale (long shot) to dark teal (likely); square root spreads the small values
  const t = Math.sqrt(Math.max(0, Math.min(1, pf))), A = [216, 234, 230], B = [14, 110, 104];
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`;
}
function poolPicture(ev, r) {                     // one dot per person on the list
  const order = { would: 0, fits: 1, maybe: 1, out: 3, other: 4 };
  const rows = [...ev.rows].sort((a, b) => (order[a.would ? 'would' : a.cat] - order[b.would ? 'would' : b.cat]) || ((b.pf || 0) - (a.pf || 0)));
  const cols = rows.length > 300 ? 40 : 30, size = rows.length > 300 ? 11 : 14, Hh = Math.ceil(rows.length / cols) * size;
  const g = svg('svg', { viewBox: `0 0 ${cols * size} ${Hh}`, width: '100%', style: 'max-height:380px' });
  rows.forEach((x, i) => {
    const fill = x.would ? '#c9572c' : x.pf != null ? likelyShade(x.pf) : x.cat === 'out' ? '#c9b5a8' : '#e7e2d6';
    const c = svg('circle', { class: 'hov', cx: (i % cols) * size + size / 2, cy: Math.floor(i / cols) * size + size / 2, r: size / 2 - 1.5, fill });
    const p = x.p, who = `${p.name}, ${p.age}, ${p.sex}${p.ecog != null ? ', ECOG ' + p.ecog : ''}`;
    tip(c, [h('b', {}, who), h('br'),
      x.cat === 'other' ? `Not on the list for ${r.condition.toLowerCase()}.` : x.cat === 'out' ? `Ruled out by "${x.fail.text}" (${x.why}).`
        : x.cat === 'fits' ? `Fits every rule.${x.would ? ' Among the likeliest to join.' : ''}` : `Passes everything the list shows; ${pct(x.pf)} likely to pass the ${plural(x.unk.length, 'rule')} still to check in the chart: ${x.unk.map(c => GUIDE.kindLabels[c.kind] || c.kind).join(', ')}.${x.would ? ' Among the likeliest to join.' : ''}`],
      x.pf != null ? `P(eligible | list) ${pct(x.pf)}; last seen ${fmt(p.last_seen)}` : null);
    g.append(c);
  });
  return g;
}
function importPool() {
  const conds = Object.keys(S.site.population || {});
  const st = { name: '', condition: currentRequest()?.condition || conds[0], text: '' };
  const veil = h('div', { class: 'veil', onclick: e => { if (e.target === veil) veil.remove(); } });
  const add = () => {
    const lines = st.text.split(/\r?\n/).filter(l => l.trim());
    if (lines.length < 2) return toast('Paste a header line and at least one person');
    const sep = lines[0].includes('\t') ? '\t' : lines[0].split(';').length > lines[0].split(',').length ? ';' : ',';
    const head = lines[0].split(sep).map(x => x.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_'));
    const LABS = ['anc', 'platelets', 'hemoglobin', 'creatinine', 'egfr', 'alt', 'ast', 'bilirubin', 'hba1c', 'bmi', 'fev1', 'ldl', 'albumin', 'inr', 'glucose', 'triglycerides', 'potassium', 'lvef', 'qtc', 'psa', 'weight'];
    const FL = ['current_smoker', 'other_malignancy', 'heart_failure', 'myocardial_infarction', 'stroke', 'diabetes', 'renal_impairment', 'hepatic_impairment', 'psychiatric_illness', 'autoimmune', 'active_infection', 'hiv', 'hepatitis_b', 'hepatitis_c', 'organ_transplant', 'seizure_epilepsy', 'substance_use_disorder', 'pregnant_or_breastfeeding', 'uncontrolled_hypertension', 'coronary_heart_disease'];
    const recorded = new Set(), people = [];
    lines.slice(1).forEach((l, i) => {
      const v = l.split(sep).map(x => x.trim()), p = { id: 'p' + (i + 1), name: 'Person ' + (i + 1), conditions: [st.condition], labs: {}, flags: [] };
      head.forEach((k, j) => {
        const x = v[j];
        if (x == null || x === '') return;
        if (/^(name|patient|label|id|initials)$/.test(k)) p.name = x;
        else if (k === 'age') { p.age = +x; recorded.add('age'); }
        else if (/^(sex|gender)$/.test(k)) { p.sex = /^f/i.test(x) ? 'female' : /^m/i.test(x) ? 'male' : x; recorded.add('sex'); }
        else if (/^(condition|conditions|diagnosis|diagnoses)$/.test(k)) p.conditions = x.split(/[|;]/).map(s => s.trim()).filter(Boolean);
        else if (k === 'ecog') { p.ecog = +x; recorded.add('ecog'); }
        else if (k === 'flags' || k === 'problems') { for (const f of x.split(/[|;]/).map(s => s.trim().toLowerCase().replace(/\s+/g, '_'))) { p.flags.push(f); recorded.add(f); } }
        else if (LABS.includes(k)) { p.labs[k] = +x; recorded.add(k); }
        else if (FL.includes(k)) { recorded.add(k); if (/^(1|y|yes|true|x)$/i.test(x)) p.flags.push(k); }
        else if (k === 'last_seen') p.last_seen = x;
      });
      people.push(p);
    });
    if (head.includes('flags') || head.includes('problems')) FL.forEach(f => recorded.add(f));
    const pool = { id: 'pool-own-' + Date.now().toString(36), name: st.name || `${st.condition} list (imported)`, condition: st.condition, source: `Imported ${fmt(S.site.today)}: ${people.length} people, columns ${head.join(', ')}`, made: S.site.today, recorded: [...recorded], people };
    (S.site.pools = S.site.pools || []).push(pool);
    const r = currentRequest(); if (r && r.condition === st.condition) r.pool = pool.id;
    save(); veil.remove(); render(); toast(`${people.length} people imported`);
  };
  veil.append(h('div', { class: 'modal' }, h('h2', {}, 'Import a candidate list'),
    h('p', { class: 'muted', style: { marginTop: '-6px' } }, 'Paste a table from a records query or spreadsheet: one person per line, first line the column names. Columns Throughline uses: name, age, sex, condition, ecog, flags (separated by ;), and lab columns such as anc, platelets, hemoglobin, creatinine, egfr, alt, ast, bilirubin, hba1c, bmi, fev1, ldl. The list stays in this computer\'s workspace.'),
    h('div', { class: 'form-row' }, h('label', { class: 'field', style: { flex: 1 } }, 'Name of the list', h('input', { type: 'text', oninput: e => { st.name = e.target.value; } })),
      h('label', { class: 'field' }, 'Condition', h('select', { onchange: e => { st.condition = e.target.value; } }, conds.map(c => h('option', { selected: c === st.condition }, c))))),
    h('label', { class: 'field', style: { marginTop: '10px' } }, 'The table', h('textarea', { rows: 10, placeholder: 'name,age,sex,ecog,anc,platelets,flags\nA. Smith,64,F,1,3.2,210,current_smoker\n...', oninput: e => { st.text = e.target.value; } })),
    h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '12px' } }, h('button', { class: 'btn ghost', onclick: () => veil.remove() }, 'Cancel'), h('button', { class: 'btn primary', onclick: add }, 'Import'))));
  document.body.append(veil);
}
async function addRule(r, text, excl) {
  if (!text.trim()) return;
  let c = { text: text.trim(), kind: guessKind(text), checks: [], flags: [], ...(excl ? { excl: true } : {}) };
  try { const res = await api('/api/read', { text: (excl ? 'Exclusion\n' : 'Inclusion\n') + text }); const x = res.criteria[0]; if (x) c = { ...c, kind: x.kind, checks: x.checks, flags: x.flags, limits: x.limits }; } catch (e) { }
  r.criteria.push(c); save(); render(); toast('Rule added');
}
function ruleRow(r, c, i) {
  const info = rateInfo(c), ps = POOLSTAT.get(c);
  const countBox = h('span', { class: 'countbox', style: { display: c.count ? 'inline-flex' : 'none' } },
    h('input', { type: 'number', min: 0, value: c.count ? c.count.n : '', placeholder: 'pass', onchange: e => { c.count = { ...(c.count || {}), n: +e.target.value }; if (c.count.of) { save(); render(); } } }), ' of ',
    h('input', { type: 'number', min: 1, value: c.count ? c.count.of : '', placeholder: 'checked', onchange: e => { c.count = { ...(c.count || {}), of: +e.target.value }; if (c.count.n != null) { save(); render(); } } }),
    h('button', { class: 'btn ghost small', title: 'Remove your count', onclick: () => { delete c.count; save(); render(); } }, '×'));
  return h('div', { class: 'gate rule' + (c.off ? ' off' : '') },
    h('input', { type: 'checkbox', checked: !c.off, title: 'Switch the rule off to see the trial without it', onchange: ev => { c.off = !ev.target.checked; save(); render(); } }),
    h('div', { class: 'txt' },
      h('div', { class: 'row', style: { gap: '5px', marginBottom: '3px' } },
        h('button', { class: 'chip ' + (c.excl ? 'warn' : 'plain'), style: { border: 'none' }, onclick: () => { c.excl = !c.excl; save(); render(); } }, c.excl ? 'excludes' : 'requires'),
        h('select', { class: 'kindsel', onchange: e => { c.kind = e.target.value; save(); render(); } }, Object.keys(GUIDE.kindRates).map(k => h('option', { value: k, selected: k === c.kind }, GUIDE.kindLabels[k] || k))),
        (c.limits || []).map(l => h('span', { class: 'lim' }, l)),
        h('span', { class: 'src ' + info.src, title: info.label }, info.src === 'list' ? 'from list' : info.src === 'count' ? 'your count' : info.src === 'you' ? 'set by you' : info.src),
        ps && ps.of ? h('span', { class: 'faint', style: { fontSize: '11px' } }, ps.known ? `list can check ${ps.known} of ${ps.of}` : 'list cannot check this') : null),
      h('input', { type: 'text', class: 'ruletext', value: c.text, onchange: async e => { const t = e.target.value.trim(); if (!t) return; c.text = t; delete c.checks; save(); await readRuleChecks(r); } })),
    h('div', { class: 'ratebox' },
      h('input', { type: 'range', min: 1, max: 100, value: Math.round(info.rate * 100), title: 'Slide to set the pass rate yourself', oninput: ev => { ev.target.parentNode.querySelector('.rate').textContent = ev.target.value + '%'; }, onchange: ev => { c.rate = ev.target.value / 100; c.rateBy = 'you'; save(); render(); } }),
      h('span', { class: 'rate', title: `${info.label}; range ${pct(info.lo)}–${pct(info.hi)}` }, pct(info.rate)),
      h('div', { class: 'row', style: { gap: '4px' } }, c.count ? null : h('button', { class: 'btn ghost small', title: 'Enter a count from a records query or chart review', onclick: e => { countBox.style.display = 'inline-flex'; e.target.remove(); } }, '+ count'), countBox,
        c.rateBy === 'you' ? h('button', { class: 'btn ghost small', title: 'Go back to the list or guess', onclick: () => { delete c.rate; delete c.rateBy; save(); render(); } }, 'undo') : null)),
    h('button', { class: 'btn ghost small', title: 'Delete this rule', onclick: () => { if (!confirm('Delete this rule from ' + r.name + '?')) return; r.criteria.splice(i, 1); save(); render(); } }, '×'));
}
function patientsStop() {
  const r = currentRequest();
  if (!r) return h('div', {}, head(2, 'Recruitment Pool'), next(2));
  if (ensurePools()) save();
  if (r.criteria.some(c => !('checks' in c))) readRuleChecks(r);
  const pool = poolFor(r);
  const f = feasibility(r), ev = pool ? poolEval(r, pool) : null, d = dots(f, r), off = r.criteria.filter(c => c.off).length;
  const tough = r.criteria.filter(c => !c.off).sort((a, b) => rateOf(a) - rateOf(b))[0];
  const guesses = r.criteria.filter(c => !c.off && ['guess', 'estimate'].includes(rateInfo(c).src)).length;
  const poolsFor = (S.site.pools || []).filter(p => p.condition === r.condition);
  const poolBar = h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
    poolsFor.length ? h('select', { onchange: e => { r.pool = e.target.value; save(); render(); } }, poolsFor.map(p => h('option', { value: p.id, selected: pool && p.id === pool.id }, `${p.name} (${p.people.length})`))) : h('span', { class: 'muted' }, `No list for ${r.condition.toLowerCase()} yet.`),
    h('span', { style: { flex: 1 } }),
    h('button', { class: 'btn small', onclick: importPool }, 'Import a list'),
    h('button', { class: 'btn small', onclick: () => { const n = Math.max(60, Math.min(400, Math.round((S.site.population[r.condition] || 200) * 0.28))); const p = GEN.pool(S.site, r.condition, n, `${S.site.id}-${r.condition}-${Date.now()}`, `${r.condition} list ${poolsFor.length + 1} (fictional)`); (S.site.pools = S.site.pools || []).push(p); r.pool = p.id; save(); render(); toast(`A fictional list of ${n} people`); } }, '✦ Fictional list'),
    pool ? h('button', { class: 'btn ghost small', onclick: () => { if (!confirm(`Remove the list "${pool.name}"?`)) return; S.site.pools = S.site.pools.filter(p => p !== pool); delete r.pool; save(); render(); } }, 'Remove list') : null);
  const sw = (c, n, l, t) => h('div', { class: 'pl', title: t }, h('span', { class: 'sw', style: { background: c } }), h('b', {}, n), ' ', l);
  const legend = ev ? h('div', { class: 'poollegend' }, sw('#c9572c', Math.round(ev.would), 'expected to join', 'expected after consent and screening, the likeliest first'),
    h('div', { class: 'pl', title: 'nothing on the list rules them out; the shade is how likely they are to pass the rules the list cannot check' }, h('b', {}, ev.fits + ev.maybe), ' pass the list ',
      h('span', { class: 'ramp' }, h('i', {}, 'long shot'), h('span', { class: 'bar', style: { background: `linear-gradient(90deg, ${likelyShade(0)}, ${likelyShade(0.25)}, ${likelyShade(1)})` } }), h('i', {}, 'likely')),
      h('span', { class: 'faint' }, ` about ${Math.round(ev.should)} eligible after chart checks`)),
    sw('#c9b5a8', ev.out, 'ruled out', 'a rule the list can check rules them out'), sw('#e7e2d6', ev.other, 'other conditions', 'on the list, but not for this condition')) : null;
  const outBars = ev && ev.outBy.length ? h('div', { style: { marginTop: '12px' } }, h('h3', { style: { marginBottom: '6px' } }, 'Ruled out by'),
    ev.outBy.slice(0, 6).map(([c, n]) => h('div', { class: 'obar' }, h('span', { class: 'ot', title: c.text }, c.text), h('span', { class: 'ob' }, h('span', { style: { width: pct(n / ev.out) } })), h('b', {}, n)))) : null;
  const best = ev ? ev.cand.slice(0, 10) : [];
  const plain = ev ? `Your ${pool.name.toLowerCase()} has ${(ev.rows.length - ev.other).toLocaleString()} ${ev.rows.length - ev.other === 1 ? 'person' : 'people'} with ${r.condition.toLowerCase()}. ${ev.fits + ev.maybe} pass everything the list can show and ${ev.out} are ruled out. Once the remaining rules are checked in their charts, about ${Math.round(ev.should)} should qualify${ev.fits ? ` (${ev.fits} already meet every rule)` : ''}, and ${Math.round(ev.would)} ${Math.round(ev.would) === 1 ? 'is' : 'are'} expected to join from this list alone. Over ${r.months} months, with new patients arriving, about ${Math.round(f.byPatients)} would enroll (range ${f.low}–${f.high}).`
    : `Of the ${f.pop.toLocaleString()} people with ${r.condition.toLowerCase()} you would see in those ${r.months} months, about ${Math.round(f.onPaper)} fit every rule, and about ${Math.round(f.byPatients)} would enroll (range ${f.low}–${f.high}).`;
  return h('div', {}, head(2, 'Recruitment Pool', `${r.name}'s rules against your candidate list today, and against everyone with ${r.condition.toLowerCase()} the site will see while enrollment is open.`),
    say(plain + (guesses ? ` ${plural(guesses, 'rule')} still rest${guesses === 1 ? 's' : ''} on a guess; a count from your records narrows the range.` : ''),
      `${ev ? `List n=${ev.rows.length - ev.other}: fully eligible on checkable criteria ${ev.fits}, possibly eligible ${ev.maybe}, excluded ${ev.out}; expected eligible ${r1(ev.should)}, expected enrolled ${r1(ev.would)}. ` : ''}Window base ${f.pop} over ${r.months} mo; eligible ${Math.round(f.onPaper)}; consent ${pct(AG())}, screen-pass ${pct(1 - SFR())} → ${r1(f.byPatients)} (95% range ${f.low}–${f.high}); rates: ${['count', 'you', 'list', 'estimate', 'guess'].map(s => [s, r.criteria.filter(c => !c.off && rateInfo(c).src === s).length]).filter(x => x[1]).map(([s, n]) => `${n} ${s}`).join(', ')}.${off ? ` ${plural(off, 'criterion')} off for what-if.` : ''}`),
    h('div', { class: 'card' }, h('div', { class: 'row' }, h('h2', { style: { flex: 1 } }, 'Your recruitment pool'), poolBar),
      pool ? h('div', { class: 'hint', style: { margin: '4px 0 10px' } }, `${pool.source}. One dot per person; hover for who they are and why. ${pool.fictional ? 'Every person here is invented.' : ''}`) : null,
      ev ? h('div', { class: 'grid', style: { gridTemplateColumns: 'minmax(0,1.5fr) minmax(0,1fr)', gap: '22px', alignItems: 'start' } }, h('div', {}, poolPicture(ev, r), legend),
        h('div', {}, h('h3', { style: { marginBottom: '6px' } }, 'Best candidates'), h('div', { class: 'hint', style: { marginBottom: '6px' } }, 'Likeliest to be eligible, with what still needs checking.'),
          h('table', { class: 'cands' }, best.map(x => h('tr', {}, h('td', {}, h('b', {}, x.p.name), h('div', { class: 'faint' }, `${x.p.age} ${x.p.sex === 'female' ? 'F' : 'M'}${x.p.ecog != null ? ' · ECOG ' + x.p.ecog : ''} · seen ${fmtShort(x.p.last_seen)}`)),
            h('td', {}, x.unk.length ? [...new Set(x.unk.map(c => GUIDE.kindLabels[c.kind] || c.kind))].map(k => h('span', { class: 'chip plain', style: { margin: '1px' }, title: x.unk.filter(c => (GUIDE.kindLabels[c.kind] || c.kind) === k).map(c => c.text).join('\n') }, k)) : h('span', { class: 'chip good' }, 'all rules met')), h('td', { class: 'r' }, pct(x.pf))))),
          outBars)) : h('p', { class: 'muted' }, 'Import a list from your records, or make a fictional one, to see the rules against real candidates.')),
    h('div', { class: 'card', style: { marginTop: '18px' } }, h('div', { class: 'row' }, h('h2', { style: { flex: 1 } }, `Over the ${r.months} months: where the patients go`), scaleSwitch()), h('div', { class: 'hint', style: { margin: '4px 0 6px' } }, 'Everyone with the condition the site will see while enrollment is open. Under each drop-out: where its rate comes from. Hover for numbers; click a drop-out to switch that rule off.'), sankey(f, r)),
    h('div', { class: 'grid g-wide', style: { marginTop: '18px' } },
      h('div', { class: 'card' }, h('h2', {}, 'The rules'), h('div', { class: 'hint', style: { marginBottom: '6px' } }, `${r.name}'s criteria from Requests; editable here. Rate source, in order: your count, your slider, the list, the guide value for the kind of rule.`),
        r.criteria.map((c, i) => ruleRow(r, c, i)),
        (st => h('div', { class: 'row', style: { marginTop: '10px', gap: '6px' } }, h('select', { onchange: e => { st.excl = e.target.value === 'x'; } }, h('option', { value: 'i' }, 'requires'), h('option', { value: 'x' }, 'excludes')),
          h('input', { type: 'text', style: { flex: 1 }, placeholder: 'Add a rule, e.g. "eGFR 30 or more" or "Prior anti-PD-1 therapy"', oninput: e => { st.text = e.target.value; }, onkeydown: e => { if (e.key === 'Enter') addRule(r, st.text, st.excl); } }),
          h('button', { class: 'btn small', onclick: () => addRule(r, st.text, st.excl) }, 'Add')))({ text: '', excl: false })),
      h('div', { class: 'card' }, h('h2', {}, 'Of every 1,000 people like these'), d.g,
        h('div', { class: 'row', style: { marginTop: '10px', fontSize: '12.5px' } }, h('span', {}, h('b', { style: { color: '#0e6e68' } }, '● '), `${r1(d.onPaper)} fit the rules`), h('span', {}, h('b', { style: { color: '#c9572c' } }, '● '), `${r1(d.join)} would join`)),
        say(`For every thousand people with ${r.condition.toLowerCase()}, ${d.join >= 1 ? 'about ' + Math.round(d.join) : 'fewer than one'} would end up in this trial.`, `Yield ${(d.join / 10).toFixed(2)}% of the condition's patients seen during enrollment.`, 'small'))),
    next(2, 'Next: the work these patients bring.'));
}

// ---------- Stop 4: who does the work (the week planner) ----------
// Every trial's week broken into tasks of 30-minute slots, drafted onto the people qualified to do them on the days they are in.
const SLOT = 30, DAY_SLOTS = 16;
const TASKS = {                                   // who may do it, what training it needs, typical minutes and the likely spread (low/high multipliers)
  visit:     { label: 'Study visit', short: 'Visit', color: '#0e6e68', roles: ['Coordinator', 'Research nurse'], spread: [0.75, 1.5], patient: true },
  blood:     { label: 'Blood draw and samples', short: 'Blood', color: '#b4372c', cert: 'Phlebotomy', roles: ['Coordinator', 'Research nurse'], spread: [0.6, 1.6], min: 30, patient: true },
  ecg:       { label: 'ECG', short: 'ECG', color: '#7a6a9e', cert: 'ECG', roles: ['Coordinator', 'Research nurse'], spread: [0.7, 1.5], min: 20, patient: true },
  spiro:     { label: 'Lung-function test', short: 'Spiro', color: '#6b93b3', cert: 'Spirometry', roles: ['Coordinator', 'Research nurse'], spread: [0.7, 1.5], min: 45, patient: true },
  infusion:  { label: 'Infusion', short: 'Infusion', color: '#9a8a5c', cert: 'Chemo infusion', roles: ['Research nurse', 'Coordinator'], spread: [0.8, 1.5], min: 120, patient: true },
  review:    { label: 'Investigator review', short: 'PI', color: '#2b5c7a', roles: ['Investigator'], spread: [0.6, 1.6], patient: true },
  consent:   { label: 'Consent discussion', short: 'Consent', color: '#c9572c', cert: 'Consent', roles: ['Coordinator', 'Investigator', 'Research nurse'], spread: [0.65, 1.6], min: 45 },
  screening: { label: 'Screening and eligibility checks', short: 'Screen', color: '#e0955f', roles: ['Coordinator', 'Research nurse'], spread: [0.6, 1.6] },
  data:      { label: 'Data entry and queries', short: 'Data', color: '#8cc0b6', roles: ['Coordinator', 'Data manager'], spread: [0.6, 1.8] },
  shipping:  { label: 'Sample shipping', short: 'Ship', color: '#a996c8', cert: 'IATA shipping', roles: ['Coordinator', 'Research nurse', 'Data manager', 'Regulatory'], spread: [0.7, 1.5], min: 30 },
  admin:     { label: 'Trial admin', short: 'Admin', color: '#a7c3d6', roles: ['Coordinator', 'Data manager'], spread: [0.7, 1.5] },
  piadmin:   { label: 'Investigator oversight', short: 'PI', color: '#2b5c7a', roles: ['Investigator'], spread: [0.7, 1.5] },
  regulatory:{ label: 'Regulatory start-up', short: 'Reg', color: '#9aa5ae', roles: ['Regulatory', 'Coordinator'], spread: [0.7, 1.6] },
};
const ROLE_ORDER = ['Investigator', 'Coordinator', 'Research nurse', 'Data manager', 'Regulatory'];
const EFF_STEPS = [[0.8, 'quicker'], [0.9, 'a little quicker'], [1, 'typical'], [1.15, 'a little longer'], [1.3, 'longer'], [1.5, 'much longer']];
function efficiency(kind) { const e = S.site.efficiency || {}; return (e.team || 1) * ((e.tasks || {})[kind] || 1); }
const slotsOf = (kind, minutes) => Math.max(1, Math.round(minutes * efficiency(kind) / SLOT));
const can = (p, kind) => { const T = TASKS[kind]; return (!T.roles || T.roles.includes(p.role)) && (!T.cert || (p.certs || []).includes(T.cert)); };
function weekTasks(extra) {                       // the tasks of a typical week: every active trial, plus the request being weighed
  const out = [], certsOf = o => (o.needs && o.needs.certs) || ['Phlebotomy'];
  const add = (src, kind, minutes, i, more) => out.push({ id: `${src.id}:${kind}:${i}`, src, kind, minutes, slots: slotsOf(kind, minutes), ...more });
  const items = S.site.trials.filter(t => t.status !== 'Closed').map(t => ({ o: t, isNew: false, visits: activePatients(t) * t.visits_per_month / GUIDE.weeksPerMonth, screened: t.status === 'Enrolling' ? recent(t, 'screened') : 0, status: t.status }));
  if (extra) items.push({ o: extra.r, isNew: true, visits: extra.n * extra.r.visits_per_month / GUIDE.weeksPerMonth, screened: extra.n / Math.max(1, extra.r.months * GUIDE.weeksPerMonth) / (1 - SFR()), status: 'New' });
  for (const it of items) {
    const o = it.o, c = certsOf(o), src = { id: o.id || 'new', name: o.name, isNew: it.isNew, coordinator: o.coordinator, investigator: o.investigator };
    const C = o.coord_hours_per_visit * 60, side = ['Phlebotomy', 'ECG', 'Spirometry'].reduce((m, k) => m + (c.includes(k) ? TASKS[{ Phlebotomy: 'blood', ECG: 'ecg', Spirometry: 'spiro' }[k]].min : 0), 0);
    const visitMin = Math.max(30, C * 0.5 - side), dataMin = Math.max(30, C - visitMin - side);
    const nV = it.isNew ? Math.ceil(it.visits - 0.05) : Math.round(it.visits);   // the request's visits round up: each one has to fit somewhere
    for (let v = 0; v < nV; v++) {
      const g = `${src.id}:v${v}`;
      add(src, 'visit', visitMin, v, { group: g });
      if (c.includes('Phlebotomy')) add(src, 'blood', 30, v, { group: g });
      if (c.includes('ECG')) add(src, 'ecg', 20, v, { group: g });
      if (c.includes('Spirometry')) add(src, 'spiro', 45, v, { group: g });
      if (c.includes('Chemo infusion')) add(src, 'infusion', 120, v, { group: g });
      if (o.pi_hours_per_visit > 0) add(src, 'review', o.pi_hours_per_visit * 60, v, { group: g });
      for (let k = 0; k * 60 < dataMin; k++) add(src, 'data', Math.min(60, dataMin - k * 60), `${v}.${k}`);   // desk work splits into hour pieces
    }
    const nS = Math.round(it.screened);
    for (let s = 0; s < nS; s++) { add(src, 'consent', 45, s); add(src, 'screening', Math.max(30, GUIDE.screeningHours * 60 - 45), s); }
    if (nV && c.includes('Phlebotomy') && c.includes('IATA shipping')) add(src, 'shipping', 30, 0);
    const adm = (GUIDE.adminHours[it.status] ?? GUIDE.adminHours.Enrolling) * 60;
    for (let a = 0; a < Math.ceil(adm / 60); a++) add(src, 'admin', Math.min(60, adm - a * 60), a);
    add(src, 'piadmin', GUIDE.piAdminHours * 60, 0);
    if (it.status === 'Start-up' || it.status === 'New') { const reg = (o.startup_hours || 80) / GUIDE.startupWeeks * 60; for (let a = 0; a < Math.ceil(reg / 60); a++) add(src, 'regulatory', Math.min(60, reg - a * 60), a); }
    src.visits = it.visits;
  }
  return out;
}
function draftWeek(tasks) {                       // greedy draft: pinned first, then the most constrained, onto whoever is qualified and emptiest
  const staff = S.site.staff, days = SETUP.days, pins = (S.site.plan && S.site.plan.pins) || {}, gdays = (S.site.plan && S.site.plan.days) || {};
  const cap = {}, used = {}, place = [];
  for (const p of staff) { const ds = daysOf(p); for (const d of ds) { cap[p.id + d] = Math.min(20, Math.round(p.hours * p.research_share / Math.max(1, ds.length) * 60 / SLOT)); used[p.id + d] = 0; } }
  const room = (p, d, lim) => cap[p.id + d] == null ? -1 : Math.floor(cap[p.id + d] * lim) - used[p.id + d];
  const fill = (p, d) => cap[p.id + d] ? used[p.id + d] / cap[p.id + d] : 9;
  const weekFill = p => { const ds = daysOf(p); const c = ds.reduce((m, d) => m + (cap[p.id + d] || 0), 0); return c ? ds.reduce((m, d) => m + used[p.id + d], 0) / c : 9; };
  const put = (t, p, d, pinned) => { t.p = p.id; t.d = d; t.at = used[p.id + d]; used[p.id + d] += t.slots; t.pinned = !!pinned; t.over = used[p.id + d] > cap[p.id + d]; place.push(t); };
  const unplaced = [];
  for (const t of tasks) { if (t.group && gdays[t.group]) continue; const pin = pins[t.id], p = pin && staff.find(s => s.id === pin.p); if (p && cap[p.id + pin.d] != null && can(p, t.kind)) put(t, p, pin.d, true); }
  for (const t of tasks) {                           // a visit you moved: its patient-facing tasks go to that day together
    const d = t.group && gdays[t.group]; if (!d || t.p != null) continue;
    const pin = pins[t.id], pp = pin && staff.find(x => x.id === pin.p);
    if (pp && pin.d === d && cap[pp.id + d] != null && can(pp, t.kind)) { put(t, pp, d, true); continue; }
    const here = staff.filter(x => can(x, t.kind) && cap[x.id + d] != null).sort((a, b) => (used[a.id + d] / cap[a.id + d]) - (used[b.id + d] / cap[b.id + d]) - (t.kind === 'review' && a.id === t.src.investigator ? 1 : 0));
    if (here.length) put(t, here[0], d, true); else { t.stuck = d; t.pinned = true; }
  }
  const rest = tasks.filter(t => !t.pinned && t.p == null);
  unplaced.push(...tasks.filter(t => t.stuck));
  const choose = (t, ds, lim, prefer) => {           // best (person, day) for one task
    let best = null;
    for (const p of staff) { if (!can(p, t.kind)) continue; for (const d of ds) { const r = room(p, d, lim); if (r < t.slots) continue;
      const score = weekFill(p) + fill(p, d) * 0.5 - (prefer && prefer === p.id ? 0.35 : 0) - (t.src.isNew ? 0 : 0); if (!best || score < best.s) best = { p, d, s: score }; } }
    return best;
  };
  const groups = new Map(), loose = [];
  for (const t of rest) t.group ? (groups.get(t.group) || groups.set(t.group, []).get(t.group)).push(t) : loose.push(t);
  const order = [...groups.values()].sort((a, b) => (a[0].src.isNew - b[0].src.isNew));
  for (const g of order) {                           // a visit's patient-facing tasks share one day, and it needs an investigator in that day
    const inv = g[0].src.investigator, invDays = inv ? daysOf(person(inv)) : [];
    const anyInv = days.filter(d => staff.some(p => p.role === 'Investigator' && daysOf(p).includes(d)));
    const dayOrder = [...new Set([...invDays, ...anyInv])].sort((a, b) => dayLoad(a) - dayLoad(b));
    let done = false;
    for (const lim of [GUIDE.targetLoad, 1]) {
      for (const d of dayOrder) {
        const picks = [], snap = { ...used };
        let ok = true;
        for (const t of g) { const b = choose(t, [d], lim, t.kind === 'visit' ? t.src.coordinator : t.kind === 'review' ? inv : null); if (!b) { ok = false; break; } picks.push([t, b.p]); used[b.p.id + d] += t.slots; }
        Object.assign(used, snap);
        if (ok) { picks.forEach(([t, p]) => put(t, p, d)); done = true; break; }
      }
      if (done) break;
    }
    if (!done) unplaced.push(...g);
  }
  function dayLoad(d) { let c = 0, u = 0; for (const p of staff) if (cap[p.id + d] != null) { c += cap[p.id + d]; u += used[p.id + d]; } return c ? u / c : 9; }
  loose.sort((a, b) => (a.src.isNew - b.src.isNew) || (staff.filter(p => can(p, a.kind)).length - staff.filter(p => can(p, b.kind)).length) || b.slots - a.slots);
  for (const t of loose) {
    const b = choose(t, days, GUIDE.targetLoad, t.kind === 'admin' || t.kind === 'screening' ? t.src.coordinator : t.kind === 'piadmin' ? t.src.investigator : null) || choose(t, days, 1, null);
    b ? put(t, b.p, b.d) : unplaced.push(t);
  }
  return { tasks, place, unplaced, cap, used };
}
function weekPlan(extra) { return draftWeek(weekTasks(extra)); }
function planPicture(W, onPick) {
  const staff = [...S.site.staff].sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));
  const days = SETUP.days.filter(d => staff.some(p => daysOf(p).includes(d)));
  const cw = 7.4, dayW = DAY_SLOTS * cw + 10, nameW = 150, rh = 26, top = 22;
  const Hh = top + staff.length * rh + 8, Wd = nameW + days.length * dayW;
  const g = svg('svg', { viewBox: `0 0 ${Wd} ${Hh}`, width: '100%', class: 'planner' });
  g.append(svg('defs', {}, svg('pattern', { id: 'newhatch', width: 5, height: 5, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, svg('rect', { width: 2, height: 5, fill: 'rgba(255,255,255,.55)' }))));
  days.forEach((d, j) => g.append(svg('text', { x: nameW + j * dayW + (dayW - 10) / 2, y: 13, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, fill: '#4e5b67' }, d)));
  staff.forEach((p, i) => {
    const y = top + i * rh;
    if (i && staff[i - 1].role !== p.role) g.append(svg('line', { x1: 0, x2: Wd, y1: y - 1, y2: y - 1, stroke: '#e3ded2' }));
    const tot = daysOf(p).reduce((m, d) => m + (W.cap[p.id + d] || 0), 0), u = daysOf(p).reduce((m, d) => m + (W.used[p.id + d] || 0), 0), f = tot ? u / tot : 0;
    const nm = svg('text', { x: 0, y: y + 11, 'font-size': 11.5, 'font-weight': 650, fill: '#1b2631' }, p.name.length > 20 ? first(p.name) + ' ' + p.name.split(' ').slice(-1)[0] : p.name);
    g.append(nm, svg('text', { x: 0, y: y + 22, 'font-size': 9.5, fill: f > 1 ? '#b4372c' : f > GUIDE.targetLoad ? '#b8700f' : '#8a949d' }, `${p.role} · ${pct(f)} booked`));
    tip(nm, [h('b', {}, p.name), ` ${p.role}; research time ${r1(tot * SLOT / 60)} h a week over ${daysOf(p).join(', ') || 'no days'}; ${r1(u * SLOT / 60)} h drafted.`], (p.certs || []).join(', ') || 'no training recorded');
    days.forEach((d, j) => {
      const x0 = nameW + j * dayW, c = W.cap[p.id + d];
      if (c == null) { g.append(svg('rect', { x: x0, y: y + 3, width: DAY_SLOTS * cw, height: rh - 8, rx: 3, fill: '#f3f0e8' }), svg('text', { x: x0 + DAY_SLOTS * cw / 2, y: y + 14, 'text-anchor': 'middle', 'font-size': 9, fill: '#b5b0a4' }, 'not in')); return; }
      g.append(svg('rect', { x: x0, y: y + 3, width: Math.min(DAY_SLOTS, c) * cw, height: rh - 8, rx: 3, fill: '#fff', stroke: '#d9d3c5', 'stroke-dasharray': '2 2' }));
      const lim = Math.floor(c * GUIDE.targetLoad);
      if (lim < c) g.append(svg('line', { x1: x0 + lim * cw, x2: x0 + lim * cw, y1: y + 1, y2: y + rh - 3, stroke: '#b8700f', 'stroke-width': 1, 'stroke-dasharray': '2 1.5', opacity: .7 }));
      if (c > DAY_SLOTS) g.append(svg('text', { x: x0 + DAY_SLOTS * cw + 1, y: y + 14, 'font-size': 8, fill: '#8a949d' }, '+'));
    });
  });
  for (const t of W.place) {
    const i = staff.findIndex(p => p.id === t.p), j = days.indexOf(t.d);
    if (i < 0 || j < 0) continue;
    const T = TASKS[t.kind], x = nameW + j * dayW + Math.min(t.at, DAY_SLOTS - 1) * cw, w = Math.max(cw - 1, Math.min(t.slots, DAY_SLOTS - Math.min(t.at, DAY_SLOTS - 1)) * cw - 1), y = top + i * rh + 4;
    const over = t.at + t.slots > W.cap[t.p + t.d];
    const blk = svg('g', { class: 'blk', style: 'cursor:pointer' }, svg('rect', { x, y, width: w, height: rh - 10, rx: 2, fill: T.color, stroke: over ? '#b4372c' : t.pinned ? '#1b2631' : 'none', 'stroke-width': over || t.pinned ? 1.4 : 0 }),
      t.src.isNew ? svg('rect', { x, y, width: w, height: rh - 10, rx: 2, fill: 'url(#newhatch)' }) : null);
    const [lo, hi] = T.spread.map(m => Math.round(t.minutes * efficiency(t.kind) * m));
    tip(blk, [h('b', {}, `${T.label}, ${t.src.name}`), t.src.isNew ? ' (new)' : '', h('br'), `${person(t.p).name}, ${t.d}. Usually ${lo}–${hi} minutes; booked as ${t.slots * SLOT}.${t.pinned ? ' Placed by you.' : ''}${over ? ' Past this person\'s research time that day.' : ''}`, h('br'), h('i', { class: 'faint' }, 'Click to move it.')],
      `${t.kind}${T.cert ? ' · needs ' + T.cert : ''}${T.patient ? ' · patient present' : ''}`);
    blk.addEventListener('click', () => onPick(t));
    g.append(blk);
  }
  return g;
}
function moveTask(t, W) {                          // where else this task could go: qualified people on the days they are in
  const veil = h('div', { class: 'veil', onclick: e => { if (e.target === veil) veil.remove(); } });
  const pin = (p, d) => {
    const pl = S.site.plan = S.site.plan || {}; pl.pins = pl.pins || {}; pl.days = pl.days || {};
    if (p) { pl.pins[t.id] = { p, d }; if (t.group) pl.days[t.group] = d; }
    else { delete pl.pins[t.id]; if (t.group) { delete pl.days[t.group]; for (const k of Object.keys(pl.pins)) if (W.tasks.some(x => x.id === k && x.group === t.group)) delete pl.pins[k]; } }
    save(); veil.remove(); render(); };
  const mates = t.group ? W.tasks.filter(x => x.group === t.group && x !== t) : [];
  const opts = [];
  for (const p of S.site.staff) if (can(p, t.kind)) for (const d of daysOf(p)) {
    const free = (W.cap[p.id + d] || 0) - (W.used[p.id + d] || 0) + (t.p === p.id && t.d === d ? t.slots : 0);
    opts.push({ p, d, free, here: t.p === p.id && t.d === d });
  }
  opts.sort((a, b) => b.free - a.free);
  const T = TASKS[t.kind], daysWithInv = SETUP.days.filter(d => S.site.staff.some(p => p.role === 'Investigator' && daysOf(p).includes(d)));
  veil.append(h('div', { class: 'modal', style: { maxWidth: '560px' } }, h('h2', {}, `Move: ${T.label}, ${t.src.name}`),
    h('p', { class: 'muted', style: { marginTop: '-6px' } }, `${t.slots * SLOT} minutes${T.cert ? `; needs ${T.cert}` : ''}. Green: below the 85% line. Amber: above it. Red: more than the day's research time.`),
    mates.length ? h('p', { class: 'hint', style: { marginTop: '-4px' } }, `The rest of this visit moves with it to the day you pick: ${mates.map(x => TASKS[x.kind].label.toLowerCase()).join(', ')}, each to whoever is trained and in that day.${opts.some(o => !daysWithInv.includes(o.d)) ? ' Days marked "no investigator" leave the review with nowhere to go.' : ''}`) : null,
    h('div', { class: 'moves' }, opts.map(o => h('button', { class: 'mv ' + (o.here ? 'here' : o.free >= t.slots + Math.ceil((W.cap[o.p.id + o.d] || 0) * (1 - GUIDE.targetLoad)) ? 'ok' : o.free >= t.slots ? 'tight' : 'full'), onclick: () => pin(o.p.id, o.d) },
      h('b', {}, first(o.p.name)), ` ${o.d}`, h('span', {}, o.here ? 'here now' : `${r1(Math.max(0, o.free) * SLOT / 60)} h free${mates.length && !daysWithInv.includes(o.d) ? ' · no investigator' : ''}`)))),
    h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '12px', gap: '8px' } }, t.pinned ? h('button', { class: 'btn ghost', onclick: () => pin(null) }, 'Let Throughline place it') : null, h('button', { class: 'btn', onclick: () => veil.remove() }, 'Cancel'))));
  document.body.append(veil);
}
function pointers(W, r, n) {                       // what the week says about how the site is staffed and scheduled
  const staff = S.site.staff, days = SETUP.days.filter(d => staff.some(p => daysOf(p).includes(d))), out = [];
  const hrs = s => r1(s * SLOT / 60), slotsFor = (ts) => ts.reduce((m, t) => m + t.slots, 0);
  const capOf = ps => ps.reduce((m, p) => m + daysOf(p).reduce((k, d) => k + (W.cap[p.id + d] || 0), 0), 0);
  const usedOf = ps => ps.reduce((m, p) => m + daysOf(p).reduce((k, d) => k + (W.used[p.id + d] || 0), 0), 0);
  const WORDS = { Phlebotomy: 'draw blood', Consent: 'take consent', 'IATA shipping': 'ship samples', 'Chemo infusion': 'give infusions', ECG: 'record ECGs', Spirometry: 'run lung-function tests' };
  for (const kind of Object.keys(TASKS)) {          // skills in short supply
    const T = TASKS[kind]; if (!T.cert) continue;
    const need = slotsFor(W.tasks.filter(t => t.kind === kind)); if (!need) continue;
    const who = staff.filter(p => can(p, kind)), have = capOf(who) * GUIDE.targetLoad, others = W.tasks.filter(t => t.kind !== kind && who.some(p => p.id === t.p)).reduce((m, t) => m + t.slots, 0);
    const word = WORDS[T.cert] || T.label.toLowerCase();
    if (!who.length) out.push({ lv: 'bad', t: `Nobody here can ${word}`, s: `${hrs(need)} h a week of ${T.label.toLowerCase()} has no one to do it. Train someone in ${T.cert}, or plan to hire it in.`, pro: `${T.cert}: 0 holders; demand ${hrs(need)} h/wk.` });
    else if (need + others > have) out.push({ lv: 'bad', t: `Too few people trained to ${word}`, s: `${hrs(need)} h a week of ${T.label.toLowerCase()}, on top of their other work, exceeds the ${pct(GUIDE.targetLoad)} line for ${who.map(p => first(p.name)).join(' and ')}.`, pro: `${T.cert} holders ${who.length}; demand ${hrs(need)} h/wk + their other tasks ${hrs(others)} h vs ${hrs(have)} h at ≤${pct(GUIDE.targetLoad)}.` });
    else if (who.length === 1) out.push({ lv: 'warn', t: `Only ${first(who[0].name)} can ${word}`, s: `When ${first(who[0].name)} is away, no one does ${T.label.toLowerCase()}.`, pro: `${T.cert}: single holder; ${hrs(need)} h/wk depends on one person.` });
  }
  if (W.unplaced.length) {
    const by = {}; for (const t of W.unplaced) by[t.kind] = (by[t.kind] || 0) + 1;
    out.unshift({ lv: 'bad', t: `${plural(W.unplaced.length, 'task')} don't fit this week`, s: `Nobody qualified has room for ${Object.entries(by).map(([k, c]) => `${c} × ${TASKS[k].label.toLowerCase()}`).join(', ')}. They are listed under the planner.`, pro: `Unscheduled: ${hrs(slotsFor(W.unplaced))} h/wk at 100% load.` });
  }
  const busy = staff.filter(p => capOf([p]) && usedOf([p]) / capOf([p]) > GUIDE.targetLoad);
  const idle = staff.filter(p => capOf([p]) && usedOf([p]) / capOf([p]) < 0.6);
  if (busy.length && idle.length) {                 // spare hands that could take the work if trained or delegated
    const shortKinds = [...new Set([...W.unplaced.map(t => t.kind), ...W.place.filter(t => busy.some(p => p.id === t.p)).map(t => t.kind)])];
    for (const p of idle) {
      const could = shortKinds.filter(k => !can(p, k) && TASKS[k].cert && (!TASKS[k].roles || TASKS[k].roles.includes(p.role)));
      const roleOnly = shortKinds.filter(k => !can(p, k) && !TASKS[k].cert && TASKS[k].roles && !TASKS[k].roles.includes(p.role) && !TASKS[k].patient && k !== 'piadmin' && k !== 'review');
      const free = capOf([p]) * GUIDE.targetLoad - usedOf([p]);
      if (free < 4) continue;
      const carriers = [...new Set(W.place.filter(t => could.includes(t.kind) && busy.some(x => x.id === t.p)).map(t => first(person(t.p).name)))];
      const nobody = could.filter(k => !staff.some(x => can(x, k)));
      if (could.length) out.push({ lv: 'info', t: `${first(p.name)}: ${pct(usedOf([p]) / capOf([p]))} booked, not trained for ${could.map(k => TASKS[k].cert).join(' or ')}`, s: `With ${could.map(k => TASKS[k].cert).join(' and ')} training, ${first(p.name)} could take ${could.map(k => TASKS[k].label.toLowerCase()).join(' and ')}${carriers.length ? `, now done by ${carriers.slice(0, 3).join(', ')}` : ''}${nobody.length ? `${carriers.length ? '; ' : ', '}${nobody.map(k => TASKS[k].label.toLowerCase()).join(' and ')} now has no one` : ''}.`, pro: `${p.role} ${p.name}: ${hrs(free)} h/wk free at ≤${pct(GUIDE.targetLoad)}; lacks ${could.map(k => TASKS[k].cert).join(', ')}.` });
      else if (roleOnly.length) out.push({ lv: 'info', t: `${first(p.name)} has ${hrs(free)} spare hours a week`, s: `The busy work is ${roleOnly.map(k => TASKS[k].label.toLowerCase()).join(' and ')}, which Throughline leaves to ${[...new Set(roleOnly.flatMap(k => TASKS[k].roles))].join(' or ').toLowerCase()}s. If ${first(p.name)} can help with it at your site, move some blocks across.`, pro: `${p.role} ${p.name}: ${hrs(free)} h/wk free; role not delegated for ${roleOnly.join(', ')}.` });
    }
  }
  const noInv = days.filter(d => !staff.some(p => p.role === 'Investigator' && daysOf(p).includes(d)));   // the shape of the week
  if (noInv.length) { const yes = days.filter(d => !noInv.includes(d));
    out.push({ lv: noInv.length >= days.length - 1 ? 'bad' : 'warn', t: yes.length ? `Visits can only be booked on ${yes.join(', ')}` : 'No investigator is in on any day',
      s: `No investigator is in on ${noInv.join(', ')}, so study visits fit only on ${yes.length ? yes.join(' and ') : 'no day'}. Other days hold data entry, screening and admin.`,
      pro: `Investigator coverage ${yes.length}/${days.length} days; patient-facing tasks are scheduled only on covered days.` }); }
  const dayFill = days.map(d => { let c = 0, u = 0; for (const p of staff) if (W.cap[p.id + d] != null) { c += W.cap[p.id + d]; u += W.used[p.id + d]; } return { d, c, u, f: c ? u / c : 0 }; });
  const avgC = dayFill.reduce((m, x) => m + x.c, 0) / Math.max(1, dayFill.length);
  for (const x of dayFill) if (x.c < avgC * 0.5) out.push({ lv: 'warn', t: `Your schedule is thin on ${x.d}`, s: `Only ${hrs(x.c)} research hours are staffed on ${x.d}, against about ${hrs(avgC)} on a usual day. Anything that must happen then has little cover.`, pro: `${x.d}: ${hrs(x.c)} h staffed vs mean ${hrs(avgC)} h.` });
  const hiD = [...dayFill].sort((a, b) => b.f - a.f)[0], loD = [...dayFill].sort((a, b) => a.f - b.f)[0];
  if (hiD && loD && hiD.f > 0.85 && loD.f < 0.5 && hiD.d !== loD.d) out.push({ lv: 'warn', t: `${loD.d} has gaps while ${hiD.d} is full`, s: `${loD.d} is ${pct(loD.f)} booked and ${hiD.d} ${pct(hiD.f)}. Moving visits or desk work to ${loD.d} evens the week, if the investigator and patients can come.`, pro: `Day utilisation ${loD.d} ${pct(loD.f)} vs ${hiD.d} ${pct(hiD.f)}.` });
  for (const role of ['Coordinator', 'Research nurse']) {   // people at either end
    const ps = staff.filter(p => p.role === role); if (ps.length < 2) continue;
    const fs = ps.map(p => ({ p, f: capOf([p]) ? usedOf([p]) / capOf([p]) : 0 })).sort((a, b) => b.f - a.f);
    if (fs[0].f - fs[fs.length - 1].f > 0.35) out.push({ lv: 'warn', t: `${first(fs[0].p.name)} carries more than ${first(fs[fs.length - 1].p.name)}`, s: `${first(fs[0].p.name)} is ${pct(fs[0].f)} booked, ${first(fs[fs.length - 1].p.name)} ${pct(fs[fs.length - 1].f)}. Hand some of ${first(fs[0].p.name)}'s tasks across; placed-by-you tasks are kept where you put them.`, pro: `${role} utilisation spread ${pct(fs[fs.length - 1].f)}–${pct(fs[0].f)}.` });
  }
  const crc = staff.filter(p => p.role === 'Coordinator'), crcUsed = usedOf(crc), crcCap = capOf(crc);
  const visitsWk = W.tasks.filter(t => t.kind === 'visit').length;
  if (crc.length > 1 && crcCap) {
    const perPerson = crcCap / crc.length * GUIDE.targetLoad, need = Math.max(1, Math.ceil(crcUsed / perPerson));
    if (need < crc.length && crcUsed / crcCap < 0.5) out.push({ lv: 'info', t: `You may not need ${crc.length} coordinators for this`, s: `With about ${visitsWk} participants coming in each week, the coordinators' work fills ${pct(crcUsed / crcCap)} of their research time; ${need} could carry it. The spare time could take on another trial.`, pro: `CRC demand ${hrs(crcUsed)} h/wk vs ${hrs(crcCap)} h capacity; FTE-equivalent ${need} of ${crc.length}.` });
  }
  const patientKinds = ['visit', 'blood', 'ecg', 'spiro', 'infusion'], newVisits = W.tasks.filter(t => t.src.isNew && t.kind === 'visit');
  const perVisit = (m) => W.tasks.filter(t => t.src.isNew && t.group === (newVisits[0] || {}).group && (patientKinds.includes(t.kind) || t.kind === 'data')).reduce((s, t) => s + t.minutes * efficiency(t.kind) * TASKS[t.kind].spread[m], 0) / SLOT;
  const crcFree = staff.filter(p => p.role === 'Coordinator' || p.role === 'Research nurse').reduce((m, p) => m + daysOf(p).reduce((k, d) => k + Math.max(0, Math.floor((W.cap[p.id + d] || 0) * GUIDE.targetLoad) - (W.used[p.id + d] || 0)), 0), 0);
  let band = null;
  if (newVisits.length) { const lo = Math.floor(crcFree / Math.max(1, perVisit(1))), hi = Math.floor(crcFree / Math.max(1, perVisit(0))); band = { lo, hi };
    out.push({ lv: 'good', t: `Room for about ${lo}–${hi} more ${r.name} visits a week`, s: `Coordinators and nurses have ${hrs(crcFree)} h a week below the ${pct(GUIDE.targetLoad)} line. One visit takes ${r1(perVisit(0) * SLOT / 60)}–${r1(perVisit(1) * SLOT / 60)} h, by task efficiency.`, pro: `Free CRC/RN slots at ≤${pct(GUIDE.targetLoad)}: ${crcFree}; per-visit ${r1(perVisit(0))}–${r1(perVisit(1))} slots.` }); }
  return { out, band };
}
function efficiencyCard() {
  const e = S.site.efficiency = S.site.efficiency || { team: 1, tasks: {} };
  const stepOf = v => EFF_STEPS.reduce((b, s, i) => Math.abs(s[0] - v) < Math.abs(EFF_STEPS[b][0] - v) ? i : b, 2);
  const kinds = ['visit', 'blood', 'consent', 'screening', 'data', 'review', 'admin'];
  return h('div', { class: 'card' }, h('h2', {}, 'Task efficiency'),
    h('div', { class: 'hint', style: { marginBottom: '8px' } }, 'How long tasks take here, for the team as a whole. Every site differs; set it from experience and the planner and ranges follow. Nobody is singled out.'),
    h('div', { class: 'effrow team' }, h('span', {}, h('b', {}, 'Our team overall')), h('input', { type: 'range', min: 0, max: EFF_STEPS.length - 1, value: stepOf(e.team || 1), oninput: ev => { ev.target.nextSibling.textContent = EFF_STEPS[ev.target.value][1]; }, onchange: ev => { e.team = EFF_STEPS[ev.target.value][0]; save(); render(); } }), h('span', { class: 'effv' }, EFF_STEPS[stepOf(e.team || 1)][1])),
    kinds.map(k => { const T = TASKS[k], v = (e.tasks || {})[k] || 1, typ = k === 'visit' ? null : T.min || null;
      return h('div', { class: 'effrow' }, h('span', {}, h('i', { class: 'sw', style: { background: T.color } }), T.label, typ ? h('span', { class: 'faint' }, ` ${Math.round(typ * efficiency(k) * T.spread[0])}–${Math.round(typ * efficiency(k) * T.spread[1])} min`) : null),
        h('input', { type: 'range', min: 0, max: EFF_STEPS.length - 1, value: stepOf(v), oninput: ev => { ev.target.nextSibling.textContent = EFF_STEPS[ev.target.value][1]; }, onchange: ev => { e.tasks = e.tasks || {}; e.tasks[k] = EFF_STEPS[ev.target.value][0]; save(); render(); } }), h('span', { class: 'effv' }, EFF_STEPS[stepOf(v)][1])); }));
}
function peopleStop() {
  const r = currentRequest();
  if (!r) return h('div', {}, head(3, 'Work & Scheduling'), next(3));
  const f = feasibility(r); S.planN = S.planN || {};
  const n = Math.max(1, S.planN[r.id] ?? r.ask), setN = v => { S.planN[r.id] = Math.max(1, Math.round(v)); render(); };
  const W = weekPlan({ r, n }), P = pointers(W, r, n);
  const maxN = Math.max(r.ask, f.byPlan === Infinity ? 0 : f.byPlan, Math.min(60, Math.ceil(f.byPatients)), 5);
  const nCard = h('div', { class: 'card', style: { marginBottom: '18px' } }, h('div', { class: 'row', style: { gap: '14px', flexWrap: 'wrap' } },
    h('b', {}, 'Patients to plan for'), h('input', { type: 'range', min: 1, max: maxN, value: Math.min(n, maxN), style: { flex: 1, minWidth: '180px' }, oninput: e => { e.target.nextSibling.textContent = e.target.value; }, onchange: e => setN(+e.target.value) }), h('b', { class: 'nval' }, n),
    h('button', { class: 'btn small ' + (n === r.ask ? 'primary' : 'ghost'), onclick: () => setN(r.ask) }, `Asked: ${r.ask}`),
    h('button', { class: 'btn small ' + (n === f.byPlan ? 'primary' : 'ghost'), disabled: f.byPlan === Infinity, onclick: () => setN(f.byPlan) }, f.byPlan === Infinity ? `The week fits ${r.ask}+` : `Most that fit: ${f.byPlan}`),
    h('span', { class: 'faint' }, `Enrollment Analysis uses the most that fit (${f.byPlan === Infinity ? 'not limiting' : f.byPlan}) and what the patients allow (${Math.round(f.byPatients)}).`)));
  const pick = (role, key) => h('label', { class: 'field' }, role, h('select', { onchange: ev => { r[key] = ev.target.value; save(); render(); } },
    staffBy(role).map(p => h('option', { value: p.id, selected: p.id === r[key] }, `${p.name} (${daysOf(p).join(' ')})`))));
  const c = person(r.coordinator), newT = W.tasks.filter(t => t.src.isNew), newH = newT.reduce((m, t) => m + t.slots, 0) * SLOT / 60;
  const bad = P.out.filter(x => x.lv === 'bad').length, warn = P.out.filter(x => x.lv === 'warn').length;
  const hint = P.out.find(x => x.lv === 'bad' && !/don't fit/.test(x.t)) || P.out.find(x => x.lv === 'info');
  const plain = W.unplaced.length ? `With ${r.name} at ${plural(n, 'patient')}, ${plural(W.unplaced.length, 'task')} a week find no one with time and the right training.${hint ? ' ' + hint.t + '.' : ''}`
    : bad ? `All tasks are placed. ${P.out.find(x => x.lv === 'bad').t}.`
    : `All tasks are placed: ${r.name} adds ${Math.round(newH)} h a week across ${plural(new Set(newT.map(t => t.p).filter(Boolean)).size, 'person')}.${P.band ? ` ${P.band.lo}–${P.band.hi} more visits a week fit below the ${pct(GUIDE.targetLoad)} line.` : ''}`;
  const legendKinds = [...new Set(W.tasks.map(t => t.kind))];
  const unG = W.unplaced.reduce((m, t) => { const k = `${TASKS[t.kind].label} · ${t.src.name}`; m[k] = (m[k] || 0) + 1; return m; }, {});
  const unplacedList = W.unplaced.length ? h('div', { class: 'unplaced' }, h('b', {}, "Doesn't fit: "), Object.entries(unG).map(([k, c]) => h('span', { class: 'chip bad', style: { margin: '2px' } }, `${c} × ${k}`))) : null;
  const pins = Object.keys((S.site.plan && S.site.plan.pins) || {}).length;
  return h('div', {}, head(3, 'Work & Scheduling', `A typical week at ${S.site.short || S.site.name} with ${r.name} at ${plural(n, 'patient')}: every task in 30-minute slots, placed on people trained for it on the days they work.`), nCard,
    say(plain, `Week: ${W.tasks.length} tasks, ${r1(W.tasks.reduce((m, t) => m + t.slots, 0) * SLOT / 60)} h booked (new ${r1(newH)} h), ${W.unplaced.length} unscheduled; ${bad} critical and ${warn} advisory pointers. Draft fills each person to ≤${pct(GUIDE.targetLoad)} of research time first, then to 100%.`, W.unplaced.length || bad ? 'warn' : 'good'),
    h('div', { class: 'card' }, h('div', { class: 'row' }, h('h2', { style: { flex: 1 } }, 'The week'),
        pins ? h('button', { class: 'btn ghost small', onclick: () => { S.site.plan.pins = {}; S.site.plan.days = {}; save(); render(); } }, `Clear ${plural(pins, 'move')} you made`) : null),
      h('div', { class: 'hint', style: { margin: '4px 0 8px' } }, 'Each row is one person\'s research time; the dashed box is what they have that day, the amber tick the 85% line. Hatched blocks are the new trial. Hover a block for what it is; click it to move it.'),
      planPicture(W, t => moveTask(t, W)),
      h('div', { class: 'planlegend' }, legendKinds.map(k => h('span', {}, h('i', { style: { background: TASKS[k].color } }), TASKS[k].label)), h('span', {}, h('i', { class: 'hatchsw' }), r.name + ' (new)'), h('span', {}, h('i', { style: { background: '#fff', border: '1.4px solid #1b2631' } }), 'placed by you')),
      unplacedList),
    h('div', { class: 'grid g-wide', style: { marginTop: '18px' } },
      h('div', { class: 'card' }, h('h2', {}, 'What the week tells you'), P.out.length ? P.out.map(x => h('div', { class: 'ptr ' + x.lv }, h('div', { class: 't' }, x.t), h('div', {}, x.s), h('div', { class: 'pro' }, h('b', {}, 'In trial terms'), x.pro)))
        : h('p', { class: 'muted' }, 'No pointers: every task is placed, every skill has two or more people, and loads are within 35 points of each other.')),
      h('div', {},
        h('div', { class: 'card' }, h('h2', {}, 'Who leads it'), h('div', { class: 'hint', style: { marginBottom: '10px' } }, 'The lead coordinator and investigator get first call on its visits; others take the overflow.'),
          h('div', { class: 'form-row' }, pick('Coordinator', 'coordinator'), pick('Investigator', 'investigator')),
          h('div', { class: 'weekpair' }, [[first(c.name), c], [first(person(r.investigator).name), person(r.investigator)]].map(([nm, p]) => h('div', { class: 'row' }, h('span', { class: 'wn' }, nm), dayBoxes(p))),
            h('div', { class: 'row' }, h('span', { class: 'wn' }, 'Both in'), h('div', { class: 'days' }, SETUP.days.map(d => h('span', { class: 'day ' + (f.both.includes(d) ? 'both' : 'none') }, d.slice(0, 2))))))),
        h('div', { style: { marginTop: '18px' } }, efficiencyCard()))),
    next(3, 'Next: the enrollment estimate.'));
}

// ---------- Stop 5: what to promise ----------
function gauge(r, f) {
  const max = Math.max(r.ask * 1.5, f.high, 4), W = 380, Hh = 215, cx = W / 2, cy = 185, R = 140;
  const ang = n => Math.PI * (1 - Math.min(n, max) / max), pt = (n, rr) => [cx + rr * Math.cos(ang(n)), cy - rr * Math.sin(ang(n))];
  const arc = (a, b, col, rr = R, w = 26) => { const [x1, y1] = pt(a, rr), [x2, y2] = pt(b, rr); return svg('path', { d: `M ${x1} ${y1} A ${rr} ${rr} 0 0 1 ${x2} ${y2}`, stroke: col, 'stroke-width': w, fill: 'none' }); };
  const lo = Math.ceil(r.ask * GUIDE.goLower);
  const g = svg('svg', { viewBox: `0 0 ${W} ${Hh}`, width: '100%', style: 'max-width:440px' }, arc(0, lo, '#efc2bb'), arc(lo, r.ask, '#f3dba9'), arc(r.ask, max, '#bfe0c9'),
    arc(f.low, Math.min(f.high, max), '#8a949d', R + 22, 3));
  const [ax, ay] = pt(r.ask, R + 18), [ax2, ay2] = pt(r.ask, R - 18), [lx, ly] = pt(r.ask, R + 34);
  const [nx, ny] = pt(f.realistic, R - 30);
  g.append(svg('line', { x1: ax, y1: ay, x2: ax2, y2: ay2, stroke: '#1b2631', 'stroke-width': 2.5 }), svg('text', { x: lx, y: ly, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700 }, `asked ${r.ask}`),
    svg('line', { x1: cx, y1: cy, x2: nx, y2: ny, stroke: '#c9572c', 'stroke-width': 5, 'stroke-linecap': 'round' }), svg('circle', { cx, cy, r: 10, fill: '#2d343b' }),
    svg('text', { x: cx, y: cy - 44, 'text-anchor': 'middle', 'font-size': 46, 'font-weight': 800, fill: '#1b2631' }, f.realistic),
    svg('text', { x: cx, y: cy - 24, 'text-anchor': 'middle', 'font-size': 12, fill: '#4e5b67' }, 'realistic for you'));
  tip(g, [h('b', {}, `About ${f.realistic} is realistic`), ` against ${r.ask} asked. The thin grey arc is the range on patients alone (${f.low}–${f.high}).`], `Red < ${pct(GUIDE.goLower)} of target; amber up to target; green at or above target.`);
  return g;
}
function confidence(r, f) {                       // firm / fair / rough: where the pass rates come from, and how wide the range is
  const act = r.criteria.filter(c => !c.off), info = act.map(c => [c, rateInfo(c)]);
  const ownN = S.site.own ? (S.site.own.agree != null) + (S.site.own.screenFail != null) : 0;
  const solid = info.filter(([, i]) => ['count', 'list', 'you'].includes(i.src)).length + ownN, share = (solid) / (act.length + 2);
  const width = (f.high + 1) / (f.low + 1);
  const level = share >= 0.6 && width < 2.5 ? 'firm' : share < 0.3 || width > 4 ? 'rough' : 'fair';
  const weak = info.filter(([, i]) => i.src === 'guess' || i.src === 'estimate').sort((a, b) => (b[1].hi / Math.max(.01, b[1].lo)) - (a[1].hi / Math.max(.01, a[1].lo)))[0];
  return { level, share, width, solid, of: act.length + 2, weak: weak && weak[0],
    say: level === 'firm' ? 'Firm: most rules rest on your counts or your list.' : level === 'fair' ? 'Fair: some rules still rest on guesses.' : 'Rough: most rules rest on guesses, so the range is wide.' };
}
function curveOf(r, f) {                          // expected enrollment month by month: half pace for the first two months, then steady
  const M = Math.max(1, Math.round(r.months)), eff = Math.max(0.5, M - 1), rate = f.realistic / eff;
  const loT = Math.min(f.realistic, f.low), hiT = f.limit === 'patients' ? Math.max(f.realistic, f.high) : Math.max(f.realistic, Math.min(f.high, Math.ceil(f.realistic * 1.15)));
  const cumAt = (m, tot) => Math.min(tot, tot / eff * (Math.min(m, 2) * 0.5 + Math.max(0, m - 2)));
  const pts = []; for (let m = 0; m <= M; m++) pts.push({ m, mid: cumAt(m, f.realistic), lo: cumAt(m, loT), hi: cumAt(m, hiT) });
  const reach = pts.find(p => p.mid >= r.ask), first = rate > 0 ? Math.min(M, rate >= 1 ? 1 / (rate * 0.5) : 2 + (1 - rate) / rate) : null;
  return { M, rate, pts, reach, first, loT, hiT };
}
const monthDate = (r, m) => addDays(D(r.start), Math.round(m * 30.4));
function curveChart(r, f, C, alt) {
  const W = 760, H = 250, L = 44, R = 20, T = 18, B = 34, top = Math.max(r.ask, C.hiT, alt ? alt.C.hiT : 0, 2) * 1.12;
  const x = m => L + m / C.M * (W - L - R), y = v => H - B - v / top * (H - T - B);
  const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%' });
  for (let k = 0; k <= 4; k++) { const v = top / 4 * k; g.append(svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), stroke: '#ece7dc' }), svg('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end', 'font-size': 10, fill: '#8a949d' }, Math.round(v))); }
  const step = C.M > 18 ? 3 : C.M > 9 ? 2 : 1;
  for (let m = 0; m <= C.M; m += step) g.append(svg('text', { x: x(m), y: H - B + 16, 'text-anchor': 'middle', 'font-size': 10, fill: '#8a949d' }, monthDate(r, m).toLocaleDateString('en-GB', { month: 'short' }) + " '" + String(monthDate(r, m).getFullYear()).slice(2)));
  g.append(svg('path', { d: C.pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.m)} ${y(p.hi)}`).join(' ') + ' ' + [...C.pts].reverse().map(p => `L${x(p.m)} ${y(p.lo)}`).join(' ') + ' Z', fill: '#0e6e68', opacity: 0.13 }));
  g.append(svg('line', { x1: L, x2: W - R, y1: y(r.ask), y2: y(r.ask), stroke: '#c9572c', 'stroke-width': 1.5, 'stroke-dasharray': '6 4' }),
    svg('text', { x: W - R, y: y(r.ask) - 6, 'text-anchor': 'end', 'font-size': 11, 'font-weight': 700, fill: '#c9572c' }, `asked ${r.ask}`),
    svg('line', { x1: x(C.M), x2: x(C.M), y1: T, y2: H - B, stroke: '#8a949d', 'stroke-dasharray': '3 3' }),
    svg('text', { x: x(C.M) - 4, y: T + 10, 'text-anchor': 'end', 'font-size': 10, fill: '#4e5b67' }, 'enrollment closes'));
  if (alt) g.append(svg('path', { d: alt.C.pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.m)} ${y(p.mid)}`).join(' '), fill: 'none', stroke: '#b8700f', 'stroke-width': 2.5, 'stroke-dasharray': '5 3' }));
  g.append(svg('path', { d: C.pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.m)} ${y(p.mid)}`).join(' '), fill: 'none', stroke: '#0e6e68', 'stroke-width': 3 }));
  if (C.reach) g.append(svg('circle', { cx: x(C.reach.m), cy: y(C.reach.mid), r: 5, fill: '#c9572c' }));
  else g.append(svg('line', { x1: x(C.M), x2: x(C.M), y1: y(f.realistic), y2: y(r.ask), stroke: '#b4372c', 'stroke-width': 3 }), svg('text', { x: x(C.M) - 6, y: (y(f.realistic) + y(r.ask)) / 2 + 4, 'text-anchor': 'end', 'font-size': 11, 'font-weight': 700, fill: '#b4372c' }, `short by ${r.ask - f.realistic}`));
  C.pts.forEach(p => { const hit = svg('rect', { x: x(p.m) - (W - L - R) / C.M / 2, y: T, width: (W - L - R) / C.M, height: H - T - B, fill: 'transparent' });
    tip(hit, [h('b', {}, monthDate(r, p.m).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })), h('br'), `About ${r1(p.mid)} enrolled by now (range ${r1(p.lo)}–${r1(p.hi)}).`, alt ? h('div', { style: { color: '#b8700f' } }, `With "${alt.lv.label}": ${r1(alt.C.pts[p.m].mid)}`) : null],
      `Cumulative expected enrollment, month ${p.m} of ${C.M}; ramp at half rate for months 1–2.`); g.append(hit); });
  return g;
}
let LEVER_KEY = '';
function withLever(lv, fn) { if (!lv) return fn(); const undo = lv.apply(), k = LEVER_KEY; LEVER_KEY = lv.id; try { return fn(); } finally { undo(); LEVER_KEY = k; } }
function levers(r, f0) {                          // what would change the answer, each tried on a copy of the numbers
  const out = [], c = person(r.coordinator), inv = person(r.investigator);
  const tryIt = (id, label, why, apply) => { const lv = { id, label, why, apply }; const f = withLever(lv, () => feasibility(r)); lv.f = f; lv.gain = f.realistic - f0.realistic; out.push(lv); };
  r.criteria.forEach((cr, i) => { if (cr.off) return; tryIt('rule:' + i, `Sponsor drops or loosens "${cr.text.length > 60 ? cr.text.slice(0, 58) + '…' : cr.text}"`, `It turns away ${pct(1 - rateOf(cr))} of those who reach it.`, () => { cr.off = true; return () => { cr.off = false; }; }); });
  const rules = out.splice(0).filter(l => l.gain > 0).sort((a, b) => b.gain - a.gain).slice(0, 2); out.push(...rules);
  tryIt('months', 'Enrollment stays open 3 months longer', 'More patients come through the clinic before it closes.', () => { r.months += 3; return () => { r.months -= 3; }; });
  if (inv.days && c.days) { const best = []; for (const d of daysOf(c).filter(d => !daysOf(inv).includes(d))) { tryIt('invday:' + d, `${first(inv.name)} is in on ${d} too`, `One more research day, with the same hours as the others, so visits spread out.`, () => { const old = inv.days, sh = inv.research_share, n0 = daysOf(inv).length; inv.days = [...daysOf(inv), d]; inv.research_share = Math.min(1, sh * (n0 + 1) / n0); return () => { inv.days = old; inv.research_share = sh; }; }); best.push(out.pop()); }
    best.sort((a, b) => b.gain - a.gain); if (best[0]) out.push(best[0]); }
  if (c.research_share != null && c.research_share < 1) { const add = Math.min(0.2, 1 - c.research_share); tryIt('time:' + c.id, `${first(c.name)} gets ${Math.round(add * c.hours)} more research hours a week`, 'Time moved from other duties to research.', () => { c.research_share += add; return () => { c.research_share -= add; }; }); }
  if (inv.research_share != null && inv.research_share < 1) { const add = Math.min(0.1, 1 - inv.research_share); tryIt('pitime:' + inv.id, `${first(inv.name)} gets ${Math.round(add * inv.hours)} more research hours a week`, 'Investigator review and oversight are often what runs out first.', () => { inv.research_share += add; return () => { inv.research_share -= add; }; }); }
  const certs = [...new Set(Object.values(TASKS).map(T => T.cert).filter(Boolean))].filter(ct => ((r.needs && r.needs.certs) || ['Phlebotomy', 'Consent']).includes(ct) || ct === 'Consent');
  const train = [];
  for (const ct of certs) for (const p of S.site.staff) { if ((p.certs || []).includes(ct)) continue; const kinds = Object.keys(TASKS).filter(k => TASKS[k].cert === ct && (!TASKS[k].roles || TASKS[k].roles.includes(p.role))); if (!kinds.length) continue;
    tryIt(`train:${p.id}:${ct}`, `Train ${first(p.name)} in ${ct}`, `${first(p.name)} could then take ${kinds.map(k => TASKS[k].label.toLowerCase()).join(' and ')}.`, () => { const old = p.certs; p.certs = [...(old || []), ct]; return () => { p.certs = old; }; }); train.push(out.pop()); }
  train.sort((a, b) => b.gain - a.gain); out.push(...train.filter(l => l.gain > 0).slice(0, 2));
  if (!train.some(l => l.gain > 0) && train[0]) out.push(train[0]);
  tryIt('hire', 'A part-time coordinator joins (20 h a week)', 'New research time, trained in consent and blood draws, spread over the week.', () => { const p = { id: 'hire-x', name: 'New coordinator', role: 'Coordinator', hours: 20, research_share: 1, days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], certs: ['GCP', 'Consent', 'Phlebotomy'] }; S.site.staff.push(p); return () => { S.site.staff.splice(S.site.staff.indexOf(p), 1); }; });
  tryIt('rival', `A rival ${r.condition.toLowerCase()} trial opens here`, 'It competes for the same patients and the same coordinator time.', () => { const t = { id: 'rival-x', name: 'a rival trial', condition: r.condition, status: 'Enrolling', start: S.site.today, enroll_end: iso(addDays(today(), 365)), target: 10, visits_per_month: 1, coord_hours_per_visit: 3, pi_hours_per_visit: 0.5, treatment_months: 12, coordinator: r.coordinator, investigator: r.investigator, log: [] }; S.site.trials.push(t); return () => { S.site.trials.splice(S.site.trials.indexOf(t), 1); }; });
  const sorted = out.sort((a, b) => (b.gain > 0) - (a.gain > 0) || b.gain - a.gain), zeros = sorted.filter(l => l.gain === 0).slice(0, 2);
  return sorted.filter(l => l.gain !== 0 || zeros.includes(l));
}
function questionnaire(r, f, C, conf) {          // what a sponsor's feasibility form asks, filled from the road
  const pool = poolFor(r), ev = pool ? poolEval(r, pool) : null, c = person(r.coordinator), inv = person(r.investigator);
  const needCerts = (r.needs && r.needs.certs) || [], needFac = (r.needs && r.needs.facilities) || [];
  const rows = [
    ['seen', `Patients with ${r.condition.toLowerCase()} seen per year`, (S.site.population[r.condition] || 0).toLocaleString()],
    ['fit', `Patients expected to meet the criteria over ${r.months} months`, `about ${Math.round(f.onPaper)}`],
    ev ? ['list', 'Candidates identified in site records', `${ev.rows.length - ev.other} on the ${pool.name.toLowerCase()}; ${ev.fits + ev.maybe} pass pre-screening on recorded data`] : null,
    ['enroll', 'Expected enrollment at this site', `${f.realistic} (range ${C.loT}–${C.hiT})`],
    ['rate', 'Expected enrollment rate', `about ${r1(C.rate)} a month after a two-month ramp-up`],
    ['fpi', 'Time from activation to first patient', C.first == null ? 'not expected within the window' : `about ${Math.max(2, Math.round(C.first * 4.33))} weeks`],
    ['target', `Reach the target of ${r.ask}`, C.reach ? `by ${monthDate(r, C.reach.m).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}` : `not within the window; about ${f.realistic} by ${fmt(monthDate(r, C.M))}`],
    ['rivals', 'Competing studies at this site', f.rivals.length ? f.rivals.map(t => `${t.name} (${t.sponsor || 'sponsor'})`).join('; ') : 'none in this condition'],
    ['pi', 'Principal investigator', `${inv.name}; in ${daysOf(inv).join(', ')}`],
    ['crc', 'Study coordinator', `${c.name}; ${Math.round(c.hours * c.research_share)} research hours a week`],
    ['team', 'Research team', ROLE_ORDER.map(role => [role, staffBy(role).length]).filter(x => x[1]).map(([role, n]) => `${n} ${role.toLowerCase()}${n > 1 ? 's' : ''}`).join(', ')],
    ['train', 'Trained staff for protocol procedures', needCerts.length ? needCerts.map(ct => `${ct}: ${S.site.staff.filter(p => (p.certs || []).includes(ct)).length}`).join('; ') : 'no special training listed'],
    ['equip', 'Equipment and facilities', needFac.length ? needFac.map(x => `${x}: ${(S.site.facilities || {})[x] ? 'yes' : 'NO'}`).join('; ') : 'no special equipment listed'],
    ['startup', 'Expected time to site activation', `about ${GUIDE.startupWeeks} weeks from contract`],
    ['gaps', 'Conditions on this estimate', f.gaps.length ? f.gaps.map(g => g.t).join('; ') : 'none'],
    ['conf', 'Basis of the estimate', `${conf.solid} of ${conf.of} inputs (criteria, consent and screen-fail rates) from site counts or records, the rest estimated; confidence ${conf.level}`],
  ].filter(Boolean);
  return rows.map(([k, q, a]) => ({ k, q, a: (r.answers && r.answers[k] != null) ? r.answers[k] : a, edited: !!(r.answers && r.answers[k] != null), auto: a }));
}
function promiseStop() {
  const r = currentRequest();
  if (!r) return h('div', {}, head(4, 'Enrollment Analysis'), next(4));
  const f = feasibility(r), v = verdictOf(r, f), c = person(r.coordinator), conf = confidence(r, f), C = curveOf(r, f);
  const L = levers(r, f), tried = L.find(l => l.id === S.tryLever);
  const alt = tried ? { lv: tried, f: tried.f, C: curveOf(r, tried.f) } : null;
  const why = { patients: 'There are not enough patients who fit.', schedule: `${first(c.name)} and ${first(person(r.investigator).name)} are rarely in on the same day.`, coordinator: `${first(c.name)}'s time runs out first.`, investigator: `${first(person(r.investigator).name)}'s time runs out first.`, planner: 'The week has no room: the new visits would not fit around the work already there (Work & Scheduling).' }[f.limit];
  const plain = v.state === 'good' ? `The estimate, ${f.realistic}, meets the ${r.ask} asked.`
    : v.state === 'warn' && f.realistic >= r.ask ? `You could promise the ${r.ask} they ask for, but first: ${f.gaps.map(g => g.t).join('; ')}.`
    : v.state === 'warn' ? `Offer ${f.realistic}, not ${r.ask}. ${why}`
    : f.realistic === 0 ? `Not now. ${why} Ask the sponsor for a later start or a smaller number, or say no.`
    : `Estimate ${f.realistic} against ${r.ask} asked. ${why}`;
  const pro = `Projected site enrollment ${f.realistic} vs target ${r.ask} (patient-limited ${r1(f.byPatients)}, range ${f.low}–${f.high}; planner-limited ${f.byPlan === Infinity ? 'n/a' : f.byPlan}). Binding constraint: ${f.limit}.${f.gaps.length ? ` Unmet requirements: ${f.gaps.map(g => g.name).join(', ')}.` : ''} Confidence ${conf.level} (${conf.solid}/${conf.of} criteria evidence-based; range ratio ${r1(conf.width)}). Recommendation: ${v.v}.`;
  const Q = questionnaire(r, f, C, conf);
  const qText = () => `${r.name}: site feasibility answers (${S.site.name}, ${fmt(S.site.today)})\n\n` + Q.map(x => `${x.q}: ${x.a}`).join('\n');
  const copy = async () => { try { await navigator.clipboard.writeText(qText()); } catch (e) { const ta = h('textarea', {}, qText()); document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove(); } toast('Answers copied as text'); };
  const levCard = h('div', { class: 'card' }, h('h2', {}, 'What would change the answer'), h('div', { class: 'hint', style: { marginBottom: '8px' } }, 'Each is tried on a copy of your numbers; nothing changes until you do it for real. "Try" shows it on the dial and the curve.'),
    L.map(l => h('div', { class: 'lever' + (tried === l ? ' on' : '') }, h('span', { class: 'gain ' + (l.gain > 0 ? 'up' : l.gain < 0 ? 'down' : 'flat') }, l.gain > 0 ? '+' + l.gain : l.gain === 0 ? '±0' : l.gain),
      h('div', { class: 'lt' }, h('b', {}, l.label), h('div', { class: 'faint' }, l.why + (verdictOf(r, l.f).v !== v.v ? ` Answer becomes "${verdictOf(r, l.f).v}".` : ''))),
      h('button', { class: 'btn small ' + (tried === l ? 'primary' : 'ghost'), onclick: () => { S.tryLever = tried === l ? null : l.id; render(); } }, tried === l ? 'Trying' : 'Try'))));
  const qCard = h('div', { class: 'card' }, h('div', { class: 'row' }, h('h2', { style: { flex: 1 } }, 'Draft questionnaire answers'), h('button', { class: 'btn small', onclick: copy }, 'Copy all')),
    h('div', { class: 'hint', style: { marginBottom: '8px' } }, 'Filled from the road. Edit any answer; edited ones keep your words and are marked. Copying puts plain text on the clipboard; Throughline sends nothing.'),
    h('table', { class: 'qa' }, Q.map(x => h('tr', {}, h('td', { class: 'q' }, x.q), h('td', {}, h('input', { type: 'text', value: x.a, class: x.edited ? 'edited' : '', onchange: e => { r.answers = r.answers || {}; if (e.target.value.trim() === '' || e.target.value === x.auto) delete r.answers[x.k]; else r.answers[x.k] = e.target.value; save(); render(); } }))))));
  return h('div', {}, head(4, 'Enrollment Analysis', `The estimate for ${r.cro || r.sponsor}: one number, a timeline, what would change it, and draft questionnaire answers.`),
    h('div', { class: 'grid g2', style: { alignItems: 'start' } },
      h('div', { class: 'card', style: { textAlign: 'center' } }, gauge(r, alt ? alt.f : f),
        alt ? h('div', { class: 'hint', style: { color: 'var(--warn)' } }, `Trying: ${alt.lv.label} (${alt.f.realistic} instead of ${f.realistic})`) : null,
        h('div', { style: { marginTop: '6px' } }, h('span', { class: 'chip ' + v.state, style: { fontSize: '14px', padding: '4px 14px' } }, v.v)),
        h('div', { class: 'conf ' + conf.level, title: `${conf.solid} of ${conf.of} inputs (the rules, plus the consent and screen-fail rates) rest on counts, your list, your logs or your own setting; the range is ${f.low}–${f.high}.` }, h('b', {}, conf.level), ' ', conf.say.split(': ')[1],
          conf.weak && conf.level !== 'firm' ? h('div', { class: 'faint' }, `To firm it up: a count from your records for "${conf.weak.text.length > 50 ? conf.weak.text.slice(0, 48) + '…' : conf.weak.text}" (Recruitment Pool).`) : null)),
      h('div', {}, say(plain, pro, v.state),
        h('div', { class: 'card' }, h('h3', {}, 'Why'), h('ul', { style: { margin: '0', paddingLeft: '18px', lineHeight: 1.6 } },
          h('li', {}, `${Math.round(f.onPaper)} of the ${f.pop.toLocaleString()} ${r.condition.toLowerCase()} patients you would see in ${r.months} months fit the rules; about ${Math.round(f.byPatients)} would enroll.`),
          f.rivals.length ? h('li', {}, `${f.rivals.map(t => t.name).join(', ')} compete for the same people.`) : null,
          (L0 => h('li', {}, `${[c, person(r.investigator)].map(p => { const x = L0.find(z => z.p.id === p.id); return x ? `${first(p.name)} (${p.role.toLowerCase()}) is ${pct(x.used / Math.max(0.1, x.avail))} booked` : null; }).filter(Boolean).join('; ')} before ${r.name}.`))(siteLoad()),
          h('li', {}, f.byPlan === Infinity ? 'The week planner fits every visit.' : f.byPlan === 0 ? 'The week planner has no room for even one patient\'s visits.' : `The week planner fits the visits of up to ${f.byPlan} patients.`),
          f.byDays !== Infinity ? h('li', {}, f.both.length ? `Coordinator and investigator are both in on ${f.both.join(', ')} only.` : 'Coordinator and investigator are never in on the same day.') : null,
          f.gaps.map(g => h('li', { style: { color: 'var(--bad)' } }, `Gap: ${g.t}. ${g.fix[0].toUpperCase() + g.fix.slice(1)}.`)),
          f.thin.map(g => h('li', { style: { color: 'var(--warn)' } }, `Thin: ${g.t}; ${g.fix}.`)),
          h('li', {}, `The answer is due ${fmt(r.due)}.`))))),
    h('div', { class: 'card', style: { marginTop: '18px' } }, h('h2', {}, 'Enrollment over time'),
      say(C.reach ? `From a first patient in ${monthDate(r, 0).toLocaleDateString('en-GB', { month: 'long' })}, about ${r1(C.rate)} a month: you would reach ${r.ask} around ${monthDate(r, C.reach.m).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}.`
        : `About ${r1(C.rate)} a month: by the time enrollment closes (${fmt(monthDate(r, C.M))}) you would have about ${f.realistic} of the ${r.ask} asked.`,
        `Linear accrual after a 2-month half-rate ramp; ${r1(C.rate)}/mo; band ${C.loT}–${C.hiT} at close; window ${fmt(r.start)} to ${fmt(monthDate(r, C.M))}.${alt ? ` Dashed amber: with "${alt.lv.label}", ${alt.f.realistic} at close.` : ''}`, 'small'),
      curveChart(r, f, C, alt)),
    h('div', { class: 'grid g2', style: { marginTop: '18px', alignItems: 'start' } }, levCard, qCard),
    h('div', { class: 'card', style: { marginTop: '18px' } }, h('h3', {}, 'Your answer'), answerBox(r, v)),
    next(4, 'Next: trials already running.'));
}
function answerBox(r, v) {
  if (r.decision) {
    const d = r.decision;
    return h('div', {}, h('div', { class: 'chip ' + (d.accepted ? 'good' : 'plain') }, d.accepted ? `Accepted ${fmtShort(d.date)}: now a trial in start-up` : d.promise ? `Answered ${fmtShort(d.date)}: promised ${d.promise}` : `Declined ${fmtShort(d.date)}`),
      d.note ? h('p', { class: 'muted' }, d.note) : null,
      h('div', { class: 'row', style: { marginTop: '10px' } },
        !d.accepted && d.promise > 0 ? h('button', { class: 'btn primary', onclick: () => accept(r) }, 'The sponsor said yes: add it as a trial') : null,
        !d.accepted ? h('button', { class: 'btn ghost small', onclick: () => { delete r.decision; save(); render(); } }, 'Reopen') : null));
  }
  const st = { promise: v.promise, note: '' };
  return h('div', {},
    h('div', { class: 'form-row' }, h('label', { class: 'field' }, 'Promise', h('input', { type: 'number', min: 0, value: st.promise, oninput: e => { st.promise = +e.target.value; } })),
      h('label', { class: 'field', style: { flex: 1 } }, 'Note to the sponsor', h('input', { type: 'text', placeholder: 'e.g. we can do more with a second coordinator', oninput: e => { st.note = e.target.value; } }))),
    h('div', { class: 'row', style: { marginTop: '10px' } },
      h('button', { class: 'btn primary', onclick: () => { r.decision = { promise: st.promise, note: st.note, date: S.site.today, verdict: v.v }; save(); render(); toast(`${r.name}: answer recorded`); } }, 'Record this answer'),
      h('button', { class: 'btn', onclick: () => { r.decision = { promise: 0, note: st.note || 'Declined', date: S.site.today, verdict: 'Declined' }; save(); render(); toast(`${r.name}: declined`); } }, 'Decline')),
    h('div', { class: 'hint', style: { marginTop: '8px' } }, 'Recorded here only; Throughline sends nothing anywhere.'));
}
function accept(r) {
  const t = { id: 't' + Date.now().toString(36), name: r.name, title: r.title, sponsor: r.sponsor, phase: r.phase, condition: r.condition, status: 'Start-up',
    start: r.start, enroll_end: iso(addDays(D(r.start), Math.round(r.months * 30.4))), target: r.decision.promise, visits_per_month: r.visits_per_month,
    coord_hours_per_visit: r.coord_hours_per_visit, pi_hours_per_visit: r.pi_hours_per_visit, treatment_months: r.treatment_months || 12, startup_hours: r.startup_hours,
    coordinator: r.coordinator, investigator: r.investigator, log: [], needs: r.needs, criteria: (r.criteria || []).map(c => ({ ...c })), pool: (poolFor(r) || {}).id };
  { const f = feasibility(r), C = curveOf(r, f); t.forecast = { made: S.site.today, realistic: f.realistic, low: C.loT, high: C.hiT, months: r.months, agree: AG(), screenFail: SFR(), approachPerMonth: f.byPatients / Math.max(0.01, AG() * (1 - SFR())) / Math.max(1, r.months) }; }
  S.site.trials.push(t); r.decision.accepted = true; save(); toast(`${r.name} added to your trials, in start-up`); go(5, t.id);
}

// ---------- Stop 6: keeping promises ----------
function lanes(ts, sel) {                         // each trial a lane: the grey car is where the promise says you should be, the bright car is where you are
  const W = 900, LH = 44, Hh = ts.length * (LH + 12) + 12, L = 120, R = 64;
  const g = svg('svg', { viewBox: `0 0 ${W} ${Hh}`, width: '100%' });
  ts.forEach((t, i) => {
    const e = enrollment(t), y = 6 + i * (LH + 12), x = n => L + Math.min(1, n / Math.max(1, t.target)) * (W - L - R);
    const lane = svg('g', { class: 'lane' + (t.id === sel ? ' on' : ''), onclick: () => { S.trial = t.id; render(); } });
    const car = (cx, color, ghost) => svg('g', { transform: `translate(${cx - 13} ${y + LH / 2 - 8})`, opacity: ghost ? .6 : 1 },
      svg('rect', { width: 26, height: 16, rx: 5, fill: color, stroke: ghost ? '#fff' : 'none', 'stroke-dasharray': ghost ? '3 2' : null }), svg('rect', { x: 16, y: 3, width: 6, height: 10, rx: 2, fill: '#fff', opacity: .6 }));
    lane.append(svg('rect', { class: 'lane-bg', x: L - 14, y, width: W - L - R + 28, height: LH, rx: 10, fill: '#2d343b' }),
      svg('line', { x1: L, x2: W - R, y1: y + LH / 2, y2: y + LH / 2, stroke: '#f3f0e8', 'stroke-dasharray': '10 10', opacity: .35 }),
      svg('text', { x: L - 22, y: y + 19, 'text-anchor': 'end', 'font-size': 13, 'font-weight': 700, fill: '#1b2631' }, t.name),
      svg('text', { x: L - 22, y: y + 35, 'text-anchor': 'end', 'font-size': 11, fill: '#8a949d' }, t.status === 'Enrolling' ? `${e.enrolled} of ${t.target}` : t.status),
      svg('g', { transform: `translate(${W - R + 20} ${y + 7})` }, svg('rect', { width: 3, height: 30, fill: '#1b2631' }), svg('path', { d: 'M3 0h18l-5 7 5 7H3z', fill: '#c9572c' })),
      svg('text', { x: W - R + 30, y: y + LH - 3, 'font-size': 11, fill: '#4e5b67' }, t.target));
    if (t.status === 'Enrolling') lane.append(car(x(e.expected), '#8a949d', true));
    lane.append(car(x(e.enrolled), e.state === 'bad' ? '#e0574a' : e.state === 'warn' ? '#e39a2e' : t.status === 'Enrolling' ? '#3fb59f' : '#6b93b3', false));
    tip(lane, [h('b', {}, t.name), ` · ${t.condition}`, h('br'), t.status !== 'Enrolling' ? `${t.status}: ${e.enrolled} of ${t.target} enrolled.` : `${e.enrolled} have joined; the promise says ${Math.round(e.expected)} by now (the grey car).${e.state === 'good' ? ' On track.' : ''}`],
      t.status === 'Enrolling' ? `${e.enrolled}/${t.target} randomised vs ${r1(e.expected)} planned at ${pct(e.frac)} of the window; pace ${r1(e.pace * GUIDE.weeksPerMonth)}/mo; screen-fail ${pct(e.sf)}` : null);
    g.append(lane);
  });
  return g;
}
const monthsBetween = (a, b) => (D(b) - D(a)) / (30.4 * 86400000);
function forecastOf(t) {                          // what was promised: kept when a request is accepted; assumed from the target for older trials
  if (t.forecast) return t.forecast;
  const M = Math.max(1, monthsBetween(t.start, t.enroll_end));
  return { assumed: true, realistic: t.target, low: Math.round(t.target * 0.7), high: Math.ceil(t.target * 1.3), months: M, agree: GUIDE.agree, screenFail: GUIDE.screenFail, approachPerMonth: null };
}
const rampCum = (m, tot, M) => { const eff = Math.max(0.5, M - 1); return Math.min(tot, tot / eff * (Math.min(m, 2) * 0.5 + Math.max(0, m - 2))); };
function funnelOf(log) {                          // sums of a set of weekly rows
  const s = { approached: 0, agreed: 0, screened: 0, failed: 0, enrolled: 0, withdrew: 0, reasons: {}, weeksWithAsk: 0 };
  for (const w of log) {
    for (const k of ['screened', 'failed', 'enrolled', 'withdrew']) s[k] += w[k] || 0;
    if (w.approached != null) { s.approached += w.approached; s.agreed += w.agreed ?? w.screened; s.weeksWithAsk++; }
    for (const [k, n] of Object.entries(w.reasons || {})) s.reasons[k] = (s.reasons[k] || 0) + n;
  }
  return s;
}
function diagnose(t, e, F) {                      // where the gap between promise and reality comes from
  const fs = funnelOf(t.log), M = monthsBetween(t.start, S.site.today), out = [];
  const add = (key, label, yours, promised, n, fmtv, better) => { if (yours == null || !isFinite(yours)) return; out.push({ key, label, yours, promised, n, fmtv, effect: better ? yours / Math.max(1e-6, promised) : (1 - yours) / Math.max(1e-6, 1 - promised) }); };
  if (fs.approached >= 5) add('agree', 'Agree when asked', fs.agreed / fs.approached, F.agree, fs.approached, pct, true);
  if (fs.screened >= 5) add('sf', 'Pass screening', 1 - fs.failed / fs.screened, 1 - F.screenFail, fs.screened, pct, true);
  if (F.approachPerMonth && fs.approached && M > 1) add('ask', 'People asked a month', fs.approached / M, F.approachPerMonth, fs.weeksWithAsk, r1, true);
  if (fs.enrolled >= 5) add('stay', 'Stay in after joining', 1 - fs.withdrew / fs.enrolled, 0.95, fs.enrolled, pct, true);
  const worst = [...out].sort((a, b) => a.effect - b.effect)[0];
  return { rows: out, worst: worst && worst.effect < 0.9 ? worst : null, fs };
}
function promiseChart(t, e, F) {
  const W = 720, H = 250, L = 40, R = 18, T = 16, B = 28;
  const s = D(t.start), end = D(t.enroll_end), now = today(), M = Math.max(1, monthsBetween(t.start, t.enroll_end));
  const last = new Date(Math.max(end, now, e.finish && e.finish !== Infinity ? Math.min(e.finish, addDays(end, 240)) : end));
  const top = Math.max(t.target, F.high, e.enrolled, 1) * 1.1;
  const x = d => L + (d - s) / (last - s) * (W - L - R), y = n => H - B - n / top * (H - T - B), xm = m => x(addDays(s, m * 30.4));
  const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%' });
  for (let k = 0; k <= 4; k++) { const n = Math.round(top / 1.1 * k / 4); g.append(svg('line', { x1: L, x2: W - R, y1: y(n), y2: y(n), stroke: '#eeeae1' }), svg('text', { x: L - 8, y: y(n) + 4, 'text-anchor': 'end', 'font-size': 11, fill: '#8a949d' }, n)); }
  for (let d = new Date(s.getFullYear(), s.getMonth() + 1, 1); d <= last; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    if (d.getMonth() % 2) continue;
    g.append(svg('text', { x: x(d), y: H - 8, 'text-anchor': 'middle', 'font-size': 11, fill: '#8a949d' }, d.toLocaleDateString('en-GB', { month: 'short' }) + (d.getMonth() === 0 ? " '" + String(d.getFullYear()).slice(2) : '')));
  }
  const ms = []; for (let m = 0; m <= Math.ceil(M); m += 0.5) ms.push(Math.min(m, M));
  g.append(svg('path', { d: ms.map((m, i) => `${i ? 'L' : 'M'}${xm(m)} ${y(rampCum(m, F.high, M))}`).join(' ') + ' ' + [...ms].reverse().map(m => `L${xm(m)} ${y(rampCum(m, F.low, M))}`).join(' ') + ' Z', fill: '#8a949d', opacity: 0.16 }),
    svg('path', { d: ms.map((m, i) => `${i ? 'L' : 'M'}${xm(m)} ${y(rampCum(m, F.realistic, M))}`).join(' '), fill: 'none', stroke: '#8a949d', 'stroke-width': 2, 'stroke-dasharray': '6 4' }),
    svg('line', { x1: L, x2: W - R, y1: y(t.target), y2: y(t.target), stroke: '#c9572c', 'stroke-dasharray': '3 4' }),
    svg('text', { x: W - R, y: y(t.target) - 6, 'text-anchor': 'end', 'font-size': 11, 'font-weight': 700, fill: '#c9572c' }, `promised ${t.target}`),
    svg('line', { x1: x(end), x2: x(end), y1: T, y2: H - B, stroke: '#8a949d', 'stroke-dasharray': '3 3' }));
  const weeks = [...t.log].sort((a, b) => a.week < b.week ? -1 : 1);
  let n = 0; const pts = [[x(s), y(0)]];
  for (const w of weeks) { n += w.enrolled; pts.push([x(addDays(D(w.week), 6)), y(n)]); }
  if (now >= s) pts.push([x(Math.min(now, last)), y(n)]);
  const col = e.state === 'bad' ? '#b4372c' : e.state === 'warn' ? '#b8700f' : '#0e6e68';
  g.append(svg('polyline', { points: pts.map(p => p.join(',')).join(' '), fill: 'none', stroke: col, 'stroke-width': 2.8, 'stroke-linejoin': 'round' }));
  let m2 = 0;
  for (const w of weeks) {
    m2 += w.enrolled; if (!w.enrolled && !w.failed) continue;
    const c = svg('circle', { class: 'hov', cx: x(addDays(D(w.week), 6)), cy: y(m2), r: 4, fill: '#fff', stroke: col, 'stroke-width': 2 });
    tip(c, [h('b', {}, 'Week of ' + fmtShort(w.week)), h('br'), `${w.approached != null ? w.approached + ' asked, ' + (w.agreed ?? w.screened) + ' agreed, ' : ''}${w.screened} screened, ${w.failed} did not qualify, ${w.enrolled} joined${w.withdrew ? ', ' + w.withdrew + ' withdrew' : ''}. ${m2} in all.`],
      w.reasons ? 'Screen-fail reasons: ' + Object.entries(w.reasons).map(([k, v]) => `${k} ${v}`).join(', ') : null);
    g.append(c);
  }
  if (e.finish && e.finish !== Infinity && t.status === 'Enrolling' && e.left > 0) g.append(svg('line', { x1: x(now), y1: y(n), x2: x(Math.min(e.finish, last)), y2: y(t.target), stroke: col, 'stroke-dasharray': '2 4', 'stroke-width': 2 }));
  if (now >= s && now <= last) g.append(svg('line', { x1: x(now), x2: x(now), y1: T, y2: H - B, stroke: '#1b2631', opacity: .25 }), svg('text', { x: x(now) + 4, y: T + 10, 'font-size': 11, fill: '#4e5b67' }, 'today'));
  return g;
}
function trackRecord() {                          // promises whose window has closed: kept, close, missed
  const done = S.site.trials.filter(t => t.status === 'Follow-up' || t.status === 'Closed' || D(t.enroll_end) < today());
  const res = done.map(t => { const e = enrollment(t); return { t, e, kept: e.enrolled >= t.target, close: e.enrolled >= t.target * 0.8 }; });
  return { n: res.length, kept: res.filter(x => x.kept).length, close: res.filter(x => !x.kept && x.close).length, res };
}
function learned() {                              // this site's own rates, from the last 12 months of logs on every trial
  const from = iso(addDays(today(), -365)), rows = S.site.trials.flatMap(t => t.log.filter(w => w.week >= from));
  const fs = funnelOf(rows);
  return { fs, agree: fs.approached >= 10 ? fs.agreed / fs.approached : null, screenFail: fs.screened >= 10 ? fs.failed / fs.screened : null,
    stay: fs.enrolled >= 10 ? 1 - fs.withdrew / fs.enrolled : null, reasons: Object.entries(fs.reasons).sort((a, b) => b[1] - a[1]) };
}
function learnCard() {
  const Lr = learned(), own = S.site.own, fs = Lr.fs;
  const row = (label, yours, n, guide, unit) => h('div', { class: 'cmp' }, h('span', { class: 'cl' }, label),
    h('span', { class: 'cb' }, h('i', { class: 'g', style: { width: pct(guide) } }), yours != null ? h('i', { class: 'y', style: { width: pct(yours) } }) : null),
    h('span', { class: 'cv' }, yours != null ? h('b', {}, pct(yours)) : h('span', { class: 'faint' }, 'too few logged'), h('span', { class: 'faint' }, ` vs guide ${pct(guide)}${n ? ` · ${n} ${unit}` : ''}`)));
  const can = Lr.agree != null || Lr.screenFail != null, maxR = Lr.reasons.length ? Lr.reasons[0][1] : 1;
  return h('div', { class: 'card', style: { marginTop: '18px' } }, h('div', { class: 'row' }, h('h2', { style: { flex: 1 } }, 'Learn from your own numbers'),
      own ? h('span', { class: 'chip good' }, `Your numbers in use since ${fmtShort(own.date)}`) : null),
    h('div', { class: 'hint', style: { marginBottom: '10px' } }, 'From the last 12 months of logs across every trial. The dark bar is yours, the pale one Throughline\'s starting guess. Using your numbers changes Recruitment Pool and Enrollment Analysis for this site and raises the confidence label.'),
    h('div', { class: 'grid g2', style: { gap: '24px', alignItems: 'start' } },
      h('div', {}, row('Agree when asked', Lr.agree, fs.approached, GUIDE.agree, 'asked'), row('Pass screening', Lr.screenFail == null ? null : 1 - Lr.screenFail, fs.screened, 1 - GUIDE.screenFail, 'screened'), row('Stay in after joining', Lr.stay, fs.enrolled, 0.95, 'joined'),
        h('div', { class: 'row', style: { marginTop: '12px', gap: '8px' } },
          can ? h('button', { class: 'btn ' + (own ? 'ghost' : 'primary') + ' small', onclick: () => { S.site.own = { agree: Lr.agree, agreeN: fs.approached, screenFail: Lr.screenFail, sfN: fs.screened, date: S.site.today }; save(); render(); toast('This site now uses its own numbers'); } }, own ? 'Update to the latest numbers' : 'Use my numbers for this site') : h('span', { class: 'faint' }, 'Log who was asked and who agreed to learn your own rates.'),
          own ? h('button', { class: 'btn ghost small', onclick: () => { delete S.site.own; save(); render(); } }, 'Go back to the guide values') : null)),
      h('div', {}, h('h3', { style: { marginBottom: '6px' } }, 'Why people did not qualify'), Lr.reasons.length ? Lr.reasons.slice(0, 7).map(([k, n]) => h('div', { class: 'obar' }, h('span', { class: 'ot', title: k }, k), h('span', { class: 'ob' }, h('span', { style: { width: pct(n / maxR) } })), h('b', {}, n)))
        : h('p', { class: 'muted' }, 'No reasons logged yet.'), Lr.reasons.length ? h('div', { class: 'hint', style: { marginTop: '6px' } }, `${Lr.reasons[0][0]} rules fail the most people here. On the next request, check those rules' pass rates on Recruitment Pool first.`) : null)));
}
const STAGES = [['ask', 'To ask'], ['asked', 'Asked'], ['agreed', 'Agreed'], ['screened', 'Screening'], ['enrolled', 'Joined']];
const STAGE_LOG = { asked: 'approached', agreed: 'agreed', screened: 'screened', enrolled: 'enrolled', failed: 'failed', withdrew: 'withdrew' };
function bumpLog(t, field, by, reason) {          // the pipeline writes into this week's log row
  const wk = iso(monday(today()));
  let w = t.log.find(x => x.week === wk);
  if (!w) { w = { week: wk, approached: 0, agreed: 0, screened: 0, failed: 0, enrolled: 0, withdrew: 0 }; t.log.push(w); }
  w[field] = Math.max(0, (w[field] || 0) + by);
  if (field === 'screened' && w.agreed != null && w.agreed < w.screened) w.agreed = w.screened;
  if (reason) { w.reasons = w.reasons || {}; w.reasons[reason] = Math.max(0, (w.reasons[reason] || 0) + by); }
}
function reasonKeys(t) { return t.criteria && t.criteria.length ? t.criteria.filter(c => !c.off).map(c => c.text.length > 70 ? c.text.slice(0, 68) + '…' : c.text).concat(['Other']) : [...new Set(Object.values(GUIDE.kindLabels))]; }
function pipeline(t) {
  const pools = (S.site.pools || []).filter(p => p.condition === t.condition), pool = pools.find(p => p.id === t.pool) || pools[0];
  if (!pool) return h('div', { class: 'card', style: { marginTop: '18px' } }, h('h2', {}, 'Candidate follow-through'), h('p', { class: 'muted' }, `No candidate list for ${t.condition.toLowerCase()} yet. Make or import one on Recruitment Pool.`));
  const fl = ((S.site.follow = S.site.follow || {})[t.id] = (S.site.follow || {})[t.id] || {});
  const ev = poolEval({ condition: t.condition, criteria: t.criteria || [] }, pool);
  const by = Object.fromEntries(pool.people.map(p => [p.id, p]));
  const cand = ev.cand.map(x => x.p.id), stageOf = id => (fl[id] && fl[id].stage) || 'ask';
  const cols = Object.fromEntries(STAGES.map(([k]) => [k, []])), ended = { declined: [], failed: [], withdrew: [] };
  for (const id of cand) { const st = stageOf(id); (cols[st] || ended[st] || cols.ask).push(id); }
  for (const id of Object.keys(fl)) if (!cand.includes(id) && by[id]) { const st = stageOf(id); (cols[st] || ended[st] || []).push(id); }
  const move = (id, stage, reason) => {
    const old = stageOf(id), seq = STAGES.map(s => s[0]);
    if (STAGE_LOG[stage] && seq.indexOf(stage) > seq.indexOf(old) || ['failed', 'withdrew'].includes(stage)) {   // walking forward logs each step passed
      const steps = seq.indexOf(stage) > 0 ? seq.slice(Math.max(1, seq.indexOf(old) + 1), seq.indexOf(stage) + 1) : [];
      for (const s2 of steps) bumpLog(t, STAGE_LOG[s2], 1);
      if (stage === 'failed') { if (old === 'agreed' || old === 'asked') bumpLog(t, 'screened', 1); bumpLog(t, 'failed', 1, reason); }
      if (stage === 'withdrew') bumpLog(t, 'withdrew', 1);
    }
    fl[id] = { stage, reason, date: S.site.today }; save(); render();
  };
  const open = id => {
    const p = by[id], st = stageOf(id), i = STAGES.findIndex(s => s[0] === st);
    const veil = h('div', { class: 'veil', onclick: e => { if (e.target === veil) veil.remove(); } }), go2 = (s2, r) => { veil.remove(); move(id, s2, r); };
    const rs = { v: reasonKeys(t)[0] };
    veil.append(h('div', { class: 'modal', style: { maxWidth: '520px' } }, h('h2', {}, p.name), h('p', { class: 'muted', style: { marginTop: '-6px' } }, `${p.age}, ${p.sex}${p.ecog != null ? ', ECOG ' + p.ecog : ''}; last seen ${fmt(p.last_seen || S.site.today)}. Now: ${(STAGES[i] || [0, st])[1].toLowerCase()}.`),
      h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
        i >= 0 && i < STAGES.length - 1 ? h('button', { class: 'btn primary', onclick: () => go2(STAGES[i + 1][0]) }, `${STAGES[i + 1][1]} →`) : null,
        st === 'asked' ? h('button', { class: 'btn', onclick: () => go2('declined') }, 'Said no') : null,
        st === 'enrolled' ? h('button', { class: 'btn', onclick: () => go2('withdrew') }, 'Withdrew') : null,
        st !== 'ask' ? h('button', { class: 'btn ghost', onclick: () => { delete fl[id]; save(); veil.remove(); render(); } }, 'Back to "to ask"') : null),
      ['screened', 'agreed'].includes(st) ? h('div', { class: 'row', style: { gap: '8px', marginTop: '12px' } }, h('span', {}, 'Did not qualify:'), h('select', { onchange: e => { rs.v = e.target.value; } }, reasonKeys(t).map(k => h('option', {}, k))), h('button', { class: 'btn', onclick: () => go2('failed', rs.v) }, 'Record')) : null,
      h('div', { class: 'hint', style: { marginTop: '10px' } }, 'Each step is added to this week\'s log. Names stay on this computer.')));
    document.body.append(veil);
  };
  const chip = id => h('button', { class: 'pchip', onclick: () => open(id), title: by[id] ? `${by[id].age} ${by[id].sex}` : '' }, by[id] ? by[id].name : id);
  return h('div', { class: 'card', style: { marginTop: '18px' } }, h('div', { class: 'row' }, h('h2', { style: { flex: 1 } }, `Candidate follow-through: ${t.name}`), h('span', { class: 'faint' }, `from the ${pool.name.toLowerCase()}`)),
    h('div', { class: 'hint', style: { marginBottom: '10px' } }, 'The people from your list who could fit, likeliest first. Click a name to move them along; each step goes into this week\'s log. Names stay on this computer.'),
    h('div', { class: 'pipe' }, STAGES.map(([k, l]) => h('div', { class: 'pcol' }, h('div', { class: 'ph' }, h('b', {}, cols[k].length), ' ', l), cols[k].slice(0, k === 'ask' ? 10 : 30).map(chip), k === 'ask' && cols[k].length > 10 ? h('div', { class: 'faint', style: { fontSize: '11px' } }, `+ ${cols[k].length - 10} more`) : null))),
    h('div', { class: 'row', style: { marginTop: '8px', gap: '14px', fontSize: '12.5px', color: 'var(--ink2)' } }, `Not going ahead: ${ended.declined.length} said no, ${ended.failed.length} did not qualify, ${ended.withdrew.length} withdrew.`,
      ended.failed.length ? h('span', { class: 'faint' }, Object.entries(ended.failed.reduce((m, id) => { const r = fl[id].reason || 'Other'; m[r] = (m[r] || 0) + 1; return m; }, {})).map(([k, n]) => `${k} ${n}`).join(' · ')) : null));
}
function monthlyReport(ts, TR) {
  const lines = [`${S.site.name}: research enrollment report, ${fmt(S.site.today)}`, ''];
  for (const t of ts) { const e = enrollment(t); lines.push(`${t.name} (${t.sponsor}, ${t.status}): ${e.enrolled} of ${t.target} enrolled${t.status === 'Enrolling' ? `; ${Math.round(e.expected)} expected by now; ${r1(e.pace * GUIDE.weeksPerMonth)} a month; ${e.label.toLowerCase()}` : ''}.`); }
  lines.push('', TR.n ? `Track record: kept ${TR.kept} of ${TR.n} enrollment promises${TR.close ? `; ${TR.close} more reached 80% or better` : ''}.` : 'Track record: no enrollment window has closed yet.');
  const Lr = learned(); if (Lr.agree != null || Lr.screenFail != null) lines.push(`Last 12 months: ${Lr.agree != null ? pct(Lr.agree) + ' agreed when asked; ' : ''}${Lr.screenFail != null ? pct(1 - Lr.screenFail) + ' passed screening' : ''}.`);
  return lines.join('\n');
}
function trackStop() {
  const order = ['Enrolling', 'Start-up', 'Follow-up', 'Closed'];
  const ts = [...S.site.trials].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
  const t = S.site.trials.find(x => x.id === S.trial) || ts[0];
  if (!t) return h('div', {}, head(5, 'Logging & Follow-Up'), h('div', { class: 'card' }, h('p', { class: 'muted' }, 'No trials yet. Record an answer on Enrollment Analysis; when the sponsor accepts, the trial appears here.')), next(5));
  S.trial = t.id;
  if (ensurePools()) save();
  const e = enrollment(t), F = forecastOf(t), dg = diagnose(t, e, F), TR = trackRecord();
  const enrolling = ts.filter(x => x.status === 'Enrolling'), behind = enrolling.filter(x => ['bad', 'warn'].includes(enrollment(x).state));
  const sitePlain = `${enrolling.length - behind.length} of ${plural(enrolling.length, 'enrolling trial')} ${enrolling.length - behind.length === 1 ? 'is' : 'are'} on pace${behind.length ? `; ${behind.map(x => `${x.name} is ${enrollment(x).label.toLowerCase()}`).join(', ')}` : ''}.${TR.n ? ` You have kept ${TR.kept} of ${plural(TR.n, 'promise')} whose window has closed.` : ''}`;
  const copy = async () => { const txt = monthlyReport(ts, TR); try { await navigator.clipboard.writeText(txt); } catch (er) { const ta = h('textarea', {}, txt); document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove(); } toast('Monthly report copied as text'); };
  const score = h('table', { class: 'score' }, h('tr', {}, ['Trial', 'Status', 'Promised', 'Enrolled', 'Expected now', 'A month', 'On pace?'].map((x, i) => h('th', { class: i > 1 && i < 6 ? 'r' : '' }, x))),
    ts.map(x => { const ex = enrollment(x); return h('tr', { class: x.id === t.id ? 'on' : '', style: { cursor: 'pointer' }, onclick: () => { S.trial = x.id; render(); } }, h('td', {}, h('b', {}, x.name), h('div', { class: 'faint' }, x.condition)), h('td', {}, x.status),
      h('td', { class: 'r' }, x.target), h('td', { class: 'r' }, ex.enrolled), h('td', { class: 'r' }, x.status === 'Enrolling' ? Math.round(ex.expected) : '–'), h('td', { class: 'r' }, x.status === 'Enrolling' ? r1(ex.pace * GUIDE.weeksPerMonth) : '–'),
      h('td', {}, h('span', { class: 'chip ' + ex.state }, ex.label))); }));
  const wk = iso(monday(today())), cur = t.log.find(w => w.week === wk);
  const form = Object.assign({ week: wk, approached: 0, agreed: 0, screened: 0, failed: 0, enrolled: 0, withdrew: 0, reasons: {} }, cur ? JSON.parse(JSON.stringify(cur)) : {});
  form.reasons = form.reasons || {};
  const logWeek = () => {
    const rsum = Object.values(form.reasons).reduce((a, b) => a + (+b || 0), 0);
    if (form.agreed > form.approached && form.approached) return toast('More agreed than were asked');
    if (form.failed > form.screened || form.enrolled > form.screened - form.failed) return toast('Joined plus did-not-qualify cannot be more than came in');
    if (rsum > form.failed) return toast('More reasons than people who did not qualify');
    const row = { week: form.week, approached: +form.approached, agreed: +form.agreed, screened: +form.screened, failed: +form.failed, enrolled: +form.enrolled, withdrew: +form.withdrew };
    const rs = Object.fromEntries(Object.entries(form.reasons).filter(([, n]) => +n > 0).map(([k, n]) => [k, +n])); if (Object.keys(rs).length) row.reasons = rs;
    const i = t.log.findIndex(w => w.week === form.week); if (i >= 0) t.log[i] = row; else t.log.push(row);
    save(); render(); toast(`${t.name}: week of ${fmtShort(form.week)} logged`);
  };
  const num = (k, l) => h('label', { class: 'field' }, l, h('input', { type: 'number', min: 0, value: form[k], oninput: ev => { form[k] = +ev.target.value; } }));
  const needed = Math.max(0, t.target - e.enrolled) / Math.max(0.25, (D(t.enroll_end) - today()) / (30.4 * 86400000));
  const late = e.finish && e.finish !== Infinity && e.finish > D(t.enroll_end);
  const expNow = rampCum(Math.max(0, monthsBetween(t.start, S.site.today)), F.realistic, F.months);
  const plain = t.status === 'Start-up' ? `${t.name} opens ${fmt(t.start)}. Nothing to log yet.` : t.status !== 'Enrolling' ? `${t.name} is in ${t.status.toLowerCase()}: ${e.enrolled} of the ${t.target} promised took part${e.enrolled >= t.target ? ', a promise kept' : ''}.`
    : `${F.assumed ? 'Promised' : 'Forecast'} ${r1(F.realistic / Math.max(0.5, F.months - 1))} a month, getting ${r1(e.pace * GUIDE.weeksPerMonth)}: ${e.enrolled >= expNow ? `${r1(e.enrolled - expNow)} ahead of the promise` : `${r1(expNow - e.enrolled)} behind the promise`}.${dg.worst && e.enrolled < expNow ? ` Mostly because of "${dg.worst.label.toLowerCase()}": ${dg.worst.fmtv(dg.worst.yours)} against ${dg.worst.fmtv(dg.worst.promised)} expected.` : ''}${late ? ` At this pace it finishes ${fmt(e.finish)}, after the window closes.` : ''}`;
  const pro = t.status === 'Enrolling' ? `${e.enrolled}/${t.target} randomised vs ${r1(expNow)} forecast (${F.assumed ? 'assumed linear from target' : 'Enrollment Analysis forecast ' + fmt(F.made)}); pace ${r1(e.pace * GUIDE.weeksPerMonth)}/mo vs ${r1(needed)}/mo required; screen-failure ${pct(e.sf)} (${e.failed}/${e.screened}).` : '';
  const staffPick = (role, key) => h('label', { class: 'field' }, role, h('select', { onchange: ev => { t[key] = ev.target.value; save(); render(); } }, staffBy(role).map(p => h('option', { value: p.id, selected: p.id === t[key] }, p.name))));
  return h('div', {}, head(5, 'Logging & Follow-Up', 'Each trial against its promise, the weekly log, candidate follow-through, and this site\'s own rates. Logged numbers feed Site Summary and the next estimate.'),
    say(sitePlain, `Enrolling ${enrolling.length}; behind ${behind.length}; closed windows ${TR.n} (kept ${TR.kept}, within 80% ${TR.close}).${S.site.own ? ` Site-specific rates in use: agree ${S.site.own.agree != null ? pct(S.site.own.agree) : 'guide'}, screen-fail ${S.site.own.screenFail != null ? pct(S.site.own.screenFail) : 'guide'}.` : ''}`, behind.length ? 'warn' : 'good'),
    h('div', { class: 'card' }, h('div', { class: 'row' }, h('h2', { style: { flex: 1 } }, 'Scorecard'), TR.n ? h('span', { class: 'chip ' + (TR.kept === TR.n ? 'good' : 'warn') }, `Kept ${TR.kept} of ${TR.n} promises`) : null, h('button', { class: 'btn small', onclick: copy }, 'Copy monthly report')),
      score, h('div', { class: 'hint', style: { margin: '14px 0 6px' } }, 'The same trials as lanes: the grey car is where the promise says you should be today, the bright car is where you are. Click a row or lane.'), lanes(ts, t.id)),
    h('div', { class: 'grid g-wide', style: { marginTop: '18px' } },
      h('div', { class: 'card' }, h('div', { class: 'row' }, h('h2', {}, t.name), h('span', { class: 'chip ' + e.state }, e.label), h('span', { style: { flex: 1 } }),
        h('select', { onchange: ev => { t.status = ev.target.value; save(); render(); } }, order.map(st => h('option', { selected: st === t.status }, st)))),
        h('div', { class: 'muted', style: { margin: '4px 0 12px' } }, `${t.title} · ${t.sponsor}`),
        say(plain, pro, e.state === 'plain' ? '' : e.state),
        t.status === 'Start-up' ? null : h('div', {}, h('h3', { style: { margin: '4px 0' } }, 'Promise against what happened'), promiseChart(t, e, F),
          h('div', { class: 'hint' }, `Grey dashed: the ${F.assumed ? 'promise, assumed linear from the target' : 'Enrollment Analysis forecast'}, with its range band. Coloured: what happened.`),
          dg.rows.length ? h('div', { style: { marginTop: '12px' } }, dg.rows.map(x => h('div', { class: 'cmp' + (dg.worst === x ? ' worst' : '') }, h('span', { class: 'cl' }, x.label),
            h('span', { class: 'cb' }, h('i', { class: 'g', style: { width: pct(Math.min(1, x.promised / Math.max(x.promised, x.yours, 1e-6))) } }), h('i', { class: 'y', style: { width: pct(Math.min(1, x.yours / Math.max(x.promised, x.yours, 1e-6))) } })),
            h('span', { class: 'cv' }, h('b', {}, x.fmtv(x.yours)), h('span', { class: 'faint' }, ` vs ${x.fmtv(x.promised)} expected`))))) : null)),
      h('div', {}, h('div', { class: 'card' }, h('h3', {}, 'This week at ' + t.name),
        h('div', { class: 'form-row' }, h('label', { class: 'field' }, 'Week of', h('input', { type: 'date', value: form.week, onchange: ev => { form.week = iso(monday(D(ev.target.value))); } }))),
        h('div', { class: 'logfun' }, num('approached', 'Asked'), num('agreed', 'Agreed'), num('screened', 'Came in'), num('failed', 'Did not qualify'), num('enrolled', 'Joined'), num('withdrew', 'Withdrew')),
        h('details', { style: { marginTop: '8px' }, open: Object.keys(form.reasons).length > 0 }, h('summary', { class: 'faint', style: { cursor: 'pointer', fontSize: '12.5px' } }, 'Why they did not qualify'),
          h('div', { class: 'reasons' }, reasonKeys(t).map(k => h('label', {}, h('span', { title: k }, k), h('input', { type: 'number', min: 0, value: form.reasons[k] || 0, oninput: ev => { form.reasons[k] = +ev.target.value; } }))))),
        h('div', { class: 'row', style: { marginTop: '12px' } }, h('button', { class: 'btn primary', onclick: logWeek }, cur ? 'Update the week' : 'Log the week')),
        h('div', { class: 'hint', style: { marginTop: '8px' } }, 'Asked = approached about the trial; came in = signed consent and started screening. Logging a week again replaces it. Moving people along the follow-through below fills this in for you.')),
        h('div', { class: 'card', style: { marginTop: '14px' } }, h('h3', {}, 'Who runs it'), h('div', { class: 'form-row' }, staffPick('Coordinator', 'coordinator'), staffPick('Investigator', 'investigator'))))),
    t.status === 'Enrolling' || t.status === 'Start-up' ? pipeline(t) : null,
    learnCard(),
    next(5));
}

// ---------- before the road: set up your site ----------
const daysOf = p => p && p.days && p.days.length ? p.days : SETUP.days.slice(0, 5);
const shared = (a, b) => daysOf(a).filter(d => daysOf(b).includes(d));
const holders = cert => S.site.staff.filter(p => (p.certs || []).includes(cert));
function gapsOf(r) {                              // what a request needs that the site lacks ('thin' = only one person holds it)
  const need = r.needs || {}, out = [];
  for (const c of need.certs || []) {
    const hs = holders(c);
    if (!hs.length) out.push({ kind: 'cert', name: c, t: `nobody is certified for ${c}`, fix: 'train someone or arrange cover before it opens' });
    else if (hs.length === 1) out.push({ kind: 'thin', name: c, t: `only ${first(hs[0].name)} holds ${c}`, fix: 'one absence would stop those visits' });
  }
  for (const f of need.facilities || []) if (!((S.site.facilities || {})[f] > 0)) out.push({ kind: 'facility', name: f, t: `the site has no ${f.replace(/^[A-Z](?=[a-z])/, x => x.toLowerCase())}`, fix: 'borrow, buy, or send that work out' });
  return out;
}
function notices() {                              // things about the site's shape worth knowing before a sponsor asks
  const s = S.site, out = [];
  if (!staffBy('Coordinator').length) out.push({ c: '#b4372c', t: 'No coordinator yet', s: 'Every trial needs one. Add a person with the Coordinator role.' });
  if (!staffBy('Investigator').length) out.push({ c: '#b4372c', t: 'No investigator yet', s: 'Every trial needs one. Add a person with the Investigator role.' });
  for (const t of s.trials.filter(t => t.status !== 'Closed')) {
    const c = s.staff.find(p => p.id === t.coordinator), i = s.staff.find(p => p.id === t.investigator);
    if (c && i && !shared(c, i).length) out.push({ c: '#b4372c', t: `${t.name}: ${first(c.name)} and ${first(i.name)} are never in on the same day`, s: `${first(c.name)} works ${daysOf(c).join(' ')}, ${first(i.name)} ${daysOf(i).join(' ')}. Visits need both.`, go: () => go(5, t.id) });
  }
  for (const r of s.requests.filter(r => !r.decision)) for (const g of gapsOf(r))
    out.push({ c: g.kind === 'thin' ? '#b8700f' : '#b4372c', t: `${r.name}: ${g.t}`, s: g.fix[0].toUpperCase() + g.fix.slice(1) + '.', go: () => go(1, r.id) });
  for (const p of s.staff.filter(p => !(p.certs || []).includes('GCP'))) out.push({ c: '#b8700f', t: `${p.name} has no GCP training on record`, s: 'Good Clinical Practice training is needed before working on any trial.' });
  return out;
}
function dayBoxes(p, onToggle) {
  return h('div', { class: 'days' }, SETUP.days.map(d => h('span', { class: 'day' + (daysOf(p).includes(d) ? ' on' : '') + (onToggle ? ' click' : ''), title: d, onclick: onToggle ? () => onToggle(d) : null }, d.slice(0, 2))));
}
function setupStop() {
  const s = S.site;
  s.facilities = s.facilities || Object.fromEntries(SETUP.facilities.map(f => [f, 0]));
  s.population = s.population || {};
  const redo = () => { save(); render(); };
  const txt = (label, key, style) => h('label', { class: 'field', style }, label, h('input', { type: 'text', value: s[key] || '', oninput: e => { s[key] = e.target.value; save(); if (key === 'name') shell(); } }));
  const coords = staffBy('Coordinator'), pis = staffBy('Investigator');
  const hrs = rs => r1(rs.reduce((a, p) => a + available(p), 0));
  const both = SETUP.days.filter(d => coords.some(p => daysOf(p).includes(d)) && pis.some(p => daysOf(p).includes(d)));
  const certCount = SETUP.certs.filter(c => holders(c).length).length, facHave = SETUP.facilities.filter(f => s.facilities[f] > 0);
  const found = notices();

  const personRow = p => {
    const busy = s.trials.filter(t => t.status !== 'Closed' && (t.coordinator === p.id || t.investigator === p.id));
    return h('div', { class: 'prow' },
      h('div', {}, h('input', { type: 'text', value: p.name, class: 'pname', oninput: e => { p.name = e.target.value; save(); } }),
        h('select', { class: 'prole', onchange: e => { p.role = e.target.value; redo(); } }, SETUP.roles.map(r => h('option', { selected: r === p.role }, r)))),
      dayBoxes(p, d => { const ds = new Set(daysOf(p)); ds.has(d) ? ds.delete(d) : ds.add(d); p.days = SETUP.days.filter(x => ds.has(x)); redo(); }),
      h('div', { class: 'phours' },
        h('label', {}, h('input', { type: 'number', min: 0, step: 0.5, value: p.hours, onchange: e => { p.hours = +e.target.value; redo(); } }), ' h/wk'),
        h('label', {}, h('input', { type: 'number', min: 0, max: 100, step: 5, value: Math.round(p.research_share * 100), onchange: e => { p.research_share = Math.max(0, Math.min(100, +e.target.value)) / 100; redo(); } }), ' % research'),
        h('div', { class: 'faint' }, `= ${r1(available(p))} research h`)),
      h('div', { class: 'certs' }, SETUP.certs.map(c => h('span', { class: 'cert' + ((p.certs || []).includes(c) ? ' on' : ''), title: SETUP.certHelp[c],
        onclick: () => { const cs = p.certs || []; p.certs = cs.includes(c) ? cs.filter(x => x !== c) : [...cs, c]; redo(); } }, c))),
      h('button', { class: 'btn ghost small', title: busy.length ? `Runs ${busy.map(t => t.name).join(', ')}: reassign first` : 'Remove', disabled: busy.length ? true : null,
        onclick: () => { s.staff = s.staff.filter(x => x !== p); redo(); } }, '×'));
  };
  const coverRow = h('div', { class: 'prow cover' }, h('div', { class: 'faint' }, 'Coordinator and investigator both in'),
    h('div', { class: 'days' }, SETUP.days.map(d => h('span', { class: 'day ' + (both.includes(d) ? 'both' : 'none'), title: both.includes(d) ? `${d}: visits can happen` : `${d}: no visit can happen` }, d.slice(0, 2)))), h('span'), h('span'), h('span'));
  const tile = f => h('div', { class: 'tile' + (s.facilities[f] > 0 ? '' : ' off') },
    h('div', { class: 'tn' }, f), h('div', { class: 'tv' }, s.facilities[f] > 0 ? s.facilities[f] : 'none'),
    h('div', { class: 'row', style: { gap: '4px', justifyContent: 'center' } },
      h('button', { class: 'btn small', onclick: () => { s.facilities[f] = Math.max(0, (s.facilities[f] || 0) - 1); redo(); } }, '−'),
      h('button', { class: 'btn small', onclick: () => { s.facilities[f] = (s.facilities[f] || 0) + 1; redo(); } }, '+')));
  const popRows = Object.entries(s.population).map(([c, n]) => h('div', { class: 'row', style: { gap: '8px', marginBottom: '6px' } },
    h('input', { type: 'text', value: c, style: { flex: 1 }, onchange: e => { const v = e.target.value.trim(); if (!v || v === c) return; const o = {}; for (const [k, x] of Object.entries(s.population)) o[k === c ? v : k] = x; s.population = o; redo(); } }),
    h('input', { type: 'number', min: 0, step: 10, value: n, style: { width: '90px' }, onchange: e => { s.population[c] = +e.target.value; redo(); } }), h('span', { class: 'faint' }, 'a year'),
    h('button', { class: 'btn ghost small', onclick: () => { delete s.population[c]; redo(); } }, '×')));

  return h('div', {}, head(-1, 'Set up your site', 'The site, its staff (days, hours, training) and equipment. Every stop reads from here.'),
    say(`${plural(s.staff.length, 'person')}: ${plural(coords.length, 'coordinator')} with about ${hrs(coords)} research hours a week, ${plural(pis.length, 'investigator')} with ${hrs(pis)}. ${both.length ? `Coordinator and investigator are both in on ${both.length} day${both.length === 1 ? '' : 's'} a week (${both.join(', ')})${both.length < SETUP.days.length - 1 ? ', so visits can only happen then' : ''}.` : 'Coordinator and investigator are never in on the same day, so no visit can happen.'}`,
      `Research capacity ${hrs(s.staff)} h/wk across ${s.staff.length} staff (CRC ${hrs(coords)}, PI ${hrs(pis)}); CRC+PI coverage ${both.length}/${SETUP.days.length} days; certifications on record ${certCount}/${SETUP.certs.length}; facilities ${facHave.length}/${SETUP.facilities.length}.`,
      both.length ? (found.some(x => x.c === '#b4372c') ? 'warn' : 'good') : 'bad'),
    h('div', { class: 'grid g-wide' },
      h('div', { class: 'card' }, h('h2', {}, 'Who you are'),
        h('div', { class: 'form-row', style: { marginTop: '10px' } }, txt('Name', 'name', { flex: 2 }), txt('Short name', 'short', { flex: 1 })),
        h('div', { class: 'form-row', style: { marginTop: '10px' } },
          h('label', { class: 'field' }, 'Kind of site', h('select', { onchange: e => { s.kind = e.target.value; save(); shell(); } }, [...new Set([...SETUP.kinds, s.kind].filter(Boolean))].map(k => h('option', { selected: k === s.kind }, k)))),
          txt('Where', 'place', { flex: 1 })),
        h('label', { class: 'field', style: { marginTop: '10px' } }, 'In a sentence or two', h('textarea', { rows: 3, oninput: e => { s.story = e.target.value; save(); } }, s.story || ''))),
      h('div', { class: 'card' }, h('h2', {}, 'What Throughline notices'), h('div', { class: 'hint', style: { marginBottom: '8px' } }, 'Read from the team, days, training and equipment below.'),
        found.length ? found.map(x => h('div', { class: 'sign', onclick: x.go || null }, signIcon(x.c, x.c === '#b4372c' ? 'octagon' : 'diamond'), h('div', {}, h('div', { class: 't' }, x.t), h('div', { class: 's' }, x.s))))
          : h('p', { class: 'muted' }, 'Nothing stands out.'))),
    h('div', { class: 'card', style: { marginTop: '18px' } }, h('div', { class: 'row' }, h('h2', {}, 'Your team'), h('span', { style: { flex: 1 } }),
      h('button', { class: 'btn small', onclick: () => { s.staff.push({ id: 's' + Date.now().toString(36), name: 'New person', role: 'Coordinator', hours: 37.5, research_share: 1, days: SETUP.days.slice(0, 5), certs: ['GCP'] }); redo(); } }, '+ Add a person')),
      h('div', { class: 'hint', style: { margin: '4px 0 10px' } }, 'Click a day to switch it; click a training to grant or remove it. Hover a training for what it means.'),
      h('div', { class: 'prow head' }, h('span', {}, 'Person'), h('span', {}, 'Days on research'), h('span', {}, 'Hours'), h('span', {}, 'Trained for'), h('span')),
      s.staff.map(personRow), coverRow),
    h('div', { class: 'grid g2', style: { marginTop: '18px', alignItems: 'start' } },
      h('div', { class: 'card' }, h('h2', {}, 'Rooms and equipment'), h('div', { class: 'hint', style: { margin: '4px 0 10px' } }, 'Grey tiles are things the site does not have.'),
        h('div', { class: 'tiles' }, SETUP.facilities.map(tile))),
      h('div', { class: 'card' }, h('h2', {}, 'Your patients'), h('div', { class: 'hint', style: { margin: '4px 0 10px' } }, 'People the site sees in a year with each condition: from clinic lists or the records team.'),
        popRows, h('button', { class: 'btn small', onclick: () => { let k = 'New condition', i = 2; while (s.population[k] != null) k = 'New condition ' + i++; s.population[k] = 100; redo(); } }, '+ Add a condition'),
        Object.keys(s.population).length ? bubbles(s.population) : null)),
    h('div', { class: 'next' }, h('button', { class: 'btn ghost', onclick: siteSwitcher }, '← Choose another site'),
      h('div', { class: 'row' }, h('span', { class: 'faint' }, 'Saved as you go.'),
        h('button', { class: 'btn go', onclick: () => { s.setup_done = true; save(); go(0); } }, 'Your site today →'))));
}
const blankSite = () => ({ name: 'New research site', short: 'New site', kind: SETUP.kinds[0], place: '', story: '', today: iso(new Date()), setup_done: false,
  staff: [{ id: 's1', name: 'Coordinator', role: 'Coordinator', hours: 37.5, research_share: 1, days: SETUP.days.slice(0, 5), certs: ['GCP', 'Consent'] },
    { id: 's2', name: 'Dr. Investigator', role: 'Investigator', hours: 40, research_share: 0.2, days: ['Tue', 'Thu'], certs: ['GCP', 'Consent'] }],
  facilities: Object.fromEntries(SETUP.facilities.map(f => [f, 0])), population: {}, trials: [], requests: [] });
async function newSite(generated, mode) {
  const res = await api('/api/sites/new', generated ? GEN.site(iso(new Date()), mode) : blankSite());
  S.scenarios = await api('/api/scenarios');
  await loadSite(res.id);
  toast(generated ? 'A generated site: everything is invented. Look it over and change anything.' : 'A new site: fill in what you know.');
}

function needsRow(r) {
  const need = r.needs || {}, certs = need.certs || [], facs = need.facilities || [];
  if (!certs.length && !facs.length) return null;
  const chip = (cls, text, tipMain) => { const e = h('span', { class: 'chip ' + cls }, text); tip(e, tipMain); return e; };
  return h('div', { style: { margin: '12px 0 4px' } }, h('h3', { style: { marginBottom: '6px' } }, 'What it needs'), h('div', { class: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
    certs.map(c => { const hs = holders(c); return chip(hs.length > 1 ? 'good' : hs.length ? 'warn' : 'bad', `${hs.length ? '✓' : '✗'} ${c}`, [h('b', {}, c), h('br'), hs.length ? `Held by ${hs.map(p => first(p.name)).join(', ')}.` : 'Nobody at the site holds this.', h('br'), SETUP.certHelp[c] || '']); }),
    facs.map(f => { const n = (S.site.facilities || {})[f] || 0; return chip(n ? 'good' : 'bad', `${n ? '✓' : '✗'} ${f}`, [h('b', {}, f), h('br'), n ? `The site has ${n}.` : 'The site has none.']); })));
}

// ---------- what each demo site shows, and where the numbers come from ----------
const DEMO = {
  harbourview: ['A team at its limit. Work & Scheduling shows the new trial\'s tasks with no one free; Enrollment Analysis shows which hours or hire would change the answer.', 3],
  millbrook: ['Plenty of patients, one investigator morning a week. Enrollment Analysis: try "Dr Whitcombe is in on Mon too" and watch the estimate.', 4],
  northgate: ['Enough staff, too few patients. Recruitment Pool shows where the asthma patients drop out; Logging & Follow-Up shows the stalled COPD trial.', 2],
};
function demoCard() {
  const d = DEMO[S.site.id] || (S.site.demo ? [S.site.demo, -1] : null);
  if (!d) return null;
  return h('div', { class: 'demo-line' }, h('b', {}, 'This demo site: '), d[0], ' ', h('button', { class: 'btn small', onclick: () => go(d[1]) }, `${d[1] < 0 ? 'Site setup' : STOPS[d[1]][0]} →`));
}
function aboutNumbers() {
  const veil = h('div', { class: 'veil', onclick: e => { if (e.target === veil) veil.remove(); } });
  const own = S.site.own, row = (what, val, used, note) => h('tr', {}, h('td', {}, what), h('td', { class: 'num' }, val), h('td', {}, used), h('td', { class: 'faint' }, note || ''));
  const table = (title, rows) => [h('h3', { style: { margin: '14px 0 6px' } }, title), h('table', { class: 'about' }, h('tr', {}, ['Starting value', 'Value', 'Used on', ''].map(x => h('th', {}, x))), rows)];
  veil.append(h('div', { class: 'modal', style: { maxWidth: '820px', maxHeight: '86vh', overflow: 'auto' } }, h('h2', {}, 'About the numbers'),
    h('p', { class: 'muted', style: { marginTop: '-6px' } }, 'Throughline starts from these values. They are rules of thumb for a demonstration, not drawn from a dataset. Every one can be replaced: by a count on Recruitment Pool, by task efficiency on Work & Scheduling, or by the site\'s own logged rates on Logging & Follow-Up.'),
    table('People and rates', [
      row('Agree when asked', pct(GUIDE.agree), 'Recruitment Pool, Enrollment Analysis', own ? `This site uses its own: ${pct(own.agree)}` : ''),
      row('Pass screening', pct(1 - GUIDE.screenFail), 'Recruitment Pool, Enrollment Analysis, Work & Scheduling (screenings a week)', own ? `This site uses its own: ${pct(1 - own.screenFail)}` : ''),
      row('Stay in after joining', '95%', 'Logging & Follow-Up'),
      row('Share of patients taken by each rival trial in the same condition', pct(GUIDE.competingShare), 'Recruitment Pool, Enrollment Analysis'),
      row('Pass rate by kind of rule', Object.entries(GUIDE.kindRates).map(([k, v]) => `${GUIDE.kindLabels[k]} ${pct(v)}`).join(' · '), 'Recruitment Pool', 'used when no count, slider or list gives one'),
    ]),
    table('Time', [
      row('The 85% line', pct(GUIDE.targetLoad), 'Site Summary, Work & Scheduling', 'the planner fills to it before going past'),
      row('Planner slot', `${SLOT} min`, 'Work & Scheduling'),
      row('Screening a person', `${GUIDE.screeningHours} h`, 'Work & Scheduling'),
      row('Trial admin, per trial a week', Object.entries(GUIDE.adminHours).filter(([, v]) => v).map(([k, v]) => `${k} ${v} h`).join(', '), 'Work & Scheduling'),
      row('Investigator oversight, per trial a week', `${GUIDE.piAdminHours} h`, 'Work & Scheduling'),
      row('Nurse share of visit time', pct(GUIDE.nurseShare), 'Work & Scheduling', 'when the site has a research nurse'),
      row('Regulatory start-up spread over', `${GUIDE.startupWeeks} weeks`, 'Work & Scheduling'),
      ...Object.values(TASKS).filter(T => T.min).map(T => row(T.label, `${T.min} min`, 'Work & Scheduling', `range ×${T.spread[0]}–×${T.spread[1]} by task efficiency`)),
      row('Visit and investigator time', 'from the request', 'Work & Scheduling', 'coordinator and investigator hours a visit, as entered on Requests'),
    ]),
    table('Answers', [
      row('Offer a lower number when the estimate is at least', `${pct(GUIDE.goLower)} of the ask`, 'Enrollment Analysis', 'below it: negotiate or decline'),
      row('Confidence "firm"', '≥ 60% of inputs counted, range under 2.5×', 'Enrollment Analysis'),
      row('Confidence "rough"', '< 30% counted, or range over 4×', 'Enrollment Analysis'),
      row('Ramp-up', 'half rate for 2 months', 'Enrollment Analysis, Logging & Follow-Up'),
      row('Rate source, in order', 'your count › your slider › list › estimate › guide', 'Recruitment Pool'),
    ]),
    h('div', { class: 'row', style: { marginTop: '14px', justifyContent: 'flex-end' } }, h('button', { class: 'btn primary', onclick: () => veil.remove() }, 'Close'))));
  document.body.append(veil);
}

// ---------- requests: entering one by hand, and simulated ones to choose from ----------
function parseCriteria(text, old = [], condition = '') {          // one rule per line; "Inclusion"/"Exclusion" headings switch the mode; bullets and numbers stripped
  let excl = false;
  const out = [];
  for (const raw of text.split(/\n+/)) {
    const line = raw.trim();
    if (/^(key\s+)?inclusion( criteria)?:?$/i.test(line)) { excl = false; continue; }
    if (/^(key\s+)?exclusion( criteria)?:?$/i.test(line)) { excl = true; continue; }
    const t = line.replace(/^([-*•·]|\(?\d+[.)]|\(?[a-z][.)])\s*/i, '').trim();
    if (t.length < 4) continue;
    const prev = old.find(c => c.text === t);
    const cond = condition && t.toLowerCase().includes(condition.toLowerCase().replace(/s$/, ''));
    const o = prev ? { ...prev } : { text: t, kind: cond && !excl ? 'diagnosis' : guessKind(t) };
    if (excl) o.excl = true; else delete o.excl;                  // the heading it sits under decides
    out.push(o);
  }
  return out;
}
const critText = cs => {
  const inc = cs.filter(c => !c.excl), exc = cs.filter(c => c.excl);
  return exc.length ? ['Inclusion', ...inc.map(c => c.text), '', 'Exclusion', ...exc.map(c => c.text)].join('\n') : inc.map(c => c.text).join('\n');
};
function blankRequest() {
  const conds = Object.keys(S.site.population || {});
  return { name: '', title: '', sponsor: '', cro: '', phase: '3', condition: conds[0] || '', ask: 10, months: 12, start: iso(addDays(today(), 90)), due: iso(addDays(today(), 14)), received: S.site.today,
    visits_per_month: 1, coord_hours_per_visit: 3.5, pi_hours_per_visit: 0.75, treatment_months: 12, startup_hours: 80, criteria: [], needs: { certs: ['GCP', 'Consent'], facilities: [] }, source: 'entered' };
}
function quickLook(r) {                           // a rough answer for a request not yet saved: same model, nothing stored
  const d = { ...r, criteria: r.criteria.map(c => ({ ...c })) };
  d.coordinator = d.coordinator || bestStaff('Coordinator');
  if (!d.investigator) { const c = S.site.staff.find(p => p.id === d.coordinator), rows = staffBy('Investigator'); rows.sort((a, b) => c ? shared(c, b).length - shared(c, a).length : 0); d.investigator = rows[0] && rows[0].id; }
  const f = feasibility(d);
  return { f, v: verdictOf(d, f) };
}
function requestForm() {
  const orig = S.site.requests.find(x => x.id === S.editReq);
  if (!S.draft || S.draft.for !== S.editReq) {     // the draft lives until saved or cancelled, so reading can re-draw the form
    const d0 = orig ? JSON.parse(JSON.stringify(orig)) : blankRequest();
    S.draft = { for: S.editReq, d: d0, crit: critText(d0.criteria || []), newCond: { name: '', year: 0 }, known: Object.fromEntries((d0.criteria || []).map(c => [c.text, c])), rf: {}, pasted: '', needsRead: [] };
  }
  const D0 = S.draft, d = D0.d, newCond = D0.newCond, known = D0.known, rf = D0.rf;
  d.needs = d.needs || { certs: [], facilities: [] };
  const conds = Object.keys(S.site.population || {});
  const preview = h('div', { class: 'card sticky' });
  const refresh = () => {
    d.criteria = parseCriteria(D0.crit, Object.values(known), d.condition);
    for (const c of d.criteria) known[c.text] = c;
    const ok = d.condition && d.ask > 0 && d.months > 0;
    const q = ok && (S.site.population[d.condition] || newCond.year) ? (() => { const keep = S.site.population[d.condition]; if (keep == null) S.site.population[d.condition] = newCond.year; const x = quickLook(d); if (keep == null) delete S.site.population[d.condition]; return x; })() : null;
    preview.replaceChildren(h('h3', {}, 'As it stands'),
      h('div', { class: 'grid g2', style: { gap: '8px', margin: '10px 0' } }, [['people', d.ask || '–', 'patients asked'], ['clock', d.months || '–', 'months to enroll'], ['visit', d.visits_per_month || '–', 'visits a month'], ['hours', d.coord_hours_per_visit || '–', 'coordinator h a visit']]
        .map(([k, v, l]) => h('div', { class: 'fact small' }, factIcon(k), h('div', { class: 'v' }, v), h('div', { class: 'l' }, l)))),
      q ? say(q.f.realistic >= d.ask ? `First estimate: ${q.f.realistic} of the ${d.ask} asked; patients allow about ${Math.round(q.f.byPatients)}.` : `First estimate: ${q.f.realistic} against ${d.ask} asked, limited by ${q.f.limit === 'planner' ? 'the team\'s week' : 'the patients who fit'}.`,
        `Patient-limited ${r1(q.f.byPatients)}; planner-limited ${q.f.byPlan === Infinity ? 'n/a' : q.f.byPlan}; ${q.v.v}. Pass rates by kind of rule until set on Recruitment Pool.`, q.v.state === 'good' ? 'good' : q.v.state === 'warn' ? 'warn' : 'bad')
        : h('p', { class: 'muted' }, 'Fill in the condition, how many patients and over how long, and a first answer appears here.'),
      h('div', { class: 'row', style: { margin: '12px 0 6px', gap: '6px' } }, h('h3', {}, plural(d.criteria.length, 'rule')), (n => n ? [h('span', { class: 'chip warn' }, `${n} to check`),
        h('button', { class: 'btn small ghost', onclick: () => { d.criteria.forEach(c => { c.checked = true; }); refresh(); } }, 'All look right')] : null)(d.criteria.filter(c => c.read && !c.checked).length)),
      d.criteria.length ? h('div', { class: 'rules-read' }, d.criteria.map(c => h('div', { class: 'rr' + (c.read && !c.checked ? ' tocheck' : '') },
        h('div', { class: 'row', style: { gap: '5px' } },
          h('button', { class: 'chip ' + (c.excl ? 'warn' : 'plain'), title: 'Click to switch between requires and excludes', onclick: () => { c.excl = !c.excl; c.checked = true; D0.crit = critText(d.criteria); render(); } }, c.excl ? 'excludes' : 'requires'),
          h('select', { class: 'kindsel', title: 'What kind of rule', onchange: e => { c.kind = e.target.value; c.checked = true; refresh(); } }, Object.keys(GUIDE.kindRates).map(k => h('option', { value: k, selected: k === c.kind }, GUIDE.kindLabels[k] || k))),
          h('span', { style: { flex: 1 } }), c.read ? h('button', { class: 'tick' + (c.checked ? ' on' : ''), title: c.checked ? 'Checked' : 'Mark as checked', onclick: () => { c.checked = !c.checked; refresh(); } }, '✓') : null),
        h('div', { class: 'rr-text' }, c.text),
        c.limits && c.limits.length ? h('div', { class: 'row', style: { gap: '4px', flexWrap: 'wrap' } }, c.limits.map(l => h('span', { class: 'lim' }, l))) : null)))
        : h('p', { class: 'muted' }, 'Paste the criteria, or read a questionnaire above, and each rule shows here with its kind, for you to check.'));
  };
  const mark = key => ({ class: 'field' + (rf[key] ? ' read' : ''), title: rf[key] ? 'Read from: "' + rf[key] + '". Change it if it is wrong.' : null });
  const seen = (key, e) => { delete rf[key]; e.target.closest('label').classList.remove('read'); };
  const num = (label, key, step = 'any', help) => h('label', mark(key), label, h('input', { type: 'number', min: 0, step, value: d[key], oninput: e => { d[key] = e.target.value === '' ? '' : +e.target.value; seen(key, e); refresh(); } }), help ? h('span', { class: 'faint' }, help) : null);
  const txt = (label, key, ph, style) => h('label', { ...mark(key), style }, label, h('input', { type: 'text', value: d[key] || '', placeholder: ph || '', oninput: e => { d[key] = e.target.value; seen(key, e); refresh(); } }));
  const date = (label, key) => h('label', mark(key), label, h('input', { type: 'date', value: d[key] || '', onchange: e => { d[key] = e.target.value; seen(key, e); } }));
  const toggles = (list, arr) => h('div', { class: 'certs' }, list.map(c => h('span', { class: 'cert' + (arr.includes(c) ? ' on' : ''), title: SETUP.certHelp[c] || '', onclick: e => { arr.includes(c) ? arr.splice(arr.indexOf(c), 1) : arr.push(c); e.target.classList.toggle('on'); } }, c)));
  const condBox = h('div', { class: 'form-row', style: { display: conds.includes(d.condition) || !d.condition && conds.length ? 'none' : 'flex', marginTop: '8px' } },
    h('label', { class: 'field', style: { flex: 1 } }, 'New condition', h('input', { type: 'text', value: conds.includes(d.condition) ? '' : d.condition, oninput: e => { newCond.name = d.condition = e.target.value.trim(); refresh(); } })),
    h('label', { class: 'field' }, 'Patients the site sees a year', h('input', { type: 'number', min: 0, step: 10, oninput: e => { newCond.year = +e.target.value; refresh(); } })));
  const condSel = h('select', { onchange: e => { delete rf.condition; e.target.closest('label').classList.remove('read'); const v = e.target.value; condBox.style.display = v === '__new' ? 'flex' : 'none'; d.condition = v === '__new' ? newCond.name : v; refresh(); } },
    conds.map(c => h('option', { value: c, selected: c === d.condition }, `${c} (${S.site.population[c].toLocaleString()} a year)`)), h('option', { value: '__new', selected: !conds.includes(d.condition) && !!d.condition || !conds.length }, 'Another condition…'));
  const submit = () => {
    if (!String(d.name).trim()) return toast('Give the study a short name');
    if (!d.condition) return toast('Which condition is it for?');
    if (!(d.ask > 0 && d.months > 0)) return toast('How many patients, over how many months?');
    if (!conds.includes(d.condition)) S.site.population[d.condition] = newCond.year || 0;
    d.criteria = parseCriteria(D0.crit, Object.values(known), d.condition);
    d.sponsor = String(d.sponsor || '').trim() || 'Unnamed sponsor';
    d.title = d.title || d.name;
    if (orig) Object.assign(orig, d); else { d.id = 'r' + Date.now().toString(36); S.site.requests.unshift(d); }
    S.request = orig ? orig.id : d.id; S.editReq = null; S.draft = null; save(); render(); toast(orig ? 'Request updated' : 'Request added');
  };
  refresh();
  const sec = (title, hint, ...kids) => h('div', { class: 'card', style: { marginBottom: '14px' } }, h('h2', {}, title), hint ? h('div', { class: 'hint', style: { margin: '2px 0 10px' } }, hint) : null, ...kids);
  return h('div', {}, head(1, orig ? 'Edit ' + orig.name : 'Enter a request', 'Copy the answers from the sponsor\'s feasibility questionnaire or synopsis. Only the starred fields are needed; a first answer builds on the right as you type.'),
    h('div', { class: 'grid', style: { gridTemplateColumns: 'minmax(0,1fr) 360px', alignItems: 'start' } },
      h('div', {},
        pasteCard(D0, conds, d, rf, known),
        sec('The study', null,
          h('div', { class: 'form-row' }, txt('Short name *', 'name', 'e.g. NORTHSTAR-L', { flex: 1 }), txt('Sponsor', 'sponsor'), txt('CRO, if any', 'cro'),
            h('label', { class: 'field' }, 'Phase', h('select', { onchange: e => { d.phase = e.target.value; } }, ['1', '2', '3', '4'].map(p => h('option', { selected: p === String(d.phase) }, p))))),
          h('div', { class: 'form-row', style: { marginTop: '10px' } }, txt('Full title', 'title', 'as on the synopsis', { flex: 1 })),
          h('div', { class: 'form-row', style: { marginTop: '10px' } }, h('label', { class: 'field', style: { flex: 1 } }, 'Condition *', condSel)), condBox),
        sec('The ask', 'What the sponsor hopes this site will deliver, and by when.',
          h('div', { class: 'form-row' }, num('Patients asked of you *', 'ask', 1), num('Months to enroll them *', 'months', 1), date('Enrollment opens', 'start'), date('Answer due', 'due'), date('Received', 'received'))),
        sec('Each patient\'s visits', 'From the schedule of assessments. Hours include preparation, data entry and sample handling.',
          h('div', { class: 'form-row' }, num('Visits a month', 'visits_per_month', 0.5), num('Coordinator hours a visit', 'coord_hours_per_visit', 0.5), num('Investigator hours a visit', 'pi_hours_per_visit', 0.25),
            num('Months on treatment', 'treatment_months', 1), num('Start-up hours', 'startup_hours', 10, 'contracts, ethics, set-up'))),
        sec('What it needs', 'Training and equipment the protocol calls for. Throughline checks them against your site.',
          D0.needsRead.length ? h('div', { class: 'hint', style: { marginBottom: '8px', color: 'var(--warn)' } }, `Ticked from words in the text: ${D0.needsRead.join(', ')}. Check them.`) : null,
          h('div', { class: 'field' }, 'Training', toggles(SETUP.certs, d.needs.certs)), h('div', { class: 'field', style: { marginTop: '10px' } }, 'Equipment', toggles(SETUP.facilities.filter(x => x !== 'Exam rooms'), d.needs.facilities))),
        sec('Eligibility criteria', 'Paste them as they are: one per line. Lines after a heading "Exclusion" count as exclusions; bullets and numbering are ignored.',
          h('textarea', { rows: 12, style: { width: '100%' }, placeholder: 'Inclusion\n1. Age 18 or older\n2. ...\n\nExclusion\n1. ...', oninput: e => { D0.crit = e.target.value; refresh(); } }, D0.crit)),
        h('div', { class: 'row', style: { justifyContent: 'flex-end', gap: '8px' } },
          orig ? h('button', { class: 'btn ghost', style: { marginRight: 'auto', color: 'var(--bad)' }, onclick: () => { if (!confirm(`Remove ${orig.name}?`)) return; S.site.requests = S.site.requests.filter(x => x !== orig); S.editReq = null; S.draft = null; S.request = null; save(); render(); toast('Request removed'); } }, 'Remove this request') : null,
          h('button', { class: 'btn ghost', onclick: () => { S.editReq = null; S.draft = null; render(); } }, 'Cancel'), h('button', { class: 'btn primary', onclick: submit }, orig ? 'Save changes' : 'Add request'))),
      preview));
}
const NEED_WORDS = { 'IATA shipping': /ship\w* (?:of )?(?:the )?(?:samples|specimens)|dangerous goods|\biata\b|central lab/i, 'Chemo infusion': /\binfusion|intravenous/i, ECG: /\becg\b|electrocardiogra|\bqtc/i,
  Spirometry: /spirometr|\bfev1\b/i, Phlebotomy: /blood (?:sample|draw|test)|phlebotom|pharmacokinetic|\banc\b|platelets|creatinine|hba1c|eosinophil/i, 'Device training': /investigational device|\bdevice-delivered/i };
const FAC_WORDS = { 'Infusion chairs': /\binfusion|intravenous/i, '-80 °C freezer': /-80|frozen|ctdna|biomarker|pharmacokinetic/i, Centrifuge: /centrifug|serum|plasma|ctdna|pharmacokinetic/i, 'CT/MRI access': /\bct\b|\bmri\b|imaging|recist|\bpet\b|scan/i,
  'Investigational pharmacy': /pharmac(?:y|ist)|reconstitut|dispens|\binfusion/i, 'Spirometry lab': /spirometr|\bfev1\b/i, 'Sleep lab': /polysomnograph|sleep study|sleep lab/i, 'Overnight beds': /overnight|inpatient stay|admitted/i };
function pasteCard(D0, conds, d, rf, known) {    // paste or drop a questionnaire; the details, numbers and rules are read and marked for checking
  const box = h('textarea', { rows: 6, style: { width: '100%' }, placeholder: 'Paste the questionnaire, synopsis or criteria here, or drop a .txt or .md file on this box.', oninput: e => { D0.pasted = e.target.value; } }, D0.pasted);
  const take = f => { if (!/\.(txt|md|text|markdown)$/i.test(f.name)) return toast('Throughline reads pasted text and .txt or .md files; copy the text out of a PDF or Word file and paste it'); f.text().then(t => { D0.pasted = box.value = t; readIt(); }); };
  box.addEventListener('dragover', e => { e.preventDefault(); box.classList.add('drop'); });
  box.addEventListener('dragleave', () => box.classList.remove('drop'));
  box.addEventListener('drop', e => { e.preventDefault(); box.classList.remove('drop'); if (e.dataTransfer.files[0]) take(e.dataTransfer.files[0]); });
  const fileIn = h('input', { type: 'file', accept: '.txt,.md,.text,.markdown', style: { display: 'none' }, onchange: e => { if (e.target.files[0]) take(e.target.files[0]); } });
  const readIt = async () => {
    if (!D0.pasted.trim()) return toast('Paste some text first');
    let res;
    try { res = await api('/api/read', { text: D0.pasted }); } catch (e) { return toast('Could not read it: ' + e.message); }
    for (const [k, x] of Object.entries(res.fields)) { d[k] = x.value; rf[k] = x.from; }
    const low = D0.pasted.toLowerCase();
    let best = null, bn = 0;
    for (const c of conds) { const n = low.split(c.toLowerCase().replace(/s$/, '')).length - 1; if (n > bn) { bn = n; best = c; } }
    if (best) { d.condition = best; rf.condition = `${best}, named ${plural(bn, 'time')} in the text`; }
    D0.needsRead = [];
    for (const [c, rx] of Object.entries(NEED_WORDS)) if (rx.test(D0.pasted) && !d.needs.certs.includes(c)) { d.needs.certs.push(c); D0.needsRead.push(c); }
    for (const [c, rx] of Object.entries(FAC_WORDS)) if (rx.test(D0.pasted) && !d.needs.facilities.includes(c)) { d.needs.facilities.push(c); D0.needsRead.push(c); }
    if (res.criteria.length) {
      for (const c of res.criteria) known[c.text] = { text: c.text, kind: c.kind, limits: c.limits, vague: c.vague, read: true, checked: false, ...(c.excl ? { excl: true } : {}) };
      D0.crit = critText(res.criteria);
    }
    D0.lastRead = { fields: Object.keys(res.fields).length + (best ? 1 : 0), rules: res.criteria.length, section: res.section };
    render(); toast(`Read ${plural(D0.lastRead.fields, 'detail')} and ${plural(res.criteria.length, 'rule')}: amber marks what to check`);
  };
  const L = D0.lastRead;
  return h('div', { class: 'card paste', style: { marginBottom: '14px' } }, h('h2', {}, 'Paste or drop the questionnaire'),
    h('div', { class: 'hint', style: { margin: '2px 0 10px' } }, 'Throughline reads the study details, the numbers and the eligibility criteria (the criteria with its rule reader). Everything read is marked in amber until you check or change it.'),
    box, h('div', { class: 'row', style: { marginTop: '8px', gap: '8px' } },
      h('button', { class: 'btn primary', onclick: readIt }, 'Read it'), h('button', { class: 'btn', onclick: () => fileIn.click() }, 'Open a text file…'), fileIn,
      h('button', { class: 'btn ghost', onclick: () => { const r = GEN.request(S.site, S.site.today); if (!r) return toast('Add your patients in Set up first'); D0.pasted = box.value = GEN.questionnaire(r); } }, '✦ Example questionnaire'),
      L ? h('span', { class: 'faint', style: { fontSize: '12.5px' } }, `Read ${plural(L.fields, 'detail')} and ${plural(L.rules, 'rule')}${L.section ? `, from the eligibility section it found (${L.section.chars.toLocaleString()} of ${L.section.of.toLocaleString()} characters)` : ''}.`) : null));
}
function newRequest() { S.editReq = 'new'; go(1); }
function simulatedInbox() {
  if (!Object.keys(S.site.population || {}).length) { toast('Add the patients your site sees in Set up first'); return go(-1); }
  const veil = h('div', { class: 'veil', onclick: e => { if (e.target === veil) veil.remove(); } }), list = h('div', {});
  const fill = () => list.replaceChildren(...[0, 1, 2].map(() => {
    const r = GEN.request(S.site, S.site.today), q = quickLook(r), gaps = gapsOf(r).filter(g => g.kind !== 'thin');
    return h('div', { class: 'site-card' },
      h('div', { class: 'row' }, h('b', {}, r.name), h('span', { class: 'chip plain' }, 'Phase ' + r.phase), h('span', { class: 'chip ' + (q.v.state === 'good' ? 'good' : q.v.state === 'warn' ? 'warn' : 'bad') }, q.v.v), h('span', { style: { flex: 1 } }),
        h('button', { class: 'btn primary small', onclick: () => { r.id = 'r' + Date.now().toString(36); S.site.requests.unshift(r); save(); veil.remove(); S.editReq = null; go(1, r.id); toast(`${r.name} added to your requests`); } }, 'Add')),
      h('div', { class: 'faint', style: { fontSize: '12.5px', marginTop: '3px' } }, `From ${r.sponsor}${r.cro ? ' via ' + r.cro : ''} · answer due ${fmt(r.due)}`),
      h('p', {}, r.title),
      h('div', { class: 'row', style: { gap: '14px', fontSize: '12.5px', color: 'var(--ink2)', marginTop: '6px' } },
        h('span', {}, h('b', {}, r.ask), ' patients'), h('span', {}, h('b', {}, r.months), ' months'), h('span', {}, h('b', {}, r.visits_per_month), ' visits a month'), h('span', {}, h('b', {}, r.criteria.length), ' rules'),
        h('span', {}, 'patients allow about ', h('b', {}, Math.round(q.f.byPatients))), h('span', {}, 'your team: ', h('b', {}, q.f.realistic)), gaps.length ? h('span', { style: { color: 'var(--bad)' } }, `${plural(gaps.length, 'gap')}: ${gaps.map(g => g.name).join(', ')}`) : null));
  }));
  fill();
  veil.append(h('div', { class: 'modal' }, h('h2', {}, 'Requests that might arrive'),
    h('p', { class: 'muted', style: { marginTop: '-6px' } }, `Simulated feasibility requests for ${S.site.short || S.site.name}, drawn from the conditions you see. Sponsors, studies and numbers are invented; some asks are easy, some are not.`),
    list, h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '6px' } }, h('button', { class: 'btn ghost', onclick: () => veil.remove() }, 'Close'), h('button', { class: 'btn', onclick: fill }, '↻ Three more'))));
  document.body.append(veil);
}

// ---------- requests, sites ----------
function shell() {
  const s = S.site;
  $('site-btn').replaceChildren(h('span', {}, s.name), h('span', { class: 'k' }, '· ' + s.kind), h('span', { class: 'faint' }, '▾'));
  $('site-btn').onclick = siteSwitcher;
  $('reset').onclick = resetSite;
  $('about').onclick = aboutNumbers;
  $('reset').textContent = s.id.startsWith('own-') ? 'Delete site' : 'Reset site';
  $('today').replaceChildren('Today ', h('b', {}, fmt(s.today)));
}
async function loadSite(id) {
  S.site = await api('/api/site/' + id);
  S.trial = null; S.request = null; S.editReq = null; S.draft = null; S.stop = S.site.setup_done === false ? -1 : 0;
  localStorage.setItem('throughline.site', id);
  shell(); road(); render();
}
async function resetSite() {
  if (S.site.id.startsWith('own-')) {
    if (!confirm(`Delete ${S.site.name}? It was made on this computer and cannot be brought back.`)) return;
    await api('/api/reset/' + S.site.id, {}); S.scenarios = await api('/api/scenarios'); await loadSite(S.scenarios[0].id); return toast('Site deleted');
  }
  if (!confirm(`Reset ${S.site.name} to how it started? Your changes to this site are lost.`)) return;
  await api('/api/reset/' + S.site.id, {}); await loadSite(S.site.id); toast('Site reset');
}
function siteSwitcher() {
  const veil = h('div', { class: 'veil', onclick: e => { if (e.target === veil) veil.remove(); } });
  veil.append(h('div', { class: 'modal' }, h('h2', {}, 'Choose a site'),
    h('p', { class: 'muted', style: { marginTop: '-6px' } }, 'Each is a fictional research site with its own team, trials and a sponsor waiting for an answer.'),
    h('div', { class: 'row', style: { marginBottom: '14px' } },
      h('button', { class: 'btn primary', onclick: async () => { veil.remove(); await newSite(false); } }, '+ Set up a new site'),
      h('button', { class: 'btn', onclick: async () => { veil.remove(); await newSite(true); } }, '✦ Generate a stretched site'),
      h('button', { class: 'btn', onclick: async () => { veil.remove(); await newSite(true, 'easy'); } }, '✦ Generate a well-staffed site'),
      h('span', { class: 'faint', style: { fontSize: '12px' } }, 'Generated sites are invented. Stretched: two hidden snags. Well-staffed: none, and a modest ask.')),
    S.scenarios.map(sc => h('div', { class: 'site-card' + (sc.id === S.site.id ? ' on' : ''), onclick: async () => { veil.remove(); await loadSite(sc.id); S.scenarios = await api('/api/scenarios'); } },
      h('div', { class: 'row' }, h('b', {}, sc.name), h('span', { class: 'chip plain' }, sc.kind), sc.own ? h('span', { class: 'chip warn' }, 'made here') : sc.edited ? h('span', { class: 'chip info' }, 'your edits') : null),
      h('div', { class: 'faint', style: { fontSize: '12.5px', marginTop: '3px' } }, sc.place), h('p', {}, sc.story)))));
  document.body.append(veil);
}
window.addEventListener('resize', () => { if (S.site) road(); });
(async () => {
  try {
    S.scenarios = await api('/api/scenarios');
    const want = localStorage.getItem('throughline.site');
    await loadSite(S.scenarios.some(s => s.id === want) ? want : S.scenarios[0].id);
  } catch (e) { $('main').replaceChildren(h('div', { class: 'card' }, 'Throughline could not start: ' + e.message)); }
})();
