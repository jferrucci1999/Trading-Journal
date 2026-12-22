// Today's fills from IBKR's Trade Confirmation Flex Query, or with ?kind=history
// past days and open positions from an Activity Flex Query (IBKR_HISTORY_QUERY_ID).
// Needs IBKR_FLEX_TOKEN, IBKR_FLEX_QUERY_ID and JOURNAL_OWNER_EMAIL in the
// Vercel project's environment variables. Sign-up is open, so only the owner's
// account may read the brokerage data.
import { createClient } from '@supabase/supabase-js';
import { parseFlexTrades, parseFlexHistory, xmlValue } from '../../lib/flex';

export const config = { maxDuration: 60 };

const supabase = createClient('https://jozvwjvryrvemjnbgiya.supabase.co', 'sb_publishable_HHjjzMwnIox4fnsYiXJI6w_pG-bHqXU', { auth: { persistSession: false } });
const BASE = 'https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService';
const BUSY = ['1001', '1004', '1005', '1006', '1007', '1008', '1009', '1019', '1021'];
const HELP = {
  1012: 'Your IBKR token has expired. Create a new one and update it in Vercel.',
  1013: 'Your IBKR token is locked to one IP address. Create one without that limit.',
  1014: 'IBKR does not recognize the query ID.',
  1015: 'IBKR does not recognize the token.',
  1018: 'IBKR is limiting requests. Try again in a few minutes.',
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const history = req.query.kind === 'history';
  const { IBKR_FLEX_TOKEN: token, JOURNAL_OWNER_EMAIL: owner } = process.env;
  const query = history ? process.env.IBKR_HISTORY_QUERY_ID : process.env.IBKR_FLEX_QUERY_ID;
  if (!token || !query || !owner) return res.status(503).json({ code: 'no_key' });

  const login = (req.headers.authorization || '').replace(/^Bearer /, '');
  const { data, error } = login ? await supabase.auth.getUser(login) : { error: true };
  if (error || !data?.user) return res.status(401).json({ error: 'Not signed in.' });
  if ((data.user.email || '').toLowerCase() !== owner.trim().toLowerCase()) return res.status(403).json({ code: 'not_owner', error: 'This account is not set up for the IBKR sync.' });

  // The token travels in the URL, so never log or return these requests.
  const call = async (step, q) => {
    const r = await fetch(`${BASE}/${step}?t=${encodeURIComponent(token.trim())}&q=${encodeURIComponent(q)}&v=3`, { headers: { 'User-Agent': 'Java' } });
    return r.text();
  };
  const fail = (xml) => {
    const code = xmlValue(xml, 'ErrorCode');
    return res.status(502).json({ error: HELP[code] || (BUSY.includes(code) ? 'IBKR is still preparing the report. Try again in a minute.' : `IBKR could not send the report${code ? ` (code ${code})` : ''}.`) });
  };

  try {
    const sent = await call('SendRequest', query.trim());
    const ref = xmlValue(sent, 'ReferenceCode');
    if (!ref) return fail(sent);
    const stopAt = Date.now() + 42000;
    let report = '';
    while (Date.now() < stopAt) {
      await wait(4000);
      report = await call('GetStatement', ref);
      if (report.includes('<FlexQueryResponse')) return res.status(200).json(history ? parseFlexHistory(report) : parseFlexTrades(report));
      const code = xmlValue(report, 'ErrorCode');
      if (!code) return res.status(502).json({ error: 'IBKR sent a format the journal cannot read. Set the query format to XML.' });
      if (!BUSY.includes(code)) return fail(report);
    }
    return fail(report);
  } catch (e) {
    return res.status(502).json({ error: 'Could not reach IBKR.' });
  }
}
