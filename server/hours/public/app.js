// Root Cellar Work Hours: app UI
const P = window.PayCalc;
const $ = s => document.querySelector(s);
const money = n => (n < 0 ? '-' : '') + ((S && S.currency) || '$') + Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const hrs = n => (Math.round(n * 100) / 100).toString();
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const md = d => { const [, m, dd] = d.split('-').map(Number); return `${m}/${dd}`; };
const nice = d => { const [y, m, dd] = d.split('-').map(Number); return `${DOW[P.dow(d)]}, ${MON[m - 1]} ${dd}`; };
const today = () => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const t12 = v => { let [h, m] = v.split(':').map(Number); const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return m ? `${h}:${String(m).padStart(2, '0')} ${ap}` : `${h} ${ap}`; };
// clock times are rounded by the rule in Settings (none, or to 5 / 6 / 15 / 30 minutes)
const q15 = t => P.roundClock(S, t);
const m12 = m => { const hh = Math.floor(m / 60) % 24, mm = m % 60; return ((hh % 12) || 12) + ':' + String(mm).padStart(2, '0') + (hh < 12 ? ' AM' : ' PM'); };
const m12s = m => m12(m).replace(' AM', 'a').replace(' PM', 'p');
const paidSpan = (st, en) => P.paidSpan(S, st, en);
const roundTxt = () => !(S.roundMinutes > 0) ? 'Hours are figured from the exact clock times.' : `Clock times are rounded ${S.roundMode === 'down' ? 'down to' : S.roundMode === 'up' ? 'up to' : 'to the nearest'} ${S.roundMinutes} minutes.`;
const shiftLbl = () => (S.shiftStart && S.shiftEnd ? ` ${S.shiftStart}–${S.shiftEnd}` : '');
const mult = k => Number(S[k]) || 0;
const nowHM = () => { const t = new Date(); return String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0'); };
const isOpen = e => !!(e && e.type === 'work' && e.start && !e.end);
const setS = (k, v) => { db.settings = Object.assign({}, db.settings || {}, { [k]: v }); persist(); };
const stubOf = st => db.actuals['stub:' + st] || null;   // stub hours live inside "actuals" so the server and older copies of the app keep them
const TYPE_LABEL = { work: 'Worked', calloff: 'Called off', vacation: 'Vacation', holidayoff: 'Holiday (off)', leave: 'Paid leave', off: 'Off' };

let db = { settings: null, entries: {}, actuals: {} };
let S = { ...P.DEFAULT_SETTINGS };
let view = 'check';
let periodStart = null;
let calMonth = null;
let showMode = 'proj';
let syncState = '';

// ---------- data ----------
function settings() { return Object.assign({}, P.DEFAULT_SETTINGS, db.settings || {}); }
function cacheLocal() { try { localStorage.setItem('wh-db', JSON.stringify(db)); } catch {} }
async function loadData() {
  try { const c = localStorage.getItem('wh-db'); if (c) db = JSON.parse(c); } catch {}
  S = settings(); render();
  try {
    const r = await fetch('api/data', { cache: 'no-store' });
    if (r.status === 401) return showLogin();
    const server = await r.json();
    const pending = localStorage.getItem('wh-pending') === '1';
    if (pending) { await pushData(); }
    else { db = { settings: server.settings, entries: server.entries || {}, actuals: server.actuals || {} }; cacheLocal(); }
    syncState = '';
  } catch { syncState = 'offline'; }
  S = settings(); render();
}
async function pushData() {
  cacheLocal(); localStorage.setItem('wh-pending', '1');
  try {
    const r = await fetch('api/data', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(db) });
    if (r.status === 401) return showLogin();
    if (!r.ok) throw 0;
    localStorage.setItem('wh-pending', '0'); syncState = '';
  } catch { syncState = 'offline — will sync'; }
  renderHeader();
}
function persist() { S = settings(); pushData(); render(); }
window.addEventListener('online', () => { if (localStorage.getItem('wh-pending') === '1') pushData(); });

function showLogin() {
  $('#app').innerHTML = `<div class="login card"><h2>Work Hours</h2><div class="field"><label>Password</label><input id="pw" class="f" type="password"></div><button class="btn pri wide" id="go">Sign in</button><p id="err" class="red"></p></div>`;
  $('#go').onclick = async () => {
    const r = await fetch('api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: $('#pw').value }) });
    if (r.ok) { $('#app').innerHTML = ''; boot(); } else $('#err').textContent = 'Wrong password';
  };
}

// ---------- shell ----------
function boot() {
  $('#app').innerHTML = `<header><h1 id="title">Work Hours</h1><span class="sync" id="sync"></span></header><main id="main"></main>
  <nav><button data-v="check"><span>💵</span>Check</button><button data-v="cal"><span>📅</span>Schedule</button><button data-v="history"><span>📋</span>History</button><button data-v="settings"><span>⚙️</span>Settings</button></nav>`;
  document.querySelectorAll('nav button').forEach(b => b.onclick = () => { view = b.dataset.v; render(); window.scrollTo(0, 0); });
  periodStart = P.periodFor(S, today()).start;
  const t = today(); calMonth = t.slice(0, 7);
  loadData();
}
function renderHeader() { const el = $('#sync'); if (el) el.textContent = syncState; }
function render() {
  if (!$('#main')) return;
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.v === (view === 'compare' ? 'cal' : view)));
  renderHeader();
  ({ check: renderCheck, cal: renderCal, history: renderHistory, settings: renderSettings, compare: renderCompare })[view]();
}

// ---------- day info ----------
function dayInfo(d) {
  const e = db.entries[d];
  const sched = P.isScheduled(S, d);
  const hol = P.holidayName(S, d);
  return { e, sched, hol };
}
function dayPills(d, info) {
  let p = '';
  if (info.sched) p += `<span class="pill sched">Scheduled${esc(shiftLbl())}</span>`;
  if (info.hol) p += `<span class="pill hol">🎉 ${esc(info.hol)}</span>`;
  if (mult('sundayMult') > 1 && P.dow(d) === 0 && (info.sched || (info.e && info.e.type === 'work'))) p += `<span class="pill">Sunday ${mult('sundayMult')}×</span>`;
  if (info.e) {
    const cls = { work: 'wk', calloff: 'off', vacation: 'vac', holidayoff: 'hol', leave: 'vac', off: '' }[info.e.type];
    p += `<span class="pill ${cls}">${TYPE_LABEL[info.e.type]}</span>`;
    if (info.e.area) p += `<span class="pill">📍 ${esc(info.e.area)}</span>`;
    if (info.e.start && info.e.end) p += `<span class="pill">🕒 Punched ${t12(info.e.start)}–${t12(info.e.end)}</span>`;
    else if (isOpen(info.e)) p += `<span class="pill sched">🕒 Clocked in ${t12(info.e.start)}</span>`;
    if (info.e.note) p += `<span class="pill">📝 ${esc(info.e.note)}</span>`;
  } else if (!info.sched) p += `<span class="pill">Off</span>`;
  return p;
}

