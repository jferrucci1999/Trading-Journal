import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFlexTrades, mergeFlex, mergeHistory, parseFlexHistory, xmlValue } from './flex.js';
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

const activity = (positions) => `<FlexQueryResponse><FlexStatements><FlexStatement accountId="X" fromDate="20261119" toDate="20261218" period="Last30CalendarDays"><Trades>
<Trade symbol="NEWS" assetCategory="STK" levelOfDetail="EXECUTION" multiplier="1" tradeID="50" dateTime="20261217;100000" buySell="BUY" quantity="10" tradePrice="4" ibCommission="0" notes="" openCloseIndicator="O" />
<Trade symbol="EXPD  261218C00005000" assetCategory="OPT" levelOfDetail="EXECUTION" multiplier="100" tradeID="51" dateTime="20261217;110000" buySell="SELL" quantity="-1" tradePrice="0.5" ibCommission="-1" openCloseIndicator="O" />
<Trade symbol="EXPD  261218C00005000" assetCategory="OPT" levelOfDetail="EXECUTION" multiplier="100" tradeID="52" dateTime="20261218;162000" buySell="BUY" quantity="1" tradePrice="0" ibCommission="0" openCloseIndicator="C" notes="Ep" />
</Trades>${positions}</FlexStatement></FlexStatements></FlexQueryResponse>`;
const held = `<OpenPositions>
<OpenPosition symbol="NEWS" assetCategory="STK" levelOfDetail="SUMMARY" multiplier="1" position="10" costBasisPrice="4" costBasisMoney="40" />
<OpenPosition symbol="CALL  270115C00025000" assetCategory="OPT" levelOfDetail="SUMMARY" multiplier="100" position="-1" costBasisPrice="1.99" costBasisMoney="-199" /></OpenPositions>`;

test('history prices a covered call sold earlier and an option that expired', () => {
  const h = parseFlexHistory(activity(held));
  assert.deepEqual([h.fills.length, h.skipped, h.through], [3, 0, '2026-12-18']);
  const { trades } = mergeHistory({}, h.fills, h.through);
  const back = { id: '60', symbol: 'CALL  270115C00025000', date: '2026-12-21', time: '10:42:52', side: 'BUYTOCLOSE', codes: 'C', qty: 1, multiplier: 100, price: 0.55, commission: -1, instrument: 'option', source: 'flex' };
  const L = buildLedger(mergeFlex(trades, [back]).trades, { [h.through]: { lots: h.lots } });
  assert.ok(Math.abs(L.byDate['2026-12-18'].total - 49) < 1e-9);
  assert.ok(Math.abs(L.byDate['2026-12-21'].swing - 143) < 1e-9);
  assert.equal(L.unknown.length, 0);
});
test('a query without open positions is reported, not read as holding nothing', () => {
  assert.equal(parseFlexHistory(activity('')).lots, null);
  assert.deepEqual(parseFlexHistory(activity('<OpenPositions />')).lots, []);
});
test('history replaces synced days once, keeps .tlg days, and today cannot undo it', () => {
  const h = parseFlexHistory(activity(held));
  const synced = { '2026-12-17': [{ id: '50', source: 'flex', date: '2026-12-17', time: '10:00:00' }], '2026-12-18': [{ id: 'tlg' }] };
  const m = mergeHistory(synced, h.fills, h.through);
  assert.deepEqual(m.dates, ['2026-12-17']);
  assert.equal(m.trades['2026-12-18'][0].id, 'tlg');
  assert.deepEqual(mergeHistory(m.trades, h.fills, h.through).dates, []);
  assert.equal(mergeFlex(m.trades, [{ id: 'z', date: '2026-12-17', time: '1', source: 'flex' }]).added, 0);
});
test('with lots, a partial sale uses the oldest shares, not the average', () => {
  const lot = (d, q, m, l = 'LOT') => `<OpenPosition symbol="NEWS" assetCategory="STK" levelOfDetail="${l}" multiplier="1" position="${q}" costBasisMoney="${m}" openDateTime="${d}" />`;
  const h = parseFlexHistory(activity(`<OpenPositions>${lot('', 200, 2400, 'SUMMARY')}${lot('20261210;100000', 100, 1400)}${lot('20261201;100000', 100, 1000)}</OpenPositions>`));
  assert.equal(h.detail, 'lot');
  const sale = { id: '9', symbol: 'NEWS', time: '09:38:54', codes: 'C', side: 'SELLTOCLOSE', qty: -100, multiplier: 1, price: 15, commission: 0 };
  assert.ok(Math.abs(buildLedger({ '2026-12-21': [sale] }, { [h.through]: h }).byDate['2026-12-21'].total - 500) < 1e-9);
});
