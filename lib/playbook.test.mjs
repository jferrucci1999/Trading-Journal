import test from 'node:test';
import assert from 'node:assert/strict';
import { groupTrades, playbookStats, dayAsText, DEFAULT_PLAYS } from './playbook.js';

const trip = (o) => ({ date: '2026-12-21', symbol: 'ABC', side: 'long', kind: 'day', qty: 100, entryPrice: 1, exitPrice: 2, pnl: 100, ...o });

test('scaling in and out is one trade; re-entering after going flat is another', () => {
  const g = groupTrades([
    trip({ entryTime: '09:40:00', exitTime: '09:45:00', qty: 50, pnl: 10 }),
    trip({ entryTime: '09:40:00', exitTime: '10:00:00', qty: 50, pnl: 20 }),
    trip({ entryTime: '09:46:00', exitTime: '10:00:00', qty: 50, pnl: -5 }),
    trip({ entryTime: '10:30:00', exitTime: '10:31:00', pnl: -40 }),
  ]);
  assert.deepEqual(g.map((t) => [t.qty, t.pnl, t.exitTime]), [[150, 25, '10:00:00'], [100, -40, '10:31:00']]);
  assert.notEqual(g[0].key, g[1].key);
});

test('swing and day trades in one symbol stay separate', () => {
  const g = groupTrades([
    trip({ kind: 'swing', entryTime: 'prior', exitTime: '09:31:00' }),
    trip({ kind: 'swing', entryTime: 'prior', exitTime: '11:00:00' }),
    trip({ entryTime: '09:40:00', exitTime: '09:45:00' }),
  ]);
  assert.equal(g.length, 2);
});

test('stats per play, untagged trades, and removed plays that still have trades', () => {
  const byDate = { '2026-12-21': { trips: [
    trip({ entryTime: '09:40:00', exitTime: '09:45:00', pnl: 60 }),
    trip({ entryTime: '10:00:00', exitTime: '10:05:00', pnl: -20 }),
    trip({ symbol: 'XYZ', entryTime: '10:00:00', exitTime: '10:05:00', pnl: 5 }),
  ] } };
  const [a, b] = groupTrades(byDate['2026-12-21'].trips.slice(0, 2));
  const entries = { '2026-12-21': { tradeNotes: { [a.key]: { play: 'orb' }, [b.key]: { play: 'orb' } }, screenshots: [{ id: 1, tradeKey: a.key }] } };
  const s = playbookStats(byDate, entries, DEFAULT_PLAYS.map((p) => ({ ...p, removed: true })));
  assert.equal(s.plays.length, 1);
  assert.deepEqual([s.plays[0].count, s.plays[0].winRate, s.plays[0].pnl, s.plays[0].avgTrade], [2, 0.5, 40, 20]);
  assert.equal(s.plays[0].trades.find((t) => t.key === a.key).charts.length, 1);
  assert.deepEqual(s.untagged.map((t) => t.symbol), ['XYZ']);
});

test('the day exports as text with play names', () => {
  const g = groupTrades([trip({ entryTime: '09:40:00', exitTime: '09:45:00' })]);
  const text = dayAsText('2026-12-21', { pnl: '100', reflection: 'Waited.', tradeNotes: { [g[0].key]: { play: 'orb' } } }, g, DEFAULT_PLAYS);
  assert.match(text, /ABC long.*\+\$100\.00, play: Open Range Break/);
  assert.match(text, /Reflection:\nWaited\./);
});
