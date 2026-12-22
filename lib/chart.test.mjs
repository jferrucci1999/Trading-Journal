import test from 'node:test';
import assert from 'node:assert/strict';
import { ema, buildDayBars, newYorkToUtc, toNewYork, fillMarks, tradeWindow, fillsMissCandles } from './chart.js';
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);

test('EMA seeds with the simple average then smooths', () => {
  const e = ema([1, 2, 3, 4, 5], 3);
  assert.deepEqual(e.slice(0, 2), [null, null]);
  near(e[2], 2); near(e[3], 3); near(e[4], 4);
});
test('New York times are right in winter and summer', () => {
  assert.equal(newYorkToUtc('2026-12-21', 570).toISOString(), '2026-12-21T14:30:00.000Z');
  assert.equal(newYorkToUtc('2026-07-01', 570).toISOString(), '2026-07-01T13:30:00.000Z');
  assert.deepEqual(toNewYork('2026-12-22T00:59:00Z'), { date: '2026-12-21', minute: 1199 });
});
test('VWAP restarts each day while the EMA carries over', () => {
  const bar = (t, p, v) => ({ t, o: p, h: p, l: p, c: p, v });
  const raw = Array.from({ length: 20 }, (_, i) => bar(new Date(Date.UTC(2026, 11, 18, 15, i)).toISOString(), 10, 1000));
  raw.push(bar('2026-12-21T09:00:00Z', 20, 100), bar('2026-12-21T14:30:00Z', 30, 300));
  const d = buildDayBars(raw, '2026-12-21');
  assert.deepEqual(d.map((b) => b.m), [240, 570]);
  near(d[0].vwap, 20); near(d[1].vwap, 27.5);
  near(d[0].e9, 12); near(d[0].e20, 10 + 20 / 21);
});
test('fills are joined per minute; other symbols and trades are left out', () => {
  const t = { symbol: 'A', kind: 'day', entryTime: '09:40:05', exitTime: '09:45:00' };
  const f = (symbol, time, qty, price) => ({ symbol, time, qty, price });
  const m = fillMarks([f('A', '09:40:05', 100, 5), f('A', '09:40:30', 300, 6), f('A', '09:45:00', -400, 7), f('A', '10:30:00', 9, 9), f('B', '09:41:00', 1, 1)], t);
  assert.deepEqual(m, [{ m: 580, buy: true, qty: 400, price: 5.75 }, { m: 585, buy: false, qty: 400, price: 7 }]);
  const bars = [{ m: 500, h: 6, l: 5 }, { m: 580, h: 6, l: 5 }, { m: 585, h: 7, l: 6 }, { m: 700, h: 6, l: 5 }];
  assert.equal(tradeWindow(bars, t).length, 2);
  assert.equal(fillsMissCandles(m, bars), false);
  assert.equal(fillsMissCandles(m, bars.map((b) => ({ ...b, h: 2, l: 1 }))), true);
});
