// Run with:  node server/work-hours/test/calc.test.js
const P = require('../public/calc.js');
const assert = require('node:assert');
const S = o => Object.assign({}, P.DEFAULT_SETTINGS, { rate: 20, payPeriodStart: '2026-01-04', rotationStart: '2026-01-04' }, o);
const wk = (hours, start = '2026-01-05') => Object.fromEntries(hours.map((h, i) => [P.addDays(start, i), { type: 'work', hours: h }]));
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok  ' + name); };

t('five 8-hour days: all straight time', () => { const c = P.periodCheck(S(), '2026-01-04', wk([8, 8, 8, 8, 8])); assert.equal(c.hours.reg, 40); assert.equal(c.overtime, 0); assert.equal(c.gross, 800); });
t('weekly overtime after 40', () => { const c = P.periodCheck(S(), '2026-01-04', wk([10, 10, 10, 10, 10])); assert.equal(c.hours.reg, 40); assert.equal(c.hours.ot, 10); assert.equal(c.gross, 40 * 20 + 10 * 30); });
t('daily overtime is not paid twice', () => { const c = P.periodCheck(S({ dailyOT: 8 }), '2026-01-04', wk([10, 10, 10, 10, 10])); assert.equal(c.hours.reg, 40); assert.equal(c.hours.ot, 10); });
t('daily overtime with a short week', () => { const c = P.periodCheck(S({ dailyOT: 8 }), '2026-01-04', wk([12, 4])); assert.equal(c.hours.reg, 12); assert.equal(c.hours.ot, 4); });
t('overtime rules can be turned off', () => { const c = P.periodCheck(S({ weeklyOT: 0 }), '2026-01-04', wk([12, 12, 12, 12])); assert.equal(c.hours.ot, 0); assert.equal(c.gross, 960); });
t('one-week pay periods', () => { const s = S({ payPeriodWeeks: 1 }); const p = P.periodFor(s, '2026-01-14'); assert.equal(p.start, '2026-01-11'); assert.equal(p.end, '2026-01-17'); assert.equal(P.periodCheck(s, p.start, wk([8, 8], '2026-01-12')).weeks.length, 1); });
t('Sunday premium only when set', () => { const e = { '2026-01-04': { type: 'work', hours: 8 } }; assert.equal(P.periodCheck(S(), '2026-01-04', e).gross, 160); assert.equal(P.periodCheck(S({ sundayMult: 1.5 }), '2026-01-04', e).gross, 240); });
t('holiday worked and holiday off', () => { const s = S({ holidays: [{ date: '2026-01-05', name: 'Test Day' }], holidayMult: 2 }); assert.equal(P.periodCheck(s, '2026-01-04', { '2026-01-05': { type: 'work', hours: 8 } }).gross, 320); assert.equal(P.periodCheck(s, '2026-01-04', { '2026-01-05': { type: 'holidayoff' } }).gross, 160); });
t('minimum-hours guarantee', () => { const c = P.periodCheck(S({ guaranteeHours: 4 }), '2026-01-04', wk([2])); assert.equal(c.hours.guar, 2); assert.equal(c.gross, 80); });
t('sixth day in a row', () => { const c = P.periodCheck(S({ sixthDay: true, weeklyOT: 0 }), '2026-01-04', wk([8, 8, 8, 8, 8, 8])); assert.equal(c.hours.reg, 40); assert.equal(c.hours.ot, 8); });
t('raises apply from their date', () => { const s = S({ rateChanges: [{ from: '2026-01-11', rate: 25 }] }); const c = P.periodCheck(s, '2026-01-04', Object.assign(wk([8]), wk([8], '2026-01-12'))); assert.equal(c.gross, 160 + 200); });
t('before-tax, tax and after-tax lines', () => {
  const s = S({ lines: [{ name: 'Retirement', group: 'pre', kind: 'pct', amount: 5 }, { name: 'Tax', group: 'tax', kind: 'pct', amount: 10 }, { name: 'Dues', group: 'post', kind: 'perHour', amount: 0.5 }, { name: 'Parking', group: 'post', kind: 'fixed', amount: 10 }] });
  const c = P.periodCheck(s, '2026-01-04', wk([8, 8, 8, 8, 8])); assert.equal(c.preTotal, 40); assert.equal(c.taxTotal, 76); assert.equal(c.postTotal, 30); assert.equal(c.net, 800 - 40 - 76 - 30);
});
t('no pay, no deductions', () => { const s = S({ lines: [{ name: 'Parking', group: 'post', kind: 'fixed', amount: 10 }] }); assert.equal(P.periodCheck(s, '2026-01-04', {}).net, 0); });
t('clock rounding', () => { assert.equal(P.paidSpan(S(), '05:08', '13:20'), 8.2); assert.equal(P.paidSpan(S({ roundMinutes: 15, roundMode: 'down' }), '05:08', '13:20'), 8.25); assert.equal(P.paidSpan(S({ roundMinutes: 15, roundMode: 'nearest' }), '05:08', '13:20'), 8); assert.equal(P.paidSpan(S({ roundMinutes: 6, roundMode: 'up' }), '22:00', '06:01'), 8.1); });
t('rotating schedule', () => { const s = S({ rotation: [[0, 1, 2, 3, 4], [2, 3, 4, 5, 6]] }); assert.equal(P.isScheduled(s, '2026-01-04'), true); assert.equal(P.isScheduled(s, '2026-01-11'), false); assert.equal(P.isScheduled(s, '2026-01-17'), true); assert.equal(P.isScheduled(s, '2026-01-18'), true); });
t('projection fills in the schedule', () => { const c = P.periodCheck(S(), '2026-01-04', {}, { projectFrom: '2026-01-04' }); assert.equal(c.hours.worked, 80); });
t('US holiday helper', () => { const h = P.usHolidays(2026); assert.equal(h.find(x => x.name === 'Thanksgiving').date, '2026-11-26'); assert.equal(h.find(x => x.name === 'Memorial Day').date, '2026-05-25'); assert.equal(h.find(x => x.name === 'Labor Day').date, '2026-09-07'); });
console.log(n + ' tests passed');
