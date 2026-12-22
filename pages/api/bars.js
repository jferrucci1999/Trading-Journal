// 1-minute bars with 9 EMA, 20 EMA and VWAP for one symbol and day.
// The Alpaca key stays on the server: set ALPACA_KEY_ID and ALPACA_SECRET_KEY
// in the Vercel project's environment variables.
import { createClient } from '@supabase/supabase-js';
import { buildDayBars, newYorkToUtc, DAY_START, DAY_END } from '../../lib/chart';

const supabase = createClient('https://jozvwjvryrvemjnbgiya.supabase.co', 'sb_publishable_HHjjzMwnIox4fnsYiXJI6w_pG-bHqXU', { auth: { persistSession: false } });
const DELAY_MS = 16 * 60000; // the free plan refuses the latest 15 minutes

export default async function handler(req, res) {
  const { ALPACA_KEY_ID: id, ALPACA_SECRET_KEY: secret } = process.env;
  if (!id || !secret) return res.status(503).json({ code: 'no_key' });

  // Only signed-in journal users may spend the key's request allowance.
  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  const { data, error } = token ? await supabase.auth.getUser(token) : { error: true };
  if (error || !data?.user) return res.status(401).json({ error: 'Not signed in.' });

  const symbol = String(req.query.symbol || '').toUpperCase().replace(' ', '.');
  const date = String(req.query.date || '');
  if (!/^[A-Z.]{1,10}$/.test(symbol) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: 'Bad symbol or date.' });

  const dayEnd = newYorkToUtc(date, DAY_END).getTime();
  const end = Math.min(dayEnd, Date.now() - DELAY_MS);
  const start = newYorkToUtc(date, DAY_START).getTime();
  if (end <= start) return res.status(200).json({ bars: [] });

  const query = new URLSearchParams({
    timeframe: '1Min', feed: 'sip', adjustment: 'raw', limit: '10000',
    start: new Date(start - 5 * 86400000).toISOString(), // spans a long weekend
    end: new Date(end).toISOString(),
  });
  const raw = [];
  try {
    for (let page = 0; page < 5; page++) {
      const r = await fetch(`https://data.alpaca.markets/v2/stocks/${symbol}/bars?${query}`, {
        headers: { 'APCA-API-KEY-ID': id, 'APCA-API-SECRET-KEY': secret },
      });
      if (!r.ok) return res.status(502).json({ error: `The price data service refused the request (${r.status}).` });
      const body = await r.json();
      raw.push(...(body.bars || []));
      if (!body.next_page_token) break;
      query.set('page_token', body.next_page_token);
    }
  } catch (e) {
    return res.status(502).json({ error: 'Could not reach the price data service.' });
  }
  if (end === dayEnd) res.setHeader('Cache-Control', 'private, max-age=86400');
  return res.status(200).json({ bars: buildDayBars(raw, date) });
}