// ---------- CHECK ----------
function renderCheck() {
  if (!S.setupDone) return renderSetup();
  const per = P.periodFor(S, periodStart);
  const t = today();
  const sofar = P.periodCheck(S, per.start, db.entries);
  const projFrom = t > per.start ? t : per.start;
  const proj = P.periodCheck(S, per.start, db.entries, { projectFrom: projFrom });
  const isPast = per.end < t;
  const shown = showMode === 'proj' && !isPast ? proj : sofar;
  const act = db.actuals[per.start];
  const stub = stubOf(per.start);
  $('#title').textContent = 'Work Hours';

  let days = '';
  for (let i = 0; i < per.days; i++) {
    const d = P.addDays(per.start, i);
    if (i && i % 7 === 0) days += `<div class="label" style="padding:12px 6px 4px">Week ${i / 7 + 1}</div>`;
    const info = dayInfo(d);
    let right = '';
    if (isOpen(info.e) && !(Number(info.e.hours) > 0)) right = `<span class="accent" style="font-size:16px">on the clock</span>`;
    else if (info.e && info.e.type === 'work') right = `<span class="green">${hrs(info.e.hours)}</span>` + (info.e.start && info.e.end ? `<small class="muted" style="display:block;font-size:13px;font-weight:400;white-space:nowrap">${m12s(q15(info.e.start))}–${m12s(q15(info.e.end))}</small>` : '');
    else if (info.e && (info.e.type === 'vacation' || info.e.type === 'holidayoff' || info.e.type === 'leave')) right = `<span class="purple">${hrs(info.e.hours ?? (info.e.type === 'holidayoff' ? S.holidayOffHours : S.leaveHours))}</span>`;
    else if (info.sched && d >= t) right = `<span class="muted" style="font-size:16px">${S.shiftHours}?</span>`;
    else if (info.sched && !info.e) right = `<span class="orange" style="font-size:16px">enter</span>`;
    days += `<div class="d ${d === t ? 'today' : ''}" data-d="${d}"><div class="dt"><b>${DOW[P.dow(d)]}</b><small>${md(d)}</small></div><div class="info">${dayPills(d, info)}</div><div class="hrs">${right}</div></div>`;
  }

  $('#main').innerHTML = `
  <div class="pnav"><button id="pp">‹</button><div class="mid"><b>${md(per.start)} – ${md(per.end)}</b><small>Payday ${nice(per.payday)}</small></div><button id="np">›</button></div>
  ${per.start !== P.periodFor(S, t).start ? `<button class="btn wide" id="cur" style="margin-bottom:12px">Back to this pay period</button>` : ''}
  ${per.start === P.periodFor(S, t).start ? clockCard() : ''}
  ${missedCard()}
  <div class="card">
    <div class="label">${isPast ? 'Estimated check' : 'Check so far'}</div>
    <div class="big green">${money(sofar.net)}</div>
    <div class="muted" style="font-size:18px">take-home · <b style="color:var(--text)">${money(sofar.gross)}</b> gross</div>
    ${isPast ? '' : `<div class="card proj" style="margin:14px 0 0;padding:12px"><div class="label">If you work the rest of your schedule</div><div style="font-size:30px;font-weight:800" class="accent">${money(proj.net)}</div><div class="muted">take-home · ${money(proj.gross)} gross</div></div>`}
    ${act ? `<div style="margin-top:12px" class="${Math.abs(act - sofar.net) < 1 ? 'green' : 'orange'}">Actual check: ${money(act)} (${act - sofar.net >= 0 ? '+' : ''}${money(act - sofar.net)} vs estimate)</div>` : ''}
  </div>
  <div class="grid3" style="margin-bottom:14px">
    <div class="tile"><b>${hrs(sofar.straight)}</b><small>Straight time</small></div>
    <div class="tile"><b class="orange">${hrs(sofar.overtime)}</b><small>Overtime${sofar.hours.sun ? `<br>(${hrs(sofar.hours.sun)} Sunday)` : ''}</small></div>
    <div class="tile"><b class="purple">${hrs(sofar.holidayHours)}</b><small>Holiday worked</small></div>
  </div>
  <div class="card days"><div class="row between"><h2 style="margin:0">Days</h2><span class="note">Tap a day to enter hours</span></div>${per.days > 7 ? '<div class="label" style="padding:10px 6px 4px">Week 1</div>' : ''}${days}</div>
  <div class="card">
    <h2>Check breakdown</h2>
    ${isPast ? '' : `<div class="seg"><button data-m="sofar" class="${showMode === 'sofar' ? 'on' : ''}">So far</button><button data-m="proj" class="${showMode === 'proj' ? 'on' : ''}">Full schedule</button></div>`}
    ${breakdown(shown)}
    ${weekTable(shown)}
  </div>
  <div class="card">
    <h2>Check it against your stub</h2>
    <p class="note" style="margin-top:0">When you get paid, type in the numbers from your stub. The app tells you if the stub paid fewer hours than you logged.</p>
    <div class="field"><label>Net pay (take-home)</label><input class="f" id="actual" inputmode="decimal" placeholder="Net pay from stub" value="${act ?? ''}"></div>
    <div class="fg"><div class="field"><label>Regular hours on stub</label><input class="f" id="sreg" inputmode="decimal" value="${stub && stub.reg != null ? stub.reg : ''}"></div><div class="field"><label>Overtime hours on stub</label><input class="f" id="sot" inputmode="decimal" value="${stub && stub.ot != null ? stub.ot : ''}"></div></div>
    <button class="btn pri wide" id="saveAct">Save stub numbers</button>
    ${stubResult(per.start, sofar)}
  </div>
  <button class="btn wide" id="printRep" style="margin-bottom:14px">🖨️ Print this pay period (clock times and hours)</button>`;

  $('#pp').onclick = () => { periodStart = P.addDays(per.start, -per.days); render(); };
  $('#np').onclick = () => { periodStart = P.addDays(per.start, per.days); render(); };
  const cur = $('#cur'); if (cur) cur.onclick = () => { periodStart = P.periodFor(S, t).start; render(); };
  document.querySelectorAll('.days .d').forEach(el => el.onclick = () => openDay(el.dataset.d));
  document.querySelectorAll('.seg button').forEach(b => b.onclick = () => { showMode = b.dataset.m; render(); });
  $('#saveAct').onclick = () => {
    const n = id => { const v = parseFloat($(id).value.replace(/[$,]/g, '')); return isNaN(v) ? null : v; };
    const v = n('#actual'); if (v == null) delete db.actuals[per.start]; else db.actuals[per.start] = v;
    const r = n('#sreg'), o = n('#sot'); if (r == null && o == null) delete db.actuals['stub:' + per.start]; else db.actuals['stub:' + per.start] = { reg: r, ot: o };
    persist(); toast('Saved');
  };
  $('#printRep').onclick = () => printReport(per.start);
  wireClock();
  document.querySelectorAll('[data-miss]').forEach(el => el.onclick = () => openDay(el.dataset.miss));
}

// ---------- CLOCK IN / OUT NOW ----------
function clockCard() {
  const t = today(), e = db.entries[t], y = db.entries[P.addDays(t, -1)];
  const warn = isOpen(y) ? `<p class="note orange" style="margin:10px 0 0">Yesterday has a clock in but no clock out. Tap it under Days to fix it.</p>` : '';
  if (isOpen(e)) return `<div class="card"><div class="label">On the clock</div><div style="font-size:20px;margin:6px 0 12px">Clocked in <b>${t12(e.start)}</b> · paid from <b>${m12(q15(e.start))}</b></div><button class="btn pri wide" id="clkOut" style="font-size:22px;padding:18px">Clock out now</button>${warn}</div>`;
  if (!e) return `<div class="card"><div class="label">Today · ${nice(t)}</div><button class="btn pri wide" id="clkIn" style="font-size:22px;padding:18px;margin-top:10px">Clock in now</button>${warn}</div>`;
  if (e.type === 'work' && e.start && e.end) return `<div class="card"><div class="label">Today · ${nice(t)}</div><div style="font-size:20px;margin-top:6px">Paid <b>${m12(q15(e.start))} – ${m12(q15(e.end))}</b> = <b class="green">${hrs(e.hours)} hrs</b></div><p class="note" style="margin:6px 0 0">Tap today under Days to change it.</p>${warn}</div>`;
  return warn ? `<div class="card">${warn}</div>` : '';
}
function wireClock() {
  const twice = (b, label, fn) => { if (!b) return; b.onclick = () => { if (b.dataset.sure) return fn(); b.dataset.sure = 1; b.textContent = label(); b.style.background = 'var(--green)'; setTimeout(() => { if (b.isConnected) render(); }, 6000); }; };
  twice($('#clkIn'), () => `Tap again to clock in at ${t12(nowHM())}`, () => {
    const t = today(), now = nowHM(), area = lastArea(t);
    const e = { type: 'work', hours: 0, start: now }; if (area) e.area = area;
    db.entries[t] = e; persist(); toast(`Clocked in ${t12(now)} · paid from ${m12(q15(now))}`);
  });
  twice($('#clkOut'), () => `Tap again to clock out at ${t12(nowHM())}`, () => {
    const t = today(), e = db.entries[t]; if (!isOpen(e)) return render();
    const now = nowHM(); e.end = now; e.hours = paidSpan(e.start, now);
    persist(); toast(`Clocked out ${t12(now)} · ${hrs(e.hours)} hrs paid`);
  });
}

// ---------- MISSED PUNCHES ----------
function missedDays() {
  const t = today(), out = [];
  for (let i = 1; i <= 60; i++) {
    const d = P.addDays(t, -i), e = db.entries[d];
    if (isOpen(e) && !(Number(e.hours) > 0)) out.push({ d, why: `Clocked in ${t12(e.start)}, no clock out` });
    else if (!e && S.trackFrom && d >= S.trackFrom && P.isScheduled(S, d)) out.push({ d, why: 'Scheduled, nothing entered' });
  }
  return out.reverse();
}
function missedCard() {
  const m = missedDays(); if (!m.length) return '';
  return `<div class="card" style="border:2px solid var(--orange)"><h2 class="orange" style="margin-bottom:6px">⚠ ${m.length} day${m.length === 1 ? '' : 's'} to fix</h2><p class="note" style="margin:0 0 6px">Tap a day to fill it in. If you were off, mark it Off or Called off.</p>
    ${m.slice(0, 12).map(x => `<div data-miss="${x.d}" style="display:flex;justify-content:space-between;gap:10px;padding:12px 4px;border-top:1px solid var(--line);cursor:pointer;font-size:18px"><b>${nice(x.d)}</b><span class="muted" style="text-align:right">${x.why} ›</span></div>`).join('')}
    ${m.length > 12 ? `<p class="note" style="margin:8px 0 0">…and ${m.length - 12} more.</p>` : ''}</div>`;
}

