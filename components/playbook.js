import React, { useState } from 'react';
import { Upload, X, Trash2 } from 'lucide-react';
import { TradeChart } from './tradeChart';
import { displaySymbol, parseOption } from '../lib/symbol';

const LABEL = { fontSize: 12, letterSpacing: '0.15em', textTransform: 'uppercase', color: '#71717a' };
const SMALL = { fontSize: 11, color: '#71717a' };
const pnlColor = (v) => (v >= 0 ? '#10b981' : '#ef4444');
const money = (v) => `${v >= 0 ? '+' : '−'}$${Math.abs(v).toFixed(2)}`;
const orDash = (v, f) => (v == null ? '–' : f(v));

function Thumb({ shot, onRemove }) {
  const src = shot.url || shot.data;
  return (
    <div style={{ position: 'relative', width: 120, height: 75, borderRadius: 8, overflow: 'hidden', border: '1px solid rgba(255,255,255,0.08)' }}>
      <img src={src} alt={shot.name} onClick={() => window.open(src, '_blank')} style={{ width: '100%', height: '100%', objectFit: 'cover', cursor: 'pointer' }} />
      {onRemove && (
        <button onClick={onRemove} aria-label="Remove chart"
          style={{ position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: '50%', background: 'rgba(0,0,0,0.7)', border: 'none', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}>
          <X size={12} />
        </button>
      )}
    </div>
  );
}

// Journal page: one block per trade, with its play, charts, notes and feedback.
export function TradeReview({ trades, fills, getToken, entry, plays, onNote, onUpload, onRemoveShot }) {
  const notes = entry.tradeNotes || {};
  const shots = entry.screenshots || [];
  return (
    <div className="card">
      <div style={{ ...LABEL, marginBottom: 14 }}>Trade Review</div>
      <div style={{ display: 'grid', gap: 12 }}>
        {trades.map((t) => {
          const n = notes[t.key] || {};
          const options = plays.filter((p) => !p.removed || p.id === n.play);
          return (
            <div key={t.key} style={{ padding: 14, borderRadius: 10, background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
                <div>
                  <span className="number-font" style={{ fontWeight: 700, fontSize: 15 }}>{displaySymbol(t.symbol)}</span>
                  <span style={{ ...SMALL, marginLeft: 10 }}>
                    {t.side} · {t.kind === 'swing' ? `swing, closed ${t.exitTime}` : `${t.entryTime} – ${t.exitTime}`} · {t.qty}{parseOption(t.symbol) ? (t.qty === 1 ? ' contract' : ' contracts') : ''} @ ${t.avgIn.toFixed(2)} → ${t.avgOut.toFixed(2)}
                  </span>
                </div>
                <span className="number-font" style={{ fontWeight: 600, color: pnlColor(t.pnl) }}>{money(t.pnl)}</span>
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <select value={n.play || ''} aria-label={`Play for ${displaySymbol(t.symbol)}`} onChange={(e) => onNote(t.key, { play: e.target.value })}
                  style={{ background: '#0d1526', color: n.play ? '#e4e4e7' : '#a1a1aa', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8, padding: '8px 10px', fontSize: 13, fontFamily: 'inherit' }}>
                  <option value="">Choose a play…</option>
                  {options.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <label className="nav-btn" style={{ fontSize: 12, cursor: 'pointer' }}>
                  <Upload size={12} /> Add chart
                  <input type="file" accept="image/*" multiple onChange={(e) => onUpload(e, t.key)} style={{ display: 'none' }} />
                </label>
              </div>
              <TradeChart key={`${t.date}|${t.key}`} trade={t} fills={fills} getToken={getToken} />
              {shots.some((s) => s.tradeKey === t.key) && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {shots.filter((s) => s.tradeKey === t.key).map((s) => <Thumb key={s.id} shot={s} onRemove={() => onRemoveShot(s.id)} />)}
                </div>
              )}
              <textarea placeholder="My notes on this trade" value={n.notes || ''} onChange={(e) => onNote(t.key, { notes: e.target.value })} style={{ minHeight: 56 }} />
              <textarea placeholder="Claude's feedback on this trade" value={n.feedback || ''} onChange={(e) => onNote(t.key, { feedback: e.target.value })} style={{ minHeight: 56 }} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Playbook page: results per play, the trades behind them, and the play list.
export function PlaybookView({ stats, plays, onPlays, onOpenDay, formatDay }) {
  const [open, setOpen] = useState(null);
  const [name, setName] = useState('');

  const add = (e) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) return;
    const existing = plays.find((p) => p.name.toLowerCase() === clean.toLowerCase());
    if (existing && !existing.removed) { setName(''); return; }
    onPlays(existing
      ? plays.map((p) => (p.id === existing.id ? { ...p, removed: false } : p))
      : [...plays, { id: `play-${Date.now()}`, name: clean }]);
    setName('');
  };
  const rename = (p) => {
    const next = window.prompt('Rename this play', p.name);
    if (next && next.trim()) onPlays(plays.map((x) => (x.id === p.id ? { ...x, name: next.trim() } : x)));
  };

  const tradeRow = (t) => (
    <div key={`${t.date}|${t.key}`} style={{ padding: '10px 0', borderTop: '1px solid rgba(255,255,255,0.05)', display: 'grid', gap: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <button className="nav-btn" onClick={() => onOpenDay(t.date)} style={{ fontSize: 12 }}>{formatDay(t.date)}</button>
        <span className="number-font" style={{ fontWeight: 600, flex: 1 }}>{displaySymbol(t.symbol)} <span style={SMALL}>{t.side}</span></span>
        <span className="number-font" style={{ fontWeight: 600, color: pnlColor(t.pnl) }}>{money(t.pnl)}</span>
      </div>
      {t.charts.length > 0 && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{t.charts.map((s) => <Thumb key={s.id} shot={s} />)}</div>}
      {t.note.notes && <div style={{ fontSize: 13, color: '#d4d4d8', whiteSpace: 'pre-wrap' }}>{t.note.notes}</div>}
      {t.note.feedback && <div style={{ fontSize: 13, color: '#a1a1aa', whiteSpace: 'pre-wrap' }}><b>Claude:</b> {t.note.feedback}</div>}
    </div>
  );

  return (
    <div className="fade-in" style={{ display: 'grid', gap: 16 }}>
      <h2 className="number-font" style={{ fontSize: 28, fontWeight: 600, margin: 0, letterSpacing: '-0.02em' }}>Playbook</h2>
      {stats.plays.map((p) => (
        <div key={p.id} className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ fontSize: 17, fontWeight: 600 }}>{p.name}{p.removed && <span style={{ ...SMALL, marginLeft: 8 }}>removed</span>}</div>
            <div className="number-font" style={{ fontSize: 20, fontWeight: 600, color: p.count ? pnlColor(p.pnl) : '#71717a' }}>{p.count ? money(p.pnl) : 'No trades yet'}</div>
          </div>
          {p.count > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 12, marginTop: 14 }}>
              {[
                ['Trades', p.count],
                ['Win rate', orDash(p.winRate, (v) => `${Math.round(v * 100)}%`)],
                ['Average win', orDash(p.avgWin, money)],
                ['Average loss', orDash(p.avgLoss, money)],
                ['Per trade', orDash(p.avgTrade, money)],
              ].map(([k, v]) => (
                <div key={k}>
                  <div style={SMALL}>{k}</div>
                  <div className="number-font" style={{ fontSize: 16, fontWeight: 600, marginTop: 2 }}>{v}</div>
                </div>
              ))}
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
            {p.count > 0 && <button className="nav-btn" style={{ fontSize: 12 }} onClick={() => setOpen(open === p.id ? null : p.id)}>{open === p.id ? 'Hide trades' : 'Show trades'}</button>}
            {!p.removed && <button className="nav-btn" style={{ fontSize: 12 }} onClick={() => rename(p)}>Rename</button>}
            {!p.removed && <button className="nav-btn" style={{ fontSize: 12 }} aria-label={`Remove ${p.name}`} onClick={() => onPlays(plays.map((x) => (x.id === p.id ? { ...x, removed: true } : x)))}><Trash2 size={12} /></button>}
          </div>
          {open === p.id && <div style={{ marginTop: 12 }}>{p.trades.map(tradeRow)}</div>}
        </div>
      ))}
      <form onSubmit={add} className="card" style={{ display: 'flex', gap: 10 }}>
        <input placeholder="Add a play" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="nav-btn" type="submit">Add</button>
      </form>
      {stats.untagged.length > 0 && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ fontSize: 14, color: '#a1a1aa' }}>{stats.untagged.length} {stats.untagged.length === 1 ? 'trade has' : 'trades have'} no play yet</div>
            <button className="nav-btn" style={{ fontSize: 12 }} onClick={() => setOpen(open === '' ? null : '')}>{open === '' ? 'Hide' : 'Show'}</button>
          </div>
          {open === '' && <div style={{ marginTop: 12 }}>{stats.untagged.slice(0, 100).map(tradeRow)}</div>}
        </div>
      )}
    </div>
  );
}
