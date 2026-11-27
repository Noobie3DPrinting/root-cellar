// Root Cellar Work Hours: pay engine (shared by the browser app and the tests).
// Every rule here is a setting. Nothing about any one employer, contract, state or country is built in.
(function (root) {
  const DAY = 86400000;

  const DEFAULT_SETTINGS = {
    setupDone: false,
    trackFrom: '',            // the day you started using the app; scheduled days before it are not flagged as missing
    currency: '$',
    // pay
    rate: 0,                  // straight-time pay per hour
    rateChanges: [],          // raises: [{ from: 'YYYY-MM-DD', rate }]
    otMult: 1.5,              // overtime multiplier
    bonusPct: 0,              // bonus / incentive % added on top of worked earnings (0 = none)
    // overtime rules (0 turns a rule off)
    weeklyOT: 40,             // overtime after this many hours in a week
    dailyOT: 0,               // overtime after this many hours in a day
    dailyOTChanges: [],       // [{ from, hours }] when the daily rule changes (for example moving from 8s to 10s)
    sundayMult: 0,            // premium multiplier for Sunday hours (0 = Sunday is a normal day)
    sixthDay: false,          // 6th and 7th day worked in a row are paid at the overtime rate
    addedShiftMult: 0,        // premium for a shift added after the schedule was posted (0 = no such rule)
    guaranteeHours: 0,        // minimum hours paid when you report for a shift (0 = none)
    // holidays and time off
    holidayMult: 1.5,         // multiplier for hours worked on a holiday
    holidayOffHours: 8,       // hours paid for a holiday you don't work (0 = unpaid)
    holidayCountsForOT: false,// paid holiday hours count toward weekly overtime
    leaveHours: 8,            // hours paid for a vacation or paid-leave day
    vacationRate: 0,          // vacation pay per hour (0 = same as straight time)
    holidays: [],             // [{ date, name }]
    // time clock
    roundMinutes: 0,          // clock times round to this many minutes (0 = exact)
    roundMode: 'nearest',     // 'nearest', 'down' or 'up'
    // schedule: weeks repeat starting at rotationStart (a Sunday). Each entry = days of the week worked (0 = Sunday)
    shiftHours: 8,
    shiftStart: '',
    shiftEnd: '',
    rotationStart: '2026-01-04',
    rotation: [[1, 2, 3, 4, 5]],
    // pay periods: 1 or 2 weeks, Sunday to Saturday, paid payLagDays after the period ends
    payPeriodWeeks: 2,
    payPeriodStart: '2026-01-04',
    payLagDays: 6,
    // what comes out of the check. group: 'pre' (before tax), 'tax', 'post' (after tax)
    // kind: 'pct' (percent), 'fixed' (same every check), 'perHour' (per paid hour)
    lines: []
  };

  function r2(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }
  function parse(d) { const [y, m, dd] = d.split('-').map(Number); return Date.UTC(y, m - 1, dd); }
  function fmt(t) { return new Date(t).toISOString().slice(0, 10); }
  function addDays(d, n) { return fmt(parse(d) + n * DAY); }
  function dow(d) { return new Date(parse(d)).getUTCDay(); }
  function weekStart(d) { return addDays(d, -dow(d)); }
  function periodWeeks(s) { return Number(s.payPeriodWeeks) === 1 ? 1 : 2; }

  function holidayName(s, d) { const h = (s.holidays || []).find(x => x.date === d); return h ? h.name : null; }

  function rotationWeek(s, d) {
    const weeks = Math.floor((parse(weekStart(d)) - parse(weekStart(s.rotationStart))) / (7 * DAY));
    const n = s.rotation.length || 1;
    return ((weeks % n) + n) % n;
  }
  function isScheduled(s, d) { if (!s.rotation || !s.rotation.length) return false; return (s.rotation[rotationWeek(s, d)] || []).includes(dow(d)); }
  function dailyOTFor(s, d) {
    let h = Number(s.dailyOT) || 0;
    (s.dailyOTChanges || []).slice().sort((a, b) => a.from.localeCompare(b.from)).forEach(c => { if (d >= c.from) h = Number(c.hours) || 0; });
    return h;
  }
  // straight-time rate in effect on a date: s.rate until the first raise, then each raise from its date on
  function rateFor(s, d) {
    let r = Number(s.rate) || 0;
    (s.rateChanges || []).slice().sort((a, b) => a.from.localeCompare(b.from)).forEach(x => { if (d >= x.from && Number(x.rate) > 0) r = Number(x.rate); });
    return r;
  }

  function periodFor(s, d) {
    const len = periodWeeks(s) * 7;
    const base = weekStart(s.payPeriodStart);
    const idx = Math.floor((parse(d) - parse(base)) / (len * DAY));
    const start = addDays(base, idx * len);
    const end = addDays(start, len - 1);
    let payday = addDays(end, Number(s.payLagDays) || 0);
    for (let i = 0; i < 10 && (holidayName(s, payday) || dow(payday) === 0 || dow(payday) === 6); i++) payday = addDays(payday, dow(payday) === 1 ? -3 : -1);
    return { index: idx, start, end, payday, days: len };
  }

  // clock times -> paid minutes of the day, using the rounding rule in settings
  function roundClock(s, t) {
    const [a, b] = t.split(':').map(Number); const m = a * 60 + b, q = Number(s.roundMinutes) || 0;
    if (!q) return m;
    return (s.roundMode === 'down' ? Math.floor(m / q) : s.roundMode === 'up' ? Math.ceil(m / q) : Math.round(m / q)) * q;
  }
  function paidSpan(s, st, en) { let m = roundClock(s, en) - roundClock(s, st); if (m <= 0) m += 1440; return m / 60; }

  function entryFor(s, entries, d, opts) {
    let e = entries[d];
    const proj = opts.projectFrom && d >= opts.projectFrom;
    if (!e && proj && isScheduled(s, d)) e = { type: 'work', hours: s.shiftHours };
    // a coming holiday you aren't scheduled for
    if (!e && proj && holidayName(s, d) && !isScheduled(s, d) && Number(s.holidayOffHours) > 0) e = { type: 'holidayoff', hours: s.holidayOffHours };
    // clocked in but not out yet: the projection counts it as a full shift
    if (e && proj && e.type === 'work' && e.start && !e.end && !(Number(e.hours) > 0)) e = Object.assign({}, e, { hours: s.shiftHours });
    return e;
  }
  function countsAsDayWorked(s, entries, d, opts) {
    const e = entryFor(s, entries, d, opts);
    return !!(e && e.type === 'work' && Number(e.hours) > 0 && !e.added);
  }
  function weekHours(s, weekStartDate, entries, opts = {}) {
    const b = { reg: 0, ot: 0, sun: 0, hol: 0, holOff: 0, guar: 0, added: 0, vac: 0, other: 0, worked: 0 };
    const sunOn = Number(s.sundayMult) > 1, addOn = Number(s.addedShiftMult) > 1, guar = Number(s.guaranteeHours) || 0;
    let counted = 0;
    for (let i = 0; i < 7; i++) {
      const d = addDays(weekStartDate, i);
      const e = entryFor(s, entries, d, opts);
      if (!e) continue;
      const h = Number(e.hours) || 0;
      const has = e.hours != null && e.hours !== '';
      const hol = holidayName(s, d);
      const dOT = dailyOTFor(s, d);
      const cap = dOT > 0 ? dOT : Infinity;
      if (e.type === 'work' && h > 0) {
        b.worked += h;
        if (e.added && addOn) { b.added += h; continue; }   // added shift: premium on every hour, not counted toward overtime
        let sixth = false;
        if (s.sixthDay && !hol) { let prior = 0; for (let k = 1; k <= 6; k++) if (countsAsDayWorked(s, entries, addDays(d, -k), opts)) prior++; sixth = prior >= 5; }
        if (hol) {
          b.hol += h; counted += h;
        } else if (i === 0 && sunOn) {
          const first = Math.min(h, cap); b.sun += first; b.ot += h - first; counted += sixth ? 0 : first;
        } else if (sixth) {
          b.ot += h;
        } else {
          const r = Math.min(h, cap);
          b.reg += r; b.ot += h - r; counted += r;
        }
        if (guar && h < guar && !e.leftEarly) b.guar += guar - h;
      } else if (e.type === 'holidayoff') {
        const hh = has ? h : (Number(s.holidayOffHours) || 0); b.holOff += hh; if (s.holidayCountsForOT) counted += hh;
      } else if (e.type === 'leave') {
        b.other += has ? h : (Number(s.leaveHours) || 0);
      } else if (e.type === 'vacation') {
        b.vac += has ? h : (Number(s.leaveHours) || 0);
      }
    }
    // weekly overtime (only straight-time hours can move, so nothing is paid overtime twice)
    const wk = Number(s.weeklyOT) || 0;
    if (wk && counted > wk) { const move = Math.min(counted - wk, b.reg); b.reg -= move; b.ot += move; }
    return b;
  }

  // earnings + paid hours -> the whole check, using the lines from settings
  function check(s, earn, paidHours) {
    const gross = r2(earn.reduce((a, x) => a + x.amount, 0));
    const amt = (l, base) => !(gross > 0) ? 0 : l.kind === 'pct' ? r2(base * (Number(l.amount) || 0) / 100) : l.kind === 'perHour' ? r2(paidHours * (Number(l.amount) || 0)) : r2(Number(l.amount) || 0);
    const grp = g => (s.lines || []).filter(l => l && l.group === g);
    const pre = grp('pre').map(l => ({ name: l.name, amount: amt(l, gross) }));
    const sum = a => r2(a.reduce((t, x) => t + x.amount, 0));
    const taxable = Math.max(0, r2(gross - sum(pre)));
    const taxes = grp('tax').map(l => ({ name: l.name, amount: amt(l, l.onGross ? gross : taxable) }));
    const post = grp('post').map(l => ({ name: l.name, amount: amt(l, gross) }));
    const net = r2(gross - sum(pre) - sum(taxes) - sum(post));
    return { earn, gross, pre, taxes, post, preTotal: sum(pre), taxTotal: sum(taxes), postTotal: sum(post), net };
  }

  function periodCheck(s, periodStart, entries, opts = {}) {
    const n = periodWeeks(s);
    const weeks = []; for (let i = 0; i < n; i++) weeks.push(weekHours(s, addDays(periodStart, i * 7), entries, opts));
    const tot = { reg: 0, ot: 0, sun: 0, hol: 0, holOff: 0, guar: 0, added: 0, vac: 0, other: 0, worked: 0 };
    const amt = { reg: 0, ot: 0, sun: 0, hol: 0, holOff: 0, guar: 0, added: 0, other: 0 };
    const mult = { reg: 1, ot: s.otMult, sun: Number(s.sundayMult) || 1, hol: s.holidayMult, holOff: 1, guar: 1, added: Number(s.addedShiftMult) || 1, other: 1 };
    let bonus = 0, vacPay = 0;
    weeks.forEach((w, i) => {
      for (const k in tot) tot[k] += w[k];
      const R = rateFor(s, addDays(periodStart, i * 7));   // each week is paid at the rate in effect when that week starts
      let workedPay = 0;
      for (const k in amt) { const a = r2(w[k] * r2(R * mult[k])); amt[k] += a; workedPay += a; }
      bonus += r2(workedPay * (Number(s.bonusPct) || 0) / 100);
      vacPay += r2(w.vac * (Number(s.vacationRate) > 0 ? Number(s.vacationRate) : R));
    });
    const earn = [];
    const add = (name, k) => { if (tot[k] > 0) earn.push({ name, hours: tot[k], rate: r2(amt[k] / tot[k]), amount: r2(amt[k]) }); };
    add('Regular', 'reg');
    add('Overtime', 'ot');
    add('Sunday', 'sun');
    add('Holiday worked', 'hol');
    add('Added shift', 'added');
    add('Holiday', 'holOff');
    add('Minimum-hours guarantee', 'guar');
    if (tot.vac > 0) earn.push({ name: 'Vacation', hours: tot.vac, rate: r2(vacPay / tot.vac), amount: r2(vacPay) });
    add('Paid leave', 'other');
    if (bonus > 0) earn.push({ name: 'Bonus (' + s.bonusPct + '%)', hours: null, rate: null, amount: r2(bonus) });
    const paidHours = tot.reg + tot.ot + tot.sun + tot.hol + tot.holOff + tot.vac + tot.other + tot.guar + tot.added;
    const c = check(s, earn, paidHours);
    c.hours = tot; c.weeks = weeks; c.paidHours = paidHours;
    c.straight = tot.reg; c.overtime = tot.ot + tot.sun + tot.added; c.holidayHours = tot.hol;
    return c;
  }

  // Optional helper for the Settings screen: United States federal holidays for one year.
  function usHolidays(y) {
    const d = (m, day) => fmt(Date.UTC(y, m - 1, day));
    const nth = (m, wd, n) => { const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); return d(m, 1 + ((wd - first + 7) % 7) + (n - 1) * 7); };
    const last = (m, wd) => { const end = new Date(Date.UTC(y, m, 0)); return d(m, end.getUTCDate() - ((end.getUTCDay() - wd + 7) % 7)); };
    return [
      { date: d(1, 1), name: "New Year's Day" }, { date: nth(1, 1, 3), name: 'Martin Luther King Jr. Day' }, { date: nth(2, 1, 3), name: "Presidents' Day" },
      { date: last(5, 1), name: 'Memorial Day' }, { date: d(6, 19), name: 'Juneteenth' }, { date: d(7, 4), name: 'Independence Day' },
      { date: nth(9, 1, 1), name: 'Labor Day' }, { date: nth(10, 1, 2), name: 'Columbus Day' }, { date: d(11, 11), name: 'Veterans Day' },
      { date: nth(11, 4, 4), name: 'Thanksgiving' }, { date: d(12, 25), name: 'Christmas Day' }
    ];
  }

  const api = { DEFAULT_SETTINGS, r2, parse, fmt, addDays, dow, weekStart, periodWeeks, holidayName, rotationWeek, isScheduled, dailyOTFor, rateFor, periodFor, roundClock, paidSpan, weekHours, check, periodCheck, usHolidays };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PayCalc = api;
})(this);