// ---------- STUB CHECK ----------
function stubDiff(st, c) {
  const stub = stubOf(st); if (!stub) return null;
  const inc = 1 + (Number(S.bonusPct) || 0) / 100, R = P.rateFor(S, st);
  const dReg = stub.reg != null ? stub.reg - c.hours.reg : 0, dOt = stub.ot != null ? stub.ot - c.overtime : 0;
  const shortHrs = Math.max(0, -dReg) + Math.max(0, -dOt);
  const total = dReg + dOt;   // negative = stub paid fewer hours overall
  const owed = (Math.max(0, -dOt) * R * S.otMult + Math.max(0, -dReg) * R - Math.max(0, dReg) * R - Math.max(0, dOt) * R * S.otMult) * inc;
  return { stub, dReg, dOt, shortHrs, total, owed, short: owed > 1 && (dOt <= -0.25 || total <= -0.25) };
}
function stubResult(st, c) {
  const x = stubDiff(st, c); if (!x) return '';
  const cell = (v, d) => v == null ? '<td class="muted">—</td><td></td>' : `<td>${hrs(v)}</td><td class="${d <= -0.25 ? 'red' : d >= 0.25 ? 'orange' : 'green'}">${Math.abs(d) < 0.01 ? '✓' : (d > 0 ? '+' : '') + hrs(d)}</td>`;
  let h = `<table class="br" style="margin-top:14px;text-align:center"><tr class="h"><td style="text-align:left">Hours</td><td>You logged</td><td>Stub</td><td>Diff</td></tr>
    <tr><td style="text-align:left">Regular</td><td>${hrs(c.hours.reg)}</td>${cell(x.stub.reg, x.dReg)}</tr>
    <tr><td style="text-align:left">Overtime</td><td>${hrs(c.overtime)}</td>${cell(x.stub.ot, x.dOt)}</tr></table>`;
  if (x.short) h += `<p class="red" style="font-size:18px;margin:12px 0 0"><b>⚠ The stub looks short by about ${money(x.owed)}</b> before taxes (${x.dOt <= -0.25 ? hrs(-x.dOt) + ' overtime hrs' : hrs(-x.total) + ' hrs'} less than you logged${x.dOt <= -0.25 && x.dReg >= 0.25 ? ', paid as straight time instead' : ''}).</p>`;
  else if (Math.abs(x.dReg) < 0.25 && Math.abs(x.dOt) < 0.25) h += `<p class="green" style="margin:12px 0 0">✓ Stub hours match what you logged.</p>`;
  else h += `<p class="note" style="margin:12px 0 0">The stub doesn't pay less than you logged. Guarantee, holiday and vacation hours can show up on other lines of the stub.</p>`;
  return h;
}

// ---------- PRINTABLE PAY PERIOD REPORT ----------
function printReport(st) {
  const per = P.periodFor(S, st), c = P.periodCheck(S, per.start, db.entries);
  const yr = per.start.slice(0, 4);
  let rows = '';
  for (let w = 0; w < c.weeks.length; w++) {
    for (let i = 0; i < 7; i++) {
      const d = P.addDays(per.start, w * 7 + i), e = db.entries[d], hol = P.holidayName(S, d);
      const flags = [];
      if (hol) flags.push(hol);
      if (e && e.added) flags.push('Added shift');
      if (e && e.leftEarly) flags.push('Left early');
      if (e && e.area) flags.push(e.area);
      if (e && e.note) flags.push(e.note);
      const paidHrs = !e ? '' : e.type === 'work' ? (isOpen(e) && !(Number(e.hours) > 0) ? '' : hrs(e.hours)) : e.type === 'vacation' ? hrs(e.hours ?? S.leaveHours) : e.type === 'holidayoff' ? hrs(e.hours ?? S.holidayOffHours) : e.type === 'leave' ? hrs(e.hours ?? S.leaveHours) : '';
      rows += `<tr><td>${DOW[P.dow(d)]} ${md(d)}</td><td>${e ? TYPE_LABEL[e.type] : (P.isScheduled(S, d) ? 'Scheduled — nothing entered' : 'Off')}</td><td>${e && e.start ? t12(e.start) : ''}</td><td>${e && e.end ? t12(e.end) : ''}</td><td>${e && e.start && e.end ? m12(q15(e.start)) + ' – ' + m12(q15(e.end)) : ''}</td><td class="r">${paidHrs}</td><td>${esc(flags.join(' · '))}</td></tr>`;
    }
    const k = c.weeks[w];
    rows += `<tr class="sub"><td colspan="7">Week ${w + 1} (${md(P.addDays(per.start, w * 7))} – ${md(P.addDays(per.start, w * 7 + 6))}): ${hrs(k.worked)} hrs worked · Straight ${hrs(k.reg)} · Overtime ${hrs(k.ot)} · Sunday ${hrs(k.sun)} · Holiday worked ${hrs(k.hol)}${k.added ? ' · Added shift ' + hrs(k.added) : ''}${k.guar ? ' · Guarantee ' + hrs(k.guar) : ''}${k.holOff ? ' · Holiday off ' + hrs(k.holOff) : ''}${k.vac ? ' · Vacation ' + hrs(k.vac) : ''}</td></tr>`;
  }
  const earn = c.earn.map(e => `<tr><td>${esc(e.name)}</td><td class="r">${e.hours != null ? hrs(e.hours) : ''}</td><td class="r">${e.rate != null ? money(e.rate) : ''}</td><td class="r">${money(e.amount)}</td></tr>`).join('');
  const x = stubDiff(per.start, c), act = db.actuals[per.start];
  let stub = '';
  if (x || act != null) stub = `<h3>From the pay stub</h3><table><tr><th></th><th class="r">Logged</th><th class="r">Stub</th><th class="r">Difference</th></tr>
    ${x ? `<tr><td>Regular hours</td><td class="r">${hrs(c.hours.reg)}</td><td class="r">${x.stub.reg != null ? hrs(x.stub.reg) : ''}</td><td class="r">${x.stub.reg != null ? hrs(x.dReg) : ''}</td></tr><tr><td>Overtime hours</td><td class="r">${hrs(c.overtime)}</td><td class="r">${x.stub.ot != null ? hrs(x.stub.ot) : ''}</td><td class="r">${x.stub.ot != null ? hrs(x.dOt) : ''}</td></tr>` : ''}
    ${act != null ? `<tr><td>Net pay</td><td class="r">${money(c.net)} (estimate)</td><td class="r">${money(act)}</td><td class="r">${money(act - c.net)}</td></tr>` : ''}</table>
    ${x && x.short ? `<p><b>Stub appears short by about ${money(x.owed)} gross.</b></p>` : ''}`;
  let el = document.getElementById('print'); if (!el) { el = document.createElement('div'); el.id = 'print'; document.body.appendChild(el); }
  el.innerHTML = `<h1>Work hours — pay period ${md(per.start)}/${yr} to ${md(per.end)}/${per.end.slice(0, 4)}</h1>
    <p>Payday ${nice(per.payday)}, ${per.payday.slice(0, 4)} · Straight-time rate ${money(P.rateFor(S, per.start))}/hr · Printed ${md(today())}/${today().slice(0, 4)}</p>
    <table><tr><th>Day</th><th>Type</th><th>Clock in</th><th>Clock out</th><th>Paid</th><th class="r">Hours</th><th>Area / notes</th></tr>${rows}</table>
    <h3>Pay period totals</h3>
    <table><tr><th>Earnings</th><th class="r">Hours</th><th class="r">Rate</th><th class="r">Amount</th></tr>${earn || '<tr><td colspan="4">No hours entered</td></tr>'}<tr class="sub"><td colspan="3">Gross (estimate)</td><td class="r">${money(c.gross)}</td></tr><tr class="sub"><td colspan="3">Take-home (estimate)</td><td class="r">${money(c.net)}</td></tr></table>
    ${stub}
    <p class="fine">${roundTxt()} Hours and amounts are from my own records and are estimates.</p>`;
  window.print();
}

function breakdown(c) {
  const line = (n, a, extra = '') => `<tr><td>${esc(n)}${extra}</td><td>${money(a)}</td></tr>`;
  let h = `<table class="br"><tr class="h"><td colspan="2">Earnings</td></tr>`;
  if (!c.earn.length) h += `<tr><td class="muted">No hours yet</td><td>$0.00</td></tr>`;
  c.earn.forEach(e => h += line(e.name, e.amount, e.hours != null ? ` <span class="muted">${hrs(e.hours)} × ${money(e.rate)}</span>` : ''));
  h += `<tr class="t"><td>Gross</td><td>${money(c.gross)}</td></tr>`;
  h += `<tr class="h"><td colspan="2">Before-tax</td></tr>`; c.pre.forEach(x => h += line(x.name, -x.amount));
  h += `<tr class="h"><td colspan="2">Taxes</td></tr>`; c.taxes.forEach(x => h += line(x.name, -x.amount));
  h += `<tr class="h"><td colspan="2">After-tax</td></tr>`; c.post.forEach(x => h += line(x.name, -x.amount));
  h += `<tr class="t"><td>Take-home</td><td class="green">${money(c.net)}</td></tr></table>`;
  return h;
}
function weekTable(c) {
  const r = (w, i) => `<tr class="wkrow"><td>Week ${i + 1}</td><td>${hrs(w.reg)}</td><td>${hrs(w.ot)}</td><td>${hrs(w.sun)}</td><td>${hrs(w.hol)}</td></tr>`;
  return `<table class="br" style="margin-top:14px;text-align:center"><tr class="h"><td style="text-align:left">Hours</td><td>Straight</td><td>OT</td><td>Sunday</td><td>Holiday</td></tr>${c.weeks.map(r).join('')}</table>`;
}

