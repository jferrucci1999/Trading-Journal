import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFlexTrades, mergeFlex, xmlValue } from './flex.js';
import { buildLedger } from './pnl.js';
import { groupTrades, moveTradeNotes, yearStats, DEFAULT_PLAYS } from './playbook.js';

const row = (a) => `<TradeConfirm ${Object.entries({ assetCategory: 'STK', levelOfDetail: 'EXECUTION', multiplier: '1', ...a }).map(([k, v]) => `${k}="${v}"`).join(' ')} />`;
const xml = `<FlexQueryResponse><TradeConfirms>
${row({ symbol: 'ABCD', description: 'A &amp; B', tradeID: '1', dateTime: '20261221;094010', buySell: 'BUY', quantity: '100', price: '5', commission: '-1', code: 'O' })}
${row({ symbol: 'ABCD', tradeID: '2', dateTime: '2026-12-21, 09:45:00', buySell: 'SELL', quantity: '-100', price: '6', commission: '-1', code: 'C;P' })}
${row({ symbol: 'ABCD', levelOfDetail: 'ORDER', dateTime: '20261221;094500', buySell: 'SELL', quantity: '-100', price: '6' })}
${row({ symbol: 'BAD', tradeID: '9', buySell: 'BUY', quantity: '1', price: '1' })}
</TradeConfirms></FlexQueryResponse>`;

test('Flex rows become fills that price like a .tlg', () => {
  const { fills, skipped } = parseFlexTrades(xml);
  assert.equal(skipped, 1);
  assert.deepEqual(fills.map((f) => [f.id, f.time, f.qty, f.side]), [['1', '09:40:10', 100, 'BUYTOOPEN'], ['2', '09:45:00', -100, 'SELLTOCLOSE']]);
  assert.equal(fills[0].description, 'A & B');
  assert.ok(Math.abs(buildLedger({ '2026-12-21': fills }, {}).byDate['2026-12-21'].total - 98) < 1e-9);
  assert.equal(xmlValue('<R><ErrorCode>1019</ErrorCode></R>', 'ErrorCode'), '1019');
});
test('syncing twice adds nothing, and never touches a .tlg day', () => {
  const { fills } = parseFlexTrades(xml);
  const once = mergeFlex({}, fills);
  assert.equal(once.added, 2);
  assert.equal(mergeFlex(once.trades, fills).added, 0);
  assert.equal(mergeFlex({ '2026-12-21': [{ id: 'x' }] }, fills).added, 0);
});
test('notes follow a trade when the final file shifts its time', () => {
  const t = (entryTime) => ({ date: '2026-12-21', symbol: 'A', side: 'long', kind: 'day', entryTime, exitTime: '10:00:00', qty: 1, entryPrice: 1, exitPrice: 2, pnl: 1 });
  const [a, b, far] = ['09:40:10', '09:40:12', '09:55:00'].map(t);
  const [ka, kb] = [a, b].map((x) => groupTrades([x])[0].key);
  const e = { tradeNotes: { [ka]: { play: 'orb' } }, screenshots: [{ id: 1, tradeKey: ka }] };
  const m = moveTradeNotes(e, [a], [b]);
  assert.deepEqual(m, { tradeNotes: { [kb]: { play: 'orb' } }, screenshots: [{ id: 1, tradeKey: kb }] });
  assert.equal(moveTradeNotes(e, [a], [far]), e);
});
test('yearly totals', () => {
  const s = yearStats(2026, { '2026-01-05': { pnl: '100' }, '2026-02-03': { pnl: '-30' }, '2026-02-04': { pnl: '' }, '2025-12-31': { pnl: '999' } }, {}, DEFAULT_PLAYS);
  assert.deepEqual([s.pnl, s.days, s.green, s.red, s.best.date, s.worst.date, s.months[1].pnl], [70, 2, 1, 1, '2026-01-05', '2026-02-03', -30]);
});
