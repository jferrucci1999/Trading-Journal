// Trades, playbook tags and per-play stats.
//
// buildLedger() returns FIFO pieces: scaling in or out of one position yields
// several. Here pieces of the same position are joined into one trade, which is
// the unit that gets a play, notes and charts. Tags are stored on the day's
// entry as entry.tradeNotes[trade.key] = { play, notes, feedback }, and charts
// point at a trade with screenshot.tradeKey.

export const DEFAULT_PLAYS = [
  { id: 'orb', name: 'Open Range Break' },
  { id: 'micro-momentum', name: 'Micro Momentum' },
  { id: 'low-float-runup', name: 'Low-Float Run-Up' },
  { id: 'pullback-reclaim', name: 'Pullback & Reclaim' },
];

const FLAT = 0.01;

export const groupTrades = (trips) => {
  const buckets = {};
  (trips || []).forEach((t) => {
    const k = `${t.symbol}|${t.kind}|${t.side}`;
    (buckets[k] = buckets[k] || []).push(t);
  });
  const trades = [];
  Object.entries(buckets).forEach(([bucket, list]) => {
    const sorted = [...list].sort((a, b) =>
      a.entryTime.localeCompare(b.entryTime) || a.exitTime.localeCompare(b.exitTime));
    let cur = null;
    sorted.forEach((t) => {
      const sameTrade = cur && (t.kind === 'swing' || t.entryTime <= cur.exitTime);
      if (!sameTrade) {
        cur = {
          key: `${bucket}|${t.entryTime}`,
          date: t.date, symbol: t.symbol, kind: t.kind, side: t.side,
          entryTime: t.entryTime, exitTime: t.exitTime, qty: 0, pnl: 0, inSum: 0, outSum: 0,
        };
        trades.push(cur);
      }
      cur.qty += t.qty;
      cur.pnl += t.pnl;
      cur.inSum += t.qty * t.entryPrice;
      cur.outSum += t.qty * t.exitPrice;
      if (t.exitTime > cur.exitTime) cur.exitTime = t.exitTime;
    });
  });
  return trades
    .map(({ inSum, outSum, ...t }) => ({ ...t, avgIn: inSum / t.qty, avgOut: outSum / t.qty }))
    .sort((a, b) => a.exitTime.localeCompare(b.exitTime));
};

const summarize = (trades) => {
  const wins = trades.filter((t) => t.pnl > FLAT);
  const losses = trades.filter((t) => t.pnl < -FLAT);
  const sum = (l) => l.reduce((s, t) => s + t.pnl, 0);
  const decided = wins.length + losses.length;
  return {
    trades,
    count: trades.length,
    wins: wins.length,
    losses: losses.length,
    winRate: decided ? wins.length / decided : null, // break-even trades don't count
    pnl: sum(trades),
    avgWin: wins.length ? sum(wins) / wins.length : null,
    avgLoss: losses.length ? sum(losses) / losses.length : null,
    avgTrade: trades.length ? sum(trades) / trades.length : null,
  };
};

// One row per play plus the trades that have no play yet. A play that was
// removed from the list keeps its row for as long as trades still use it.
export const playbookStats = (byDate, entries, plays) => {
  const tagged = {};
  const untagged = [];
  Object.entries(byDate || {}).forEach(([date, day]) => {
    const entry = (entries || {})[date] || {};
    groupTrades(day.trips).forEach((t) => {
      const note = (entry.tradeNotes || {})[t.key] || {};
      const row = { ...t, note, charts: (entry.screenshots || []).filter((s) => s.tradeKey === t.key) };
      if (note.play) (tagged[note.play] = tagged[note.play] || []).push(row);
      else untagged.push(row);
    });
  });
  const newestFirst = (a, b) => (b.date + b.exitTime).localeCompare(a.date + a.exitTime);
  const known = new Set(plays.map((p) => p.id));
  const all = [
    ...plays.filter((p) => !p.removed || tagged[p.id]),
    ...Object.keys(tagged).filter((id) => !known.has(id)).map((id) => ({ id, name: id, removed: true })),
  ];
  return {
    plays: all
      .map((p) => ({ ...p, ...summarize((tagged[p.id] || []).sort(newestFirst)) }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    untagged: untagged.sort(newestFirst),
  };
};

const money = (v) => `${v >= 0 ? '+' : '-'}$${Math.abs(v).toFixed(2)}`;

// The day as plain text, to paste into a Claude or Duet chat for feedback.
export const dayAsText = (date, entry, trades, plays) => {
  const name = (id) => (plays.find((p) => p.id === id) || { name: id }).name;
  const out = [`Trading journal, ${date}`];
  if (entry.pnl !== '' && entry.pnl != null) out.push(`P&L: ${money(parseFloat(entry.pnl) || 0)}`);
  if (entry.intention) out.push(`\nIntention:\n${entry.intention}`);
  if (entry.preMarketNotes) out.push(`\nPre-market notes:\n${entry.preMarketNotes}`);
  if (trades.length) {
    out.push('\nTrades:');
    trades.forEach((t) => {
      const n = (entry.tradeNotes || {})[t.key] || {};
      const when = t.kind === 'swing' ? `held overnight, closed ${t.exitTime}` : `${t.entryTime} to ${t.exitTime}`;
      out.push(`- ${t.symbol} ${t.side}, ${when}, ${t.qty} @ $${t.avgIn.toFixed(2)} -> $${t.avgOut.toFixed(2)}, ${money(t.pnl)}, play: ${n.play ? name(n.play) : 'none'}`);
      if (n.notes) out.push(`  My notes: ${n.notes}`);
    });
  }
  if (entry.reflection) out.push(`\nReflection:\n${entry.reflection}`);
  if ((entry.workOn || []).length) out.push(`\nTo work on: ${entry.workOn.join(', ')}`);
  if (entry.bestDecision) out.push(`\nBest decision: ${entry.bestDecision}`);
  return out.join('\n');
};