function allAreas() { const c = {}; Object.values(db.entries).forEach(e => { if (e.area) c[e.area] = (c[e.area] || 0) + 1; }); return Object.keys(c).sort((a, b) => c[b] - c[a]); }
function lastArea(d) { const k = Object.keys(db.entries).filter(x => x < d && db.entries[x].area).sort(); return k.length ? db.entries[k[k.length - 1]].area : ''; }

// ---------- DAY SHEET ----------
function openDay(d) {
  const info = dayInfo(d);
  let type = info.e ? info.e.type : (info.sched || d < today() ? 'work' : 'work');
  let h = info.e && info.e.hours != null ? Number(info.e.hours) : S.shiftHours;
  let note = info.e ? info.e.note || '' : '';
  let area = info.e ? info.e.area || '' : (lastArea(d) || '');
  let added = !!(info.e && info.e.added), leftEarly = !!(info.e && info.e.leftEarly);
  let st = info.e ? info.e.start || '' : '', en = info.e ? info.e.end || '' : '';
  const span = () => (st && en ? paidSpan(st, en) : null);
  const paidLine = () => { if (!st && !en) return 'Put in your clock in and clock out and the hours fill in for you. ' + roundTxt(); if (!st || !en) return 'Paid ' + (st ? 'from <b>' + m12(q15(st)) + '</b>' : 'until <b>' + m12(q15(en)) + '</b>') + ' — add the other time to fill in the hours.'; return 'Paid <b>' + m12(q15(st)) + ' – ' + m12(q15(en)) + '</b> = <b>' + hrs(span()) + ' hrs</b>'; };
  const bg = document.createElement('div'); bg.className = 'sheet-bg';
  const draw = () => {
    const showHrs = type === 'work' || type === 'vacation' || type === 'holidayoff' || type === 'leave';
    bg.innerHTML = `<div class="sheet">
      <div class="row between"><h2 style="margin:0">${nice(d)}</h2><button class="btn" id="x">✕</button></div>
      <div style="margin-top:6px">${dayPills(d, { ...info, e: null })}</div>
      <div class="types">${Object.keys(TYPE_LABEL).map(k => `<button data-t="${k}" class="${type === k ? 'on' : ''}">${TYPE_LABEL[k]}</button>`).join('')}</div>
      ${type === 'work' ? `<div class="fg" style="margin-top:10px"><div class="field"><label>Clock in</label><input class="f" type="time" id="st" value="${st}"></div><div class="field"><label>Clock out</label><input class="f" type="time" id="en" value="${en}"></div></div><p class="note" id="paid" style="margin-top:-4px;font-size:16px">${paidLine()}</p>` : ''}
      ${showHrs ? `<div class="label" style="text-align:center">Hours ${type === 'work' ? 'worked' : 'paid'}</div>
      <div class="stepper"><button id="m">−</button><input id="h" inputmode="decimal" value="${hrs(h)}"><button id="p">+</button></div>
      <div class="quick">${[4, 6, 8, 10, 12, 14, 16].map(q => `<button data-q="${q}">${q}</button>`).join('')}</div>
      <p class="note" style="text-align:center">− / + change by ¼ hour</p>
      ` : ''}
      ${type === 'work' && mult('addedShiftMult') > 1 ? `<label class="row" style="gap:12px;margin:8px 0;font-size:17px"><input type="checkbox" id="added" ${added ? 'checked' : ''} style="width:26px;height:26px;flex:none"> Extra shift added after the schedule was posted (all hours ${mult('addedShiftMult')}×)</label>` : ''}
      ${type === 'work' && mult('guaranteeHours') > 0 ? `<label class="row" style="gap:12px;margin:8px 0 14px;font-size:17px"><input type="checkbox" id="left" ${leftEarly ? 'checked' : ''} style="width:26px;height:26px;flex:none"> I left early on my own (no ${hrs(mult('guaranteeHours'))}-hour minimum)</label>` : ''}
      <div class="field"><label>Area or job (optional)</label><input class="f" id="area" list="areas" value="${esc(area)}" placeholder="e.g. Front counter, Line 2"><datalist id="areas">${allAreas().map(a => `<option value="${esc(a)}">`).join('')}</datalist></div>
      <div class="field"><label>Note (optional)</label><input class="f" id="note" value="${esc(note)}" placeholder="e.g. stayed late, covered a shift"></div>
      <div id="dpay" class="note" style="margin-bottom:12px"></div>
      <div class="row"><button class="btn" id="clr">Clear day</button><button class="btn pri" id="sv" style="flex:1">Save</button></div>
    </div>`;
    bg.querySelector('#x').onclick = close;
    bg.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { type = b.dataset.t; if (type === 'holidayoff') h = Number(S.holidayOffHours) || 0; else if (type === 'leave' || type === 'vacation') h = Number(S.leaveHours) || 0; else if (type === 'work' && !info.e) h = S.shiftHours; draw(); });
    const hi = bg.querySelector('#h');
    if (hi) {
      hi.oninput = () => { h = parseFloat(hi.value) || 0; preview(); };
      bg.querySelector('#m').onclick = () => { h = Math.max(0, h - 0.25); hi.value = hrs(h); preview(); };
      bg.querySelector('#p').onclick = () => { h = Math.min(24, h + 0.25); hi.value = hrs(h); preview(); };
      bg.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { h = +b.dataset.q; hi.value = h; preview(); });
    }
    bg.querySelector('#note').oninput = e => note = e.target.value;
    bg.querySelector('#area').oninput = e => area = e.target.value;
    const ad = bg.querySelector('#added'), le = bg.querySelector('#left');
    if (ad) ad.onchange = () => { added = ad.checked; preview(); };
    if (le) le.onchange = () => { leftEarly = le.checked; preview(); };
    const ts = () => { const pl = bg.querySelector('#paid'); if (pl) pl.innerHTML = paidLine(); const x = span(); if (x != null) { h = x; const hi2 = bg.querySelector('#h'); if (hi2) hi2.value = hrs(h); preview(); } };
    const sti = bg.querySelector('#st'), eni = bg.querySelector('#en');
    if (sti) { sti.onchange = () => { st = sti.value; ts(); }; eni.onchange = () => { en = eni.value; ts(); }; }
    bg.querySelector('#clr').onclick = () => { delete db.entries[d]; close(); persist(); toast('Cleared'); };
    bg.querySelector('#sv').onclick = () => {
      const e = { type }; if (type !== 'off' && type !== 'calloff') e.hours = h; if (note.trim()) e.note = note.trim(); if (area.trim()) e.area = area.trim(); if (type === 'work' && st) e.start = st; if (type === 'work' && en) e.end = en; if (type === 'work' && added) e.added = true; if (type === 'work' && leftEarly) e.leftEarly = true;
      db.entries[d] = e; close(); persist(); toast('Saved');
    };
    preview();
  };
  const preview = () => {
    const el = bg.querySelector('#dpay'); if (!el) return;
    if (type !== 'work') { el.textContent = ''; return; }
    const hol = P.holidayName(S, d), gh = mult('guaranteeHours');
    const g = gh && h < gh && !leftEarly ? ` + ${hrs(gh - h)} hrs to reach the ${hrs(gh)}-hour minimum` : '';
    const R = P.rateFor(S, d), bonus = mult('bonusPct') > 0 ? ' + bonus' : '';
    if (added && mult('addedShiftMult') > 1) el.innerHTML = `Added shift: ${hrs(h)} hrs × ${money(R * S.addedShiftMult)} = <b>${money(h * R * S.addedShiftMult)}</b>${bonus} (not counted toward overtime)`;
    else if (hol) el.innerHTML = `Holiday: ${hrs(h)} hrs × ${money(R * S.holidayMult)} = <b>${money(h * R * S.holidayMult)}</b>${bonus}${g}`;
    else if (P.dow(d) === 0 && mult('sundayMult') > 1) el.innerHTML = `Sunday: ${hrs(h)} hrs × ${money(R * S.sundayMult)} = <b>${money(h * R * S.sundayMult)}</b>${bonus}${g}`;
    else { const dt = P.dailyOTFor(S, d) || Infinity; const r = Math.min(h, dt), o = Math.max(0, h - dt); el.innerHTML = `${hrs(r)} straight${o ? ` + <span class="orange">${hrs(o)} OT</span>` : ''} for this day${g}${mult('weeklyOT') > 0 ? ' (weekly overtime is figured on the whole week)' : ''}`; }
  };
  const close = () => bg.remove();
  bg.onclick = e => { if (e.target === bg) close(); };
  document.body.appendChild(bg); draw();
}

