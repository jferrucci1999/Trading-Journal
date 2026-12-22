import React, { useEffect, useMemo, useRef, useState } from 'react';
import { fillMarks, tradeWindow, fillsMissCandles } from '../lib/chart';

const LINES = [
  { id: 'e9', name: '9 EMA', color: '#3987e5' },
  { id: 'e20', name: '20 EMA', color: '#c98500' },
  { id: 'vwap', name: 'VWAP', color: '#d55181' },
];
const UP = '#10b981';
const DOWN = '#ef4444';
const SURFACE = '#0b1222';
const NOTE = { fontSize: 12, color: '#a1a1aa' };

const H = 330;
const TOP = 10;
const PRICE_BOTTOM = 236;
const VOL_TOP = 250;
const VOL_BOTTOM = 308;
const RIGHT = 58;

const clock = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
const compact = (v) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}K` : String(Math.round(v)));

const niceTicks = (lo, hi, count) => {
  const rough = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((x) => x * mag).find((x) => x >= rough);
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(v);
  return out;
};

// One request per symbol and day, shared by every trade in that symbol.
const cache = new Map();
const loadBars = (symbol, date, getToken) => {
  const key = `${symbol}|${date}`;
  if (!cache.has(key)) {
    const job = (async () => {
      const r = await fetch(`/api/bars?symbol=${encodeURIComponent(symbol)}&date=${date}`, { headers: { Authorization: `Bearer ${await getToken()}` } });
      const body = await r.json().catch(() => ({}));
      if (body.code === 'no_key') return { noKey: true };
      if (!r.ok) throw new Error(body.error || 'Could not load the chart.');
      return body;
    })();
    cache.set(key, job);
    job.catch(() => cache.delete(key));
  }
  return cache.get(key);
};

export function TradeChart({ trade, fills, getToken }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [fullDay, setFullDay] = useState(false);
  const [hover, setHover] = useState(null);
  const [width, setWidth] = useState(600);
  const box = useRef(null);
  const isOption = (fills || []).some((f) => f.symbol === trade.symbol && f.instrument === 'option');

  useEffect(() => {
    if (isOption) return undefined;
    let live = true;
    setError(null);
    loadBars(trade.symbol, trade.date, getToken).then((d) => live && setData(d), (e) => live && setError(e.message));
    return () => { live = false; };
  }, [trade.symbol, trade.date, attempt, isOption]);

  const ready = !!(data && data.bars);
  useEffect(() => {
    if (!box.current) return undefined;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, e.contentRect.width)));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, [ready]);

  const marks = useMemo(() => fillMarks(fills, trade), [fills, trade]);
  const bars = useMemo(() => (ready ? (fullDay ? data.bars : tradeWindow(data.bars, trade)) : []), [data, ready, fullDay, trade]);

  const retry = () => { cache.delete(`${trade.symbol}|${trade.date}`); setData(null); setAttempt((n) => n + 1); };
  const retryNote = (text) => (
    <div style={{ ...NOTE, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
      {text} <button className="nav-btn" style={{ fontSize: 12 }} onClick={retry}>Try again</button>
    </div>
  );

  if (isOption) return null;
  if (error) return retryNote(error);
  if (!data) return <div style={NOTE}>Loading chart…</div>;
  if (data.noKey) return <div style={NOTE}>Automatic charts need a price data key. Setup steps are in the README.</div>;
  if (bars.length < 2) return retryNote('No price data for this trade yet. Prices arrive about 15 minutes late.');

  const last = data.bars[data.bars.length - 1].m;
  const lastFill = marks.length ? marks[marks.length - 1].m : 0;
  const plotW = width - RIGHT;
  const step = plotW / bars.length;
  const x = (i) => (i + 0.5) * step;
  const values = bars.flatMap((b) => [b.h, b.l, ...LINES.map((l) => b[l.id])]).concat(marks.map((f) => f.price)).filter((v) => v != null);
  const rawLo = Math.min(...values);
  const rawHi = Math.max(...values);
  const pad = (rawHi - rawLo || rawHi * 0.01) * 0.06;
  const lo = rawLo - pad;
  const hi = rawHi + pad;
  const y = (v) => TOP + ((hi - v) / (hi - lo)) * (PRICE_BOTTOM - TOP);
  const maxVol = Math.max(...bars.map((b) => b.v), 1);
  const yv = (v) => VOL_BOTTOM - (v / maxVol) * (VOL_BOTTOM - VOL_TOP);
  const digits = rawHi < 1 ? 4 : hi - lo < 0.2 ? 3 : 2;
  const price = (v) => (v == null ? '–' : v.toFixed(digits));
  const body = Math.max(1, Math.min(9, step * 0.7));
  const indexOf = (m) => { let i = bars.findIndex((b) => b.m > m); if (i === -1) i = bars.length; return Math.max(0, i - 1); };
  const path = (id) => {
    let d = '';
    bars.forEach((b, i) => { if (b[id] != null) d += `${d ? 'L' : 'M'}${x(i).toFixed(1)} ${y(b[id]).toFixed(1)}`; });
    return d;
  };
  // Time labels at round clock times, at least 60px apart.
  const every = [5, 10, 15, 30, 60, 120].find((n) => ((bars[bars.length - 1].m - bars[0].m) / n) * 60 <= plotW) || 240;
  let lastX = -99;
  const timeTicks = bars.map((b, i) => [b.m, x(i)]).filter(([m, px]) => {
    if (m % every !== 0 || px - lastX < 46 || px < 16 || px > plotW - 16) return false;
    lastX = px;
    return true;
  });
  const shown = bars[hover == null || hover >= bars.length ? bars.length - 1 : hover];
  const point = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    setHover(Math.max(0, Math.min(bars.length - 1, Math.floor((e.clientX - r.left) / step))));
  };

  return (
    <div style={{ background: SURFACE, borderRadius: 10, padding: 12, border: '1px solid rgba(255,255,255,0.06)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 8, fontSize: 12, color: '#a1a1aa' }}>
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
          {LINES.map((l) => (
            <span key={l.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 14, height: 2, background: l.color }} /> {l.name} <b className="number-font" style={{ color: '#e4e4e7' }}>{price(shown[l.id])}</b>
            </span>
          ))}
        </div>
        <button className="nav-btn" style={{ fontSize: 12, padding: '4px 10px' }} onClick={() => { setHover(null); setFullDay(!fullDay); }}>{fullDay ? 'Show trade' : 'Show full day'}</button>
      </div>
      <div className="number-font" style={{ fontSize: 12, color: '#a1a1aa', marginBottom: 4 }}>
        <b style={{ color: '#e4e4e7' }}>{clock(shown.m)}</b> · O {price(shown.o)} · H {price(shown.h)} · L {price(shown.l)} · C {price(shown.c)} · Vol {compact(shown.v)}
      </div>
      <div ref={box}>
        <svg width={width} height={H} role="img" aria-label={`1-minute chart of ${trade.symbol} with volume, 9 EMA, 20 EMA, VWAP and your fills`}
          onPointerMove={point} onPointerDown={point} onPointerLeave={() => setHover(null)} style={{ display: 'block', touchAction: 'pan-y' }}>
          {niceTicks(lo, hi, 5).map((v) => (
            <g key={v}>
              <line x1={0} x2={plotW} y1={y(v)} y2={y(v)} stroke="rgba(255,255,255,0.06)" />
              <text x={plotW + 6} y={y(v) + 4} fontSize={11} fill="#a1a1aa">{price(v)}</text>
            </g>
          ))}
          {timeTicks.map(([m, px]) => <text key={m} x={px} y={H - 6} fontSize={11} fill="#a1a1aa" textAnchor="middle">{clock(m)}</text>)}
          <line x1={0} x2={plotW} y1={VOL_BOTTOM} y2={VOL_BOTTOM} stroke="rgba(255,255,255,0.12)" />
          <text x={plotW + 6} y={VOL_TOP + 8} fontSize={11} fill="#a1a1aa">{compact(maxVol)}</text>
          {bars.map((b, i) => {
            const up = b.c >= b.o;
            const color = up ? UP : DOWN;
            const top = y(Math.max(b.o, b.c));
            const h = Math.max(1, Math.abs(y(b.o) - y(b.c)));
            return (
              <g key={b.m}>
                <line x1={x(i)} x2={x(i)} y1={y(b.h)} y2={y(b.l)} stroke={color} />
                {/* Up candles are hollow, down candles filled, so direction isn't color alone. */}
                <rect x={x(i) - body / 2} y={top} width={body} height={h} fill={up && body >= 3 ? SURFACE : color} stroke={color} strokeWidth={body >= 3 ? 1 : 0} />
                <rect x={x(i) - body / 2} y={yv(b.v)} width={body} height={VOL_BOTTOM - yv(b.v)} fill={color} opacity={0.55} />
              </g>
            );
          })}
          {LINES.map((l) => <path key={l.id} d={path(l.id)} fill="none" stroke={l.color} strokeWidth={2} strokeLinejoin="round" />)}
          {marks.map((f) => {
            const px = x(indexOf(f.m));
            const py = y(f.price);
            const s = f.buy ? 1 : -1; // buys point up from below, sells point down from above
            return (
              <path key={`${f.m}${f.buy}`} d={`M${px} ${py}l-6 ${11 * s}h12z`} fill={f.buy ? '#ffffff' : '#fde047'} stroke={SURFACE} strokeWidth={2} paintOrder="stroke">
                <title>{`${f.buy ? 'Buy' : 'Sell'} ${f.qty} @ $${f.price.toFixed(4)} at ${clock(f.m)}`}</title>
              </path>
            );
          })}
          {hover != null && hover < bars.length && <line x1={x(hover)} x2={x(hover)} y1={TOP} y2={VOL_BOTTOM} stroke="rgba(255,255,255,0.35)" strokeDasharray="3 3" pointerEvents="none" />}
        </svg>
      </div>
      <div style={{ ...NOTE, marginTop: 6 }}>▲ white: buys · ▼ yellow: sells</div>
      {fillsMissCandles(marks, data.bars) && <div style={{ ...NOTE, color: '#fbbf24', marginTop: 4 }}>Your fills don't line up with these prices. The trade file may use a different time zone.</div>}
      {lastFill > last && <div style={{ marginTop: 6 }}>{retryNote('Prices arrive about 15 minutes late, so the end of this trade is missing.')}</div>}
    </div>
  );
}
