import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { yearStats } from '../lib/playbook';

const money = (v) => `${v >= 0 ? '+' : '−'}$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const tone = (v) => (v >= 0 ? '#10b981' : '#ef4444');
const LABEL = { fontSize: 12, color: '#a1a1aa', marginBottom: 6 };
const pct = (v) => (v == null ? '–' : `${Math.round(v * 100)}%`);

export function YearRecap({ entries, byDate, plays, storage, formatDay }) {
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [text, setText] = useState('');
  const [status, setStatus] = useState('');
  const s = useMemo(() => yearStats(year, entries, byDate, plays), [year, entries, byDate, plays]);
  const key = `recap-year-${year}`;

  useEffect(() => {
    let live = true;
    setText('');
    setStatus('');
    storage.get(key).then((r) => live && setText(r ? r.value : ''), () => live && setStatus('Could not load this entry.'));
    return () => { live = false; };
  }, [key]);

  const save = async () => {
    try { await storage.set(key, text); setStatus('Saved'); } catch (e) { setStatus('Could not save. Try again.'); }
  };
  const peak = Math.max(...s.months.map((m) => Math.abs(m.pnl)), 1);
  const facts = [
    ['Green days', `${s.green} of ${s.days}`],
    ['Trades', s.trades.count],
    ['Win rate', pct(s.trades.winRate)],
    ['Best day', s.best ? `${money(s.best.pnl)} · ${formatDay(s.best.date)}` : '–'],
    ['Worst day', s.worst ? `${money(s.worst.pnl)} · ${formatDay(s.worst.date)}` : '–'],
  ];

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 20 }}>
        <div>
          <div style={{ fontSize: 12, color: '#71717a', marginBottom: 4 }}>YEAR</div>
          <div style={{ fontSize: 16, fontWeight: 600, color: '#e4e4e7' }}>{year}</div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="nav-btn" aria-label="Previous year" onClick={() => setYear(year - 1)}><ChevronLeft size={16} /></button>
          <button className="nav-btn" onClick={() => setYear(thisYear)}>This Year</button>
          <button className="nav-btn" aria-label="Next year" onClick={() => setYear(year + 1)}><ChevronRight size={16} /></button>
        </div>
      </div>

      {s.days === 0 && s.trades.count === 0 ? (
        <div className="card" style={{ textAlign: 'center', color: '#71717a' }}>No data for this year</div>
      ) : (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
            <h3 style={{ fontSize: 18, fontWeight: 600, margin: 0 }}>Yearly Stats</h3>
            <div className="number-font" style={{ fontSize: 20, fontWeight: 600, color: tone(s.pnl) }}>{money(s.pnl)}</div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 16 }}>
            {facts.map(([k, v]) => <div key={k}><div style={LABEL}>{k}</div><div className="number-font" style={{ fontSize: 15, fontWeight: 600 }}>{v}</div></div>)}
          </div>
          <div style={{ ...LABEL, margin: '24px 0 10px' }}>P&L by month</div>
          <div style={{ display: 'grid', gap: 6 }}>
            {s.months.filter((m) => m.days > 0).map((m) => (
              <div key={m.month} style={{ display: 'grid', gridTemplateColumns: '36px minmax(0, 1fr) 100px', alignItems: 'center', gap: 10, fontSize: 13 }}>
                <span style={{ color: '#a1a1aa' }}>{new Date(2026, m.month, 1).toLocaleDateString('en-US', { month: 'short' })}</span>
                <span style={{ height: 10, width: `${(Math.abs(m.pnl) / peak) * 100}%`, minWidth: 2, background: tone(m.pnl), borderRadius: '0 4px 4px 0' }} />
                <span className="number-font" style={{ textAlign: 'right', fontWeight: 600 }}>{money(m.pnl)}</span>
              </div>
            ))}
          </div>
          {s.plays.length > 0 && (
            <>
              <div style={{ ...LABEL, margin: '24px 0 6px' }}>By play</div>
              {s.plays.map((p) => (
                <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '8px 0', borderTop: '1px solid rgba(255,255,255,0.05)', fontSize: 13 }}>
                  <span>{p.name} <span style={{ color: '#a1a1aa' }}>· {p.count} {p.count === 1 ? 'trade' : 'trades'} · {pct(p.winRate)} wins</span></span>
                  <span className="number-font" style={{ fontWeight: 600, color: tone(p.pnl) }}>{money(p.pnl)}</span>
                </div>
              ))}
            </>
          )}
        </div>
      )}

      <div className="card">
        <div style={{ fontSize: 12, letterSpacing: '0.15em', textTransform: 'uppercase', color: '#71717a', marginBottom: 14 }}>Yearly Journal Entry ({year})</div>
        <textarea placeholder="Year in review: what worked, what didn't, what changes next year…" value={text} onChange={(e) => { setText(e.target.value); setStatus(''); }} style={{ minHeight: 120, marginBottom: 12 }} />
        <button onClick={save} style={{ padding: '10px 20px', background: '#3b82f6', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', fontWeight: 600, fontSize: 13 }}>Save Yearly Entry</button>
        {status && <span style={{ marginLeft: 12, fontSize: 13, color: '#a1a1aa' }}>{status}</span>}
      </div>
    </>
  );
}