// ---------- CALENDAR ----------
function renderCal() {
  const [y, m] = calMonth.split('-').map(Number);
  const first = `${calMonth}-01`;
  const start = P.addDays(first, -P.dow(first));
  const t = today();
  const paydays = new Set();
  for (let k = -6; k < 10; k++) paydays.add(P.periodFor(S, P.addDays(first, k * 7)).payday);
  let cells = DOW.map(d => `<div class="hd">${d[0]}</div>`).join('');
  let schedCount = 0, worked = 0;
  for (let i = 0; i < 42; i++) {
    const d = P.addDays(start, i);
    if (i >= 35 && d.slice(0, 7) !== calMonth) break;
    const info = dayInfo(d);
    const inM = d.slice(0, 7) === calMonth;
    if (inM && info.sched) schedCount++;
    if (inM && info.e && info.e.type === 'work') worked += Number(info.e.hours) || 0;
    let tag = '';
    if (info.hol) tag += `<div class="tag purple">${esc(info.hol)}</div>`;
    if (info.e) {
      if (info.e.type === 'work') tag = `<div class="h">${isOpen(info.e) && !(Number(info.e.hours) > 0) ? 'in' : hrs(info.e.hours) + 'h'}</div>` + tag + (info.e.note ? '<div class="tag">📝</div>' : '');
      else tag += `<div class="tag ${info.e.type === 'calloff' ? 'red' : 'purple'}">${TYPE_LABEL[info.e.type]}</div>`;
    } else if (info.sched) tag += `<div class="tag accent">${esc(shiftLbl().trim() || 'Sched')}</div>`;
    cells += `<div class="c ${inM ? '' : 'out'} ${info.sched ? 'sch' : ''} ${d === t ? 'td' : ''}" data-d="${d}"><div class="n">${Number(d.slice(8))}</div>${paydays.has(d) ? '<span class="pay">💵</span>' : ''}${tag}</div>`;
  }
  $('#main').innerHTML = `
  <div class="pnav"><button id="pm">‹</button><div class="mid"><b>${MONTH[m - 1]} ${y}</b><small>${schedCount} scheduled days · ${hrs(worked)} hrs logged</small></div><button id="nm">›</button></div>
  <div class="row" style="margin-bottom:10px"><button class="btn" id="ctoday">Today</button><select class="f" id="cy" style="flex:1">${Array.from({ length: 12 }, (_, i) => (+today().slice(0, 4)) - 9 + i).reverse().map(x => `<option ${x === y ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
  <div class="cal">${cells}</div>
  <div class="legend"><span><i style="background:#173040"></i>Scheduled${esc(shiftLbl())}</span><span><b class="green">8h</b> hours worked</span><span>💵 payday</span></div>
  <div class="card" style="margin-top:14px"><h2>Your rotation</h2>${S.rotation.map((w, i) => `<div style="margin-bottom:6px"><b>Week ${i + 1}:</b> ${w.map(x => DOW[x]).join(', ')}</div>`).join('')}<p class="note">Tap any day to log hours. Change the rotation in Settings.</p></div>
  <button class="btn pri wide" id="gocmp">⚖️ Compare schedules</button>`;
  const shift = n => { const dt = new Date(Date.UTC(y, m - 1 + n, 1)); calMonth = dt.toISOString().slice(0, 7); render(); };
  $('#pm').onclick = () => shift(-1); $('#nm').onclick = () => shift(1);
  $('#gocmp').onclick = () => { view = 'compare'; render(); window.scrollTo(0, 0); };
  $('#ctoday').onclick = () => { calMonth = today().slice(0, 7); render(); };
  $('#cy').onchange = e => { calMonth = e.target.value + calMonth.slice(4); render(); };
  document.querySelectorAll('.cal .c').forEach(el => el.onclick = () => openDay(el.dataset.d));
}

// ---------- HISTORY ----------
let histYear = null, histQuery = '';
function renderHistory() {
  const t = today();
  const keys = Object.keys(db.entries).sort();
  const years = [...new Set([t.slice(0, 4), ...keys.map(k => k.slice(0, 4))])].sort().reverse();
  if (!histYear) histYear = t.slice(0, 4);
  const y = histYear;
  const inY = keys.filter(k => k.startsWith(y));
  const cnt = ty => inY.filter(k => db.entries[k].type === ty).length;
  const workedHrs = inY.reduce((a, k) => a + (db.entries[k].type === 'work' ? Number(db.entries[k].hours) || 0 : 0), 0);
  const showMoney = true, PD = P.periodWeeks(S) * 7;
  // pay periods whose payday is in this year
  let rows = '', otY = 0, grossY = 0, netY = 0;
  const cur = P.periodFor(S, t);
  let s0 = P.periodFor(S, `${y}-12-31`).start; if (s0 > cur.start) s0 = cur.start;
  for (let st = s0, guard = 0; guard < 400; st = P.addDays(st, -PD), guard++) {
    const per = P.periodFor(S, st);
    if (per.payday.slice(0, 4) < y) break;
    if (per.payday.slice(0, 4) > y) continue;
    const c = P.periodCheck(S, st, db.entries);
    if (!c.hours.worked && !c.paidHours) continue;
    otY += c.overtime; grossY += c.gross; const act = db.actuals[st]; netY += act ?? c.net;
    rows += `<div data-s="${st}" style="display:flex;justify-content:space-between;gap:8px;padding:12px 4px;border-bottom:1px solid var(--line);cursor:pointer"><div><b>${md(per.start)} – ${md(per.end)}</b><br><small class="muted">Paid ${nice(per.payday)}</small><br><small>${hrs(c.hours.worked)} hrs worked · <span class="orange">${hrs(c.overtime)} OT</span></small>${(x => !x ? '' : x.short ? `<br><small class="red">⚠ stub short about ${money(x.owed)}</small>` : `<br><small class="green">✓ stub checked</small>`)(stubDiff(st, c))}</div>${showMoney ? `<div style="text-align:right"><b class="green">${money(act ?? c.net)}</b><br><small class="muted">${act != null ? 'actual' : 'estimate'}</small></div>` : ''}</div>`;
  }
  let found = '';
  if (histQuery.trim().length > 1) {
    const q = histQuery.toLowerCase();
    const hits = keys.filter(k => { const e = db.entries[k]; return ((e.note || '') + ' ' + (e.area || '') + ' ' + TYPE_LABEL[e.type]).toLowerCase().includes(q); }).reverse().slice(0, 100);
    found = `<div class="card"><h2>${hits.length >= 100 ? '100+' : hits.length} found</h2>${hits.map(k => { const e = db.entries[k]; return `<div data-d="${k}" style="padding:10px 4px;border-bottom:1px solid var(--line);cursor:pointer"><b>${nice(k)}, ${k.slice(0, 4)}</b> — ${TYPE_LABEL[e.type]}${e.hours != null && e.type !== 'calloff' ? ' ' + hrs(e.hours) + ' hrs' : ''}<br><small class="muted">${esc([e.area, e.note].filter(Boolean).join(' · '))}</small></div>`; }).join('')}</div>`;
  }
  $('#main').innerHTML = `
  <div class="field"><input class="f" id="hq" placeholder="🔍 Search notes and areas…" value="${esc(histQuery)}"></div>
  ${found}
  <div class="row" style="margin-bottom:12px"><label class="muted">Year</label><select class="f" id="hy" style="flex:1">${years.map(x => `<option ${x === y ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
  <div class="card"><div class="label">${y} at a glance</div>
    <div class="grid3" style="margin-top:8px">
      <div class="tile"><b>${cnt('work')}</b><small>Days worked</small></div>
      <div class="tile"><b>${hrs(Math.round(workedHrs))}</b><small>Hours worked</small></div>
      <div class="tile"><b class="orange">${hrs(Math.round(otY))}</b><small>OT hours (est.)</small></div>
      <div class="tile"><b class="red">${cnt('calloff')}</b><small>Call-offs</small></div>
      <div class="tile"><b class="purple">${cnt('vacation')}</b><small>Vacation days</small></div>
      <div class="tile"><b class="purple">${cnt('holidayoff')}</b><small>Paid holidays off</small></div>
    </div>
    ${showMoney ? `<div class="grid2" style="margin-top:10px"><div class="tile"><b style="font-size:22px">${money(grossY)}</b><small>Gross (est.)</small></div><div class="tile"><b style="font-size:22px" class="green">${money(netY)}</b><small>Take-home</small></div></div>` : ''}
  </div>
  ${vacationCard(y, inY)}
  ${calloffCard(keys)}
  <div class="card"><h2>Pay periods</h2>${rows || '<p class="muted">Nothing logged.</p>'}</div>`;
  const cm = $('#comonths'); if (cm) cm.onchange = () => { const v = parseInt(cm.value, 10); setS('calloffMonths', v > 0 ? v : 12); };
  const vd = $('#vacdays'); if (vd) vd.onchange = () => { const v = parseFloat(vd.value); const all = Object.assign({}, S.vacationDays || {}); if (isNaN(v)) delete all[y]; else all[y] = v; setS('vacationDays', all); };
  const hq = $('#hq'); hq.oninput = () => { histQuery = hq.value; const pos = hq.selectionStart; render(); const n = $('#hq'); n.focus(); n.setSelectionRange(pos, pos); };
  $('#hy').onchange = e => { histYear = e.target.value; render(); };
  document.querySelectorAll('[data-s]').forEach(el => el.onclick = () => { periodStart = el.dataset.s; view = 'check'; render(); window.scrollTo(0, 0); });
  document.querySelectorAll('#main [data-d]').forEach(el => el.onclick = () => openDay(el.dataset.d));
}

function vacationCard(y, inY) {
  const t = today();
  const vac = inY.filter(k => db.entries[k].type === 'vacation');
  const used = vac.filter(k => k <= t).length, coming = vac.length - used;
  const allow = (S.vacationDays || {})[y];
  const left = allow != null ? allow - vac.length : null;
  return `<div class="card"><h2>Vacation ${y}</h2>
    <div class="grid3">
      <div class="tile"><b class="purple">${used}</b><small>Days used</small></div>
      <div class="tile"><b>${coming}</b><small>Days scheduled</small></div>
      <div class="tile"><b class="${left == null ? 'muted' : left < 0 ? 'red' : 'green'}">${left == null ? '?' : hrs(left)}</b><small>Days left</small></div>
    </div>
    <div class="field" style="margin:12px 0 0"><label>Vacation days you get in ${y}</label><input class="f" id="vacdays" type="number" step="0.5" inputmode="decimal" placeholder="Type your days for ${y}" value="${allow ?? ''}"></div>
    ${left != null && left < 0 ? `<p class="note red">You have ${hrs(-left)} more vacation days logged than you get.</p>` : ''}</div>`;
}

function addMonths(d, n) { const [y, m, dd] = d.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 + n, 1)); const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate(); return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(Math.min(dd, last)).padStart(2, '0')}`; }
function calloffCard(keys) {
  const t = today(), months = S.calloffMonths || 12, from = addMonths(t, -months);
  const list = keys.filter(k => k > from && k <= t && db.entries[k].type === 'calloff').reverse();
  return `<div class="card"><h2>Call-offs, last ${months} months</h2>
    <div class="tile"><b class="red">${list.length}</b><small>Total</small></div>
    <div class="row" style="margin:12px 0 4px"><label class="muted" style="flex:1">Months to count back</label><input class="f" id="comonths" type="number" step="1" inputmode="numeric" value="${months}" style="width:110px"></div>
    ${list.length ? list.map(k => { const e = db.entries[k]; return `<div data-d="${k}" style="padding:10px 4px;border-top:1px solid var(--line);cursor:pointer"><b>${nice(k)}, ${k.slice(0, 4)}</b>${e.note ? ' — ' + esc(e.note) : ''}<br><small class="muted">Drops off ${nice(addMonths(k, months))}, ${addMonths(k, months).slice(0, 4)}</small></div>`; }).join('') : '<p class="muted" style="margin:10px 0 0">None in that time.</p>'}</div>`;
}

// ---------- COMPARE SCHEDULES ----------
function simSchedule(o) {
  const n = o.rotation.length, W = P.periodWeeks(S), start = '2030-01-06';   // a Sunday; holidays are left out below
  const gcd = (a, b) => b ? gcd(b, a % b) : a, cyc = n * W / gcd(n, W);        // weeks until the rotation and the pay period line up again
  const s2 = Object.assign({}, S, { rate: P.rateFor(S, today()), rateChanges: [], rotation: o.rotation, shiftHours: o.shiftHours, dailyOT: o.dailyOT, dailyOTChanges: [], holidays: [], rotationStart: P.addDays(start, -7 * cyc), payPeriodStart: start });
  const a = { net: 0, gross: 0, reg: 0, ot: 0, sun: 0, worked: 0 };
  const checks = cyc / W;
  for (let p = 0; p < checks; p++) { const c = P.periodCheck(s2, P.addDays(start, p * W * 7), {}, { projectFrom: s2.rotationStart }); a.net += c.net; a.gross += c.gross; a.reg += c.hours.reg; a.ot += c.hours.ot; a.sun += c.hours.sun; a.worked += c.hours.worked; }
  for (const k in a) a[k] /= checks;
  let days = 0, sats = 0, suns = 0, wkOff = 0;
  for (let w = 0; w < n; w++) { const r = o.rotation[w], nx = o.rotation[(w + 1) % n]; days += r.length; if (r.includes(6)) sats++; if (r.includes(0)) suns++; if (!r.includes(6) && !nx.includes(0)) wkOff++; }
  return Object.assign(a, { n, W, daysPerWeek: days / n, sats, suns, wkOff });
}
function renderCompare() {
  $('#title').textContent = 'Compare schedules';
  const cur = { name: 'What you work now', rotation: S.rotation, shiftHours: S.shiftHours, dailyOT: P.dailyOTFor(S, today()) };
  const opts = (S.compare || []).map(o => ({ ...o, rotation: o.rotation.map(w => w.slice()) }));
  const base = simSchedule(cur);
  const card = (o, r, i) => {
    const diff = i == null ? null : r.net - base.net;
    return `<div class="card">
      ${i == null ? `<h2>${esc(o.name)}</h2>` : `<div class="row" style="margin-bottom:10px"><input class="f" data-cn="${i}" value="${esc(o.name)}" style="flex:1;font-weight:700"><button class="btn" data-cdel="${i}">✕</button></div>`}
      <div class="label">Typical check (${r.W === 1 ? 'every week' : 'every 2 weeks'})</div>
      <div class="big green" style="font-size:38px">${money(r.net)}</div>
      <div class="muted">take-home · <b style="color:var(--text)">${money(r.gross)}</b> gross · about ${money(r.gross * 52 / r.W)} a year gross</div>
      ${diff == null ? '' : `<div style="font-size:19px;margin-top:6px" class="${diff >= 0 ? 'green' : 'red'}"><b>${diff >= 0 ? '+' : ''}${money(diff)}</b> a check compared to now</div>`}
      <div class="grid3" style="margin-top:12px">
        <div class="tile"><b>${hrs(r.worked / r.W)}</b><small>Hours a week (average)</small></div>
        <div class="tile"><b class="orange">${hrs(r.ot + r.sun)}</b><small>Overtime hours per check${r.sun ? `<br>(${hrs(r.sun)} Sunday)` : ''}</small></div>
        <div class="tile"><b>${hrs(r.daysPerWeek)}</b><small>Days a week (average)</small></div>
      </div>
      <p style="margin:12px 0 0">In a ${r.n}-week rotation: <b>${r.suns}</b> Sunday${r.suns === 1 ? '' : 's'} worked, <b>${r.sats}</b> Saturday${r.sats === 1 ? '' : 's'} worked, <b>${r.wkOff}</b> full weekend${r.wkOff === 1 ? '' : 's'} off.</p>
      ${i == null ? `<p class="note">${hrs(o.shiftHours)}-hour shifts${o.dailyOT > 0 ? `, overtime after ${hrs(o.dailyOT)} hours a day` : ''}. ${o.rotation.map((w, j) => `Week ${j + 1}: ${w.map(x => DOW[x]).join(', ') || 'off'}`).join(' · ')}</p>` : `
      <div class="fg" style="margin-top:12px"><div class="field"><label>Hours per shift</label><input class="f" type="number" step="0.25" inputmode="decimal" data-ch="${i}" value="${o.shiftHours}"></div><div class="field"><label>Overtime after hrs/day (0 = none)</label><input class="f" type="number" step="0.25" inputmode="decimal" data-co="${i}" value="${o.dailyOT}"></div></div>
      ${o.rotation.map((w, j) => `<div style="margin:8px 0 4px"><b>Week ${j + 1}</b></div><div class="row" style="flex-wrap:wrap;gap:6px">${DOW.map((nm, d) => `<label class="pill" style="padding:8px 10px;font-size:16px"><input type="checkbox" data-cw="${i}" data-cj="${j}" data-cd="${d}" ${w.includes(d) ? 'checked' : ''}> ${nm}</label>`).join('')}</div>`).join('')}
      <div class="row" style="margin-top:10px"><button class="btn" data-caw="${i}">+ Add week</button>${o.rotation.length > 1 ? `<button class="btn" data-crw="${i}">− Remove last week</button>` : ''}</div>`}
    </div>`;
  };
  $('#main').innerHTML = `<button class="btn wide" id="cback" style="margin-bottom:12px">‹ Back to schedule</button>
    <p class="note" style="margin-top:0">Put in each schedule you are offered and see what a typical check looks like next to what you work now. Uses your pay rate, overtime rules and deductions from Settings.</p>
    ${card(cur, base, null)}
    ${opts.map((o, i) => card(o, simSchedule(o), i)).join('')}
    <button class="btn pri wide" id="cadd">+ Add a schedule to compare</button>
    <p class="note">These are plain weeks: every scheduled shift worked, nothing extra, no holidays, vacation or call-offs.</p>`;
  const save = o => setS('compare', o);
  $('#cback').onclick = () => { view = 'cal'; render(); window.scrollTo(0, 0); };
  $('#cadd').onclick = () => save([...opts, { name: 'Option ' + (opts.length + 1), shiftHours: cur.shiftHours, dailyOT: cur.dailyOT, rotation: cur.rotation.map(w => w.slice()) }]);
  const q = (sel, ev, fn) => document.querySelectorAll(sel).forEach(el => el[ev] = () => fn(el, el.dataset));
  q('[data-cn]', 'onchange', (el, d) => { opts[+d.cn].name = el.value || 'Option ' + (+d.cn + 1); save(opts); });
  q('[data-cdel]', 'onclick', (el, d) => { opts.splice(+d.cdel, 1); save(opts); });
  q('[data-ch]', 'onchange', (el, d) => { const o = opts[+d.ch], v = parseFloat(el.value); if (!(v > 0)) return render(); o.shiftHours = v; save(opts); });
  q('[data-co]', 'onchange', (el, d) => { const v = parseFloat(el.value); opts[+d.co].dailyOT = v > 0 ? v : 0; save(opts); });
  q('[data-cw]', 'onchange', (el, d) => { const o = opts[+d.cw], w = o.rotation[+d.cj], dd = +d.cd; o.rotation[+d.cj] = el.checked ? [...new Set([...w, dd])].sort() : w.filter(x => x !== dd); save(opts); });
  q('[data-caw]', 'onclick', (el, d) => { const o = opts[+d.caw]; o.rotation.push(o.rotation[o.rotation.length - 1].slice()); save(opts); });
  q('[data-crw]', 'onclick', (el, d) => { opts[+d.crw].rotation.pop(); save(opts); });
}

// ---------- FIRST RUN ----------
function renderSetup() {
  $('#title').textContent = 'Work Hours';
  $('#main').innerHTML = `<div class="card"><h2>Welcome</h2>
    <p class="note" style="margin-top:0">Four things to get started. Everything else (overtime rules, schedule, holidays, deductions) is in Settings and can be changed any time. Your hours and pay stay on your own server.</p>
    <div class="field"><label>Your pay per hour</label><input class="f" id="su_rate" type="number" step="0.01" inputmode="decimal" placeholder="0.00"></div>
    <div class="field"><label>How often are you paid?</label><select class="f" id="su_w"><option value="1">Every week</option><option value="2" selected>Every 2 weeks</option></select></div>
    <div class="field"><label>Any day in a pay period you remember (the app finds the Sunday it starts on)</label><input class="f" id="su_ps" type="date" value="${today()}"></div>
    <div class="field"><label>Overtime after how many hours a week? (0 = none)</label><input class="f" id="su_ot" type="number" step="0.25" inputmode="decimal" value="40"></div>
    <button class="btn pri wide" id="su_go">Start</button><p id="su_err" class="red" style="margin:8px 0 0"></p></div>`;
  $('#su_go').onclick = () => {
    const rate = parseFloat($('#su_rate').value);
    if (!(rate > 0)) return $('#su_err').textContent = 'Type your hourly pay first';
    const ps = P.weekStart($('#su_ps').value || today());
    db.settings = Object.assign({}, db.settings || {}, { rate, payPeriodWeeks: +$('#su_w').value, payPeriodStart: ps, rotationStart: ps, weeklyOT: Math.max(0, parseFloat($('#su_ot').value) || 0), trackFrom: today(), setupDone: true });
    S = settings(); periodStart = P.periodFor(S, today()).start; persist(); toast('Ready. More rules are in Settings.');
  };
}

// ---------- SETTINGS ----------
function renderSettings() {
  const num = (k, label, step = '0.01') => `<div class="field"><label>${label}</label><input class="f" data-k="${k}" type="number" step="${step}" inputmode="decimal" value="${S[k]}"></div>`;
  const txt = (k, label, type = 'text', ph = '') => `<div class="field"><label>${label}</label><input class="f" data-k="${k}" data-s="1" type="${type}" placeholder="${ph}" value="${esc(S[k])}"></div>`;
  const sel = (k, label, opts) => `<div class="field"><label>${label}</label><select class="f" data-sel="${k}">${opts.map(([v, t]) => `<option value="${v}" ${String(S[k]) === String(v) ? 'selected' : ''}>${t}</option>`).join('')}</select></div>`;
  const chk = (k, label) => `<label class="row" style="gap:12px;margin:10px 0;font-size:17px"><input type="checkbox" data-chk="${k}" ${S[k] ? 'checked' : ''} style="width:26px;height:26px;flex:none"> ${label}</label>`;
  const lines = S.lines || [];
  $('#main').innerHTML = `
  <div class="card"><h2>Pay</h2><div class="fg">${num('rate', 'Pay per hour')}${txt('currency', 'Currency symbol')}${num('otMult', 'Overtime ×')}${num('bonusPct', 'Bonus or incentive % (0 = none)')}${num('vacationRate', 'Vacation pay per hour (0 = same)')}</div>
    <label class="muted" style="font-size:15px">Raises: add a line when your hourly pay changes. The rate above is used for every day before the first raise date, so old checks stay right.</label>
    ${(S.rateChanges || []).map((c, i) => `<div class="row" style="margin:6px 0"><span class="muted">From</span><input class="f" type="date" data-rc="${i}" value="${c.from}" style="flex:1.4"><input class="f" type="number" step="0.01" inputmode="decimal" data-rr="${i}" value="${c.rate}" style="flex:.9"><button class="btn" data-rdel="${i}">✕</button></div>`).join('')}
    <button class="btn" id="addrc" style="margin-top:6px">+ Add a raise</button></div>
  <div class="card"><h2>Overtime rules</h2><p class="note" style="margin-top:0">Set these the way your job pays. A 0 turns a rule off.</p>
    <div class="fg">${num('weeklyOT', 'Overtime after hours a week', '0.25')}${num('dailyOT', 'Overtime after hours a day', '0.25')}${num('sundayMult', 'Sunday pay × (0 = normal day)')}${num('addedShiftMult', 'Added-shift pay × (0 = none)')}${num('guaranteeHours', 'Minimum hours paid per shift', '0.25')}</div>
    ${chk('sixthDay', '6th and 7th day worked in a row are paid at the overtime rate')}
    <label class="muted" style="font-size:15px">If your daily overtime rule changes (for example moving from 8-hour to 10-hour shifts), add a line with the date it changed.</label>
    ${(S.dailyOTChanges || []).map((c, i) => `<div class="row" style="margin:6px 0"><span class="muted">From</span><input class="f" type="date" data-oc="${i}" value="${c.from}" style="flex:1.4"><input class="f" type="number" step="0.25" data-oh="${i}" value="${c.hours}" style="flex:.7"><span class="muted">hrs</span><button class="btn" data-odel="${i}">✕</button></div>`).join('')}
    <button class="btn" id="addoc">+ Add change</button></div>
  <div class="card"><h2>Time clock</h2><div class="fg">${sel('roundMinutes', 'Round clock times to', [[0, 'Exact minutes'], [5, '5 minutes'], [6, '6 minutes (tenths)'], [15, '15 minutes'], [30, '30 minutes']])}${sel('roundMode', 'Rounding', [['nearest', 'Nearest'], ['down', 'Always down'], ['up', 'Always up']])}</div><p class="note">${roundTxt()}</p></div>
  <div class="card"><h2>Schedule</h2><div class="fg">${txt('shiftStart', 'Shift start', 'text', '7 AM')}${txt('shiftEnd', 'Shift end', 'text', '3 PM')}${num('shiftHours', 'Hours per shift', '0.25')}${txt('rotationStart', 'A "Week 1" Sunday', 'date')}</div>
    ${S.rotation.map((w, i) => `<div style="margin:10px 0 4px"><b>Week ${i + 1}</b></div><div class="row" style="flex-wrap:wrap;gap:6px">${DOW.map((n, j) => `<label class="pill" style="padding:8px 10px;font-size:16px"><input type="checkbox" data-rw="${i}" data-rd="${j}" ${w.includes(j) ? 'checked' : ''}> ${n}</label>`).join('')}</div>`).join('')}
    <div class="row" style="margin-top:10px"><button class="btn" id="addw">+ Add week</button>${S.rotation.length > 1 ? '<button class="btn" id="delw">− Remove last week</button>' : ''}</div>
    <p class="note">Work the same days every week? Leave one week. On a rotating schedule, add a week for each step of the rotation.</p></div>
  <div class="card"><h2>Pay periods</h2><div class="fg">${sel('payPeriodWeeks', 'Paid', [[1, 'Every week'], [2, 'Every 2 weeks']])}${txt('payPeriodStart', 'A pay period start', 'date')}${num('payLagDays', 'Days from period end to payday', '1')}</div><p class="note">Pay periods run Sunday to Saturday. If payday lands on a weekend or holiday, it moves to the work day before.</p></div>
  <div class="card"><h2>Holidays and time off</h2><div class="fg">${num('holidayMult', 'Holiday worked ×')}${num('holidayOffHours', 'Hours paid for a holiday off', '0.25')}${num('leaveHours', 'Hours paid for a vacation or leave day', '0.25')}</div>
    ${chk('holidayCountsForOT', 'Paid holiday hours count toward weekly overtime')}
    <div id="hols">${S.holidays.slice().sort((a, b) => a.date.localeCompare(b.date)).map(h => `<div class="row" style="margin-bottom:8px"><input class="f" type="date" data-hd="${h.date}" value="${h.date}" style="flex:1"><input class="f" data-hn="${h.date}" value="${esc(h.name)}" style="flex:1.3"><button class="btn" data-hdel="${h.date}">✕</button></div>`).join('') || '<p class="muted">No holidays yet.</p>'}</div>
    <div class="row" style="flex-wrap:wrap"><button class="btn" id="addh">+ Add holiday</button><button class="btn" id="addus">+ US federal holidays for</button><input class="f" id="usy" type="number" value="${today().slice(0, 4)}" style="width:110px"></div></div>
  <div class="card"><h2>Deductions and taxes</h2><p class="note" style="margin-top:0">Copy these from a recent pay stub so the take-home estimate is close. Tax lines are figured on your pay after the before-tax lines. Percent lines are a percent of the check, so they are estimates.</p>
    ${lines.map((l, i) => `<div style="border-top:1px solid var(--line);padding:10px 0"><div class="row" style="margin-bottom:6px"><input class="f" data-ln="${i}" value="${esc(l.name)}" style="flex:1"><button class="btn" data-ldel="${i}">✕</button></div>
      <div class="row"><select class="f" data-lg="${i}" style="flex:1.2">${[['pre', 'Before tax'], ['tax', 'Tax'], ['post', 'After tax']].map(([v, t]) => `<option value="${v}" ${l.group === v ? 'selected' : ''}>${t}</option>`).join('')}</select><select class="f" data-lk="${i}" style="flex:1.2">${[['pct', '% of pay'], ['fixed', 'Same every check'], ['perHour', 'Per paid hour']].map(([v, t]) => `<option value="${v}" ${l.kind === v ? 'selected' : ''}>${t}</option>`).join('')}</select><input class="f" data-la="${i}" type="number" step="0.001" inputmode="decimal" value="${l.amount}" style="flex:.9"></div></div>`).join('') || '<p class="muted">Nothing yet. Without any lines, take-home equals gross.</p>'}
    <button class="btn" id="addl" style="margin-top:8px">+ Add a line</button></div>
  <div class="card"><h2>Password</h2><div id="pwbox"><p class="muted">Checking…</p></div></div>
  <div class="card"><h2>Backup</h2><p class="note">Your data saves on your server automatically (with daily backups). You can also download a copy.</p><div class="row"><button class="btn" id="exp">Download backup</button><label class="btn">Restore<input type="file" id="imp" accept=".json" hidden></label></div>
  <button class="btn wide" id="reset" style="margin-top:12px">Reset settings to defaults (keeps your hours)</button>
  ${window.RCAndroid ? '<button class="btn wide" id="chgSrv" style="margin-top:12px">Change server address</button>' : ''}</div>`;

  const set = (k, v) => { db.settings = Object.assign({}, S, db.settings || {}, { [k]: v }); persist(); };
  document.querySelectorAll('[data-k]').forEach(el => el.onchange = () => set(el.dataset.k, el.dataset.s ? el.value : parseFloat(el.value) || 0));
  document.querySelectorAll('[data-sel]').forEach(el => el.onchange = () => set(el.dataset.sel, isNaN(+el.value) ? el.value : +el.value));
  document.querySelectorAll('[data-chk]').forEach(el => el.onchange = () => set(el.dataset.chk, el.checked));
  const ocs = () => (S.dailyOTChanges || []).map(c => ({ ...c }));
  document.querySelectorAll('[data-oc]').forEach(el => el.onchange = () => { const o = ocs(); o[+el.dataset.oc].from = el.value; set('dailyOTChanges', o); });
  document.querySelectorAll('[data-oh]').forEach(el => el.onchange = () => { const o = ocs(); o[+el.dataset.oh].hours = parseFloat(el.value) || 0; set('dailyOTChanges', o); });
  document.querySelectorAll('[data-odel]').forEach(el => el.onclick = () => { const o = ocs(); o.splice(+el.dataset.odel, 1); set('dailyOTChanges', o); });
  const rcs = () => (S.rateChanges || []).map(c => ({ ...c }));
  document.querySelectorAll('[data-rc]').forEach(el => el.onchange = () => { const o = rcs(); o[+el.dataset.rc].from = el.value; set('rateChanges', o); });
  document.querySelectorAll('[data-rr]').forEach(el => el.onchange = () => { const o = rcs(); o[+el.dataset.rr].rate = parseFloat(el.value) || 0; set('rateChanges', o); });
  document.querySelectorAll('[data-rdel]').forEach(el => el.onclick = () => { const o = rcs(); o.splice(+el.dataset.rdel, 1); set('rateChanges', o); });
  $('#addrc').onclick = () => set('rateChanges', [...rcs(), { from: today(), rate: P.rateFor(S, today()) }]);
  $('#addoc').onclick = () => set('dailyOTChanges', [...ocs(), { from: today(), hours: P.dailyOTFor(S, today()) || S.shiftHours }]);
  document.querySelectorAll('[data-rw]').forEach(el => el.onchange = () => { const rot = S.rotation.map(w => w.slice()); const w = rot[+el.dataset.rw], d = +el.dataset.rd; if (el.checked) { if (!w.includes(d)) w.push(d); w.sort(); } else rot[+el.dataset.rw] = w.filter(x => x !== d); set('rotation', rot); });
  $('#addw').onclick = () => set('rotation', [...S.rotation, S.rotation[S.rotation.length - 1].slice()]);
  const dw = $('#delw'); if (dw) dw.onclick = () => set('rotation', S.rotation.slice(0, -1));
  const hols = () => S.holidays.map(h => ({ ...h }));
  document.querySelectorAll('[data-hd]').forEach(el => el.onchange = () => set('holidays', hols().map(h => h.date === el.dataset.hd ? { ...h, date: el.value } : h)));
  document.querySelectorAll('[data-hn]').forEach(el => el.onchange = () => set('holidays', hols().map(h => h.date === el.dataset.hn ? { ...h, name: el.value } : h)));
  document.querySelectorAll('[data-hdel]').forEach(el => el.onclick = () => set('holidays', hols().filter(h => h.date !== el.dataset.hdel)));
  $('#addh').onclick = () => { if (hols().some(h => h.date === today())) return toast('Today is already on the list'); set('holidays', [...hols(), { date: today(), name: 'Holiday' }]); };
  $('#addus').onclick = () => { const y = parseInt($('#usy').value, 10); if (!(y > 1990 && y < 2200)) return toast('Type a year'); const have = new Set(hols().map(h => h.date)); const add = P.usHolidays(y).filter(h => !have.has(h.date)); set('holidays', [...hols(), ...add]); toast(add.length ? `Added ${add.length} holidays for ${y}` : 'Those are already on the list'); };
  const ls = () => (S.lines || []).map(l => ({ ...l }));
  const ledit = (attr, fn) => document.querySelectorAll(`[data-${attr}]`).forEach(el => el.onchange = () => { const l = ls(); fn(l[+el.dataset[attr]], el); set('lines', l); });
  ledit('ln', (l, el) => l.name = el.value); ledit('lg', (l, el) => l.group = el.value); ledit('lk', (l, el) => l.kind = el.value); ledit('la', (l, el) => l.amount = parseFloat(el.value) || 0);
  document.querySelectorAll('[data-ldel]').forEach(el => el.onclick = () => { const l = ls(); l.splice(+el.dataset.ldel, 1); set('lines', l); });
  $('#addl').onclick = () => set('lines', [...ls(), { name: 'New line', group: 'tax', kind: 'pct', amount: 0 }]);
  drawPassword();
  if ($('#chgSrv')) $('#chgSrv').onclick = () => window.RCAndroid.changeServer();
  $('#exp').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(db, null, 1)], { type: 'application/json' })); a.download = `work-hours-backup-${today()}.json`; a.click(); };
  $('#imp').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { const d = JSON.parse(await f.text()); if (!d.entries) throw 0; db = { settings: d.settings, entries: d.entries, actuals: d.actuals || {} }; persist(); toast('Restored'); } catch { toast('That file is not a Work Hours backup'); } };
  $('#reset').onclick = e => { const b = e.target; if (b.dataset.sure) { db.settings = null; persist(); toast('Settings reset'); } else { b.dataset.sure = 1; b.textContent = 'Tap again to reset settings'; b.style.background = 'var(--red)'; } };
}

async function drawPassword() {
  const box = $('#pwbox'); if (!box) return;
  let has = false;
  try { has = (await fetch('api/auth', { cache: 'no-store' }).then(r => r.json())).hasPassword; } catch { box.innerHTML = '<p class="muted">Can\'t reach the server right now.</p>'; return; }
  if ($('#pwbox') !== box) return;   // the screen was redrawn while we were waiting; the newer draw will fill it in
  box.innerHTML = `<p class="note" style="margin-top:0">${has ? 'A password is set. Each phone or computer asks for it once, then stays signed in.' : 'No password yet. Anyone who can reach this server can open this app and see your pay. Set one here: only a scrambled copy is kept on your server.'}</p>
    ${has ? '<div class="field"><label>Current password</label><input class="f" id="pwc" type="password" autocomplete="current-password"></div>' : ''}
    <div class="fg"><div class="field"><label>${has ? 'New password' : 'Password'}</label><input class="f" id="pw1" type="password" autocomplete="new-password"></div><div class="field"><label>Type it again</label><input class="f" id="pw2" type="password" autocomplete="new-password"></div></div>
    <div class="row"><button class="btn pri" id="pwsave" style="flex:1">${has ? 'Change password' : 'Set password'}</button>${has ? '<button class="btn" id="pwoff">Remove</button>' : ''}</div><p id="pwerr" class="red" style="margin:8px 0 0"></p>`;
  const send = async password => {
    const r = await fetch('api/password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ current: $('#pwc') ? $('#pwc').value : '', password }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { $('#pwerr').textContent = j.error || 'That did not work'; return; }
    toast(password ? 'Password saved' : 'Password removed'); drawPassword();
  };
  $('#pwsave').onclick = () => { const a = $('#pw1').value, b = $('#pw2').value; if (a.length < 6) return $('#pwerr').textContent = 'Use at least 6 characters'; if (a !== b) return $('#pwerr').textContent = 'The two passwords don\'t match'; send(a); };
  const off = $('#pwoff'); if (off) off.onclick = () => send('');
}

function toast(msg) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 1600); }

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
boot();
