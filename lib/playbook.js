// Trades, playbook tags and per-play stats.
//
// buildLedger() returns FIFO pieces: scaling in or out of one position yields
// several. Here pieces of the same position are joined into one trade, which is
// the unit that gets a play, notes and charts. Tags are stored on the day's
// entry as entry.tradeNotes[trade.key] = { play, notes, feedback }, and charts
// point at a trade with screenshot.tradeKey.

import { displaySymbol } from './symbol.js';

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
      out.push(`- ${displaySymbol(t.symbol)} ${t.side}, ${when}, ${t.qty} @ $${t.avgIn.toFixed(2)} -> $${t.avgOut.toFixed(2)}, ${money(t.pnl)}, play: ${n.play ? name(n.play) : 'none'}`);
      if (n.notes) out.push(`  My notes: ${n.notes}`);
    });
  }
  if (entry.reflection) out.push(`\nReflection:\n${entry.reflection}`);
  if ((entry.workOn || []).length) out.push(`\nTo work on: ${entry.workOn.join(', ')}`);
  if (entry.bestDecision) out.push(`\nBest decision: ${entry.bestDecision}`);
  return out.join('\n');
};

// When the final .tlg replaces a synced day, a trade's first fill can shift by
// a few seconds, which changes its key. Move notes and charts to the new key.
export const moveTradeNotes = (entry, oldTrips, newTrips) => {
  if (!entry) return entry;
  const after = groupTrades(newTrips);
  const valid = new Set(after.map((t) => t.key));
  const secs = (t) => (/^\d/.test(t) ? t.split(':').reduce((s, x) => s * 60 + Number(x), 0) : 0);
  const moved = {};
  const taken = new Set(groupTrades(oldTrips).map((t) => t.key).filter((k) => valid.has(k)));
  groupTrades(oldTrips).filter((t) => !valid.has(t.key)).forEach((t) => {
    const match = after
      .filter((n) => !taken.has(n.key) && n.symbol === t.symbol && n.side === t.side && n.kind === t.kind)
      .map((n) => ({ key: n.key, gap: Math.abs(secs(n.entryTime) - secs(t.entryTime)) }))
      .sort((a, b) => a.gap - b.gap)[0];
    if (match && match.gap <= 60) { moved[t.key] = match.key; taken.add(match.key); }
  });
  if (Object.keys(moved).length === 0) return entry;
  return {
    ...entry,
    tradeNotes: Object.fromEntries(Object.entries(entry.tradeNotes || {}).map(([k, v]) => [moved[k] || k, v])),
    screenshots: (entry.screenshots || []).map((s) => (moved[s.tradeKey] ? { ...s, tradeKey: moved[s.tradeKey] } : s)),
  };
};

// Everything the yearly recap shows.
export const yearStats = (year, entries, byDate, plays) => {
  const inYear = (o) => Object.fromEntries(Object.entries(o || {}).filter(([d]) => d.startsWith(`${year}-`)));
  const days = Object.entries(inYear(entries))
    .filter(([, e]) => e.pnl !== '' && e.pnl != null && !Number.isNaN(parseFloat(e.pnl)))
    .map(([date, e]) => ({ date, pnl: parseFloat(e.pnl) }))
    .sort((a, b) => a.pnl - b.pnl);
  const months = Array.from({ length: 12 }, (_, m) => {
    const list = days.filter((d) => Number(d.date.slice(5, 7)) === m + 1);
    return { month: m, days: list.length, pnl: list.reduce((s, d) => s + d.pnl, 0) };
  });
  const yearLedger = inYear(byDate);
  return {
    pnl: days.reduce((s, d) => s + d.pnl, 0),
    days: days.length,
    green: days.filter((d) => d.pnl > 0).length,
    red: days.filter((d) => d.pnl < 0).length,
    best: days.length ? days[days.length - 1] : null,
    worst: days.length ? days[0] : null,
    months,
    trades: summarize(Object.values(yearLedger).flatMap((d) => groupTrades(d.trips))),
    plays: playbookStats(yearLedger, entries, plays).plays.filter((p) => p.count > 0),
  };
};
