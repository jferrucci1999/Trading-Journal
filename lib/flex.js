// Reads IBKR Trade Confirmation Flex XML into the same fill shape the .tlg
// importer produces, marked source: 'flex'.

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const attrsOf = (tag) => {
  const out = {};
  for (const m of tag.matchAll(/([\w:]+)="([^"]*)"/g)) out[m[1]] = m[2].replace(/&(amp|lt|gt|quot|apos);/g, (_, e) => entities[e]);
  return out;
};
const num = (s) => parseFloat(String(s == null ? '' : s).replace(/,/g, '')) || 0;

export const xmlValue = (xml, name) => (xml.match(new RegExp(`<${name}>([^<]*)</${name}>`)) || [])[1] || '';

const readTime = (a) => {
  const digits = (s) => String(s || '').replace(/\D/g, '');
  let d = digits(a.dateTime);
  if (d.length < 12) d = digits(a.tradeDate) + digits(a.tradeTime).padEnd(6, '0');
  if (d.length < 12) return null;
  d = d.padEnd(14, '0');
  return { date: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`, time: `${d.slice(8, 10)}:${d.slice(10, 12)}:${d.slice(12, 14)}` };
};

export const parseFlexTrades = (xml) => {
  const fills = [];
  let skipped = 0;
  for (const [tag] of xml.matchAll(/<(?:TradeConfirm|Trade)\s[^>]*>/g)) {
    const a = attrsOf(tag);
    if (a.levelOfDetail && a.levelOfDetail.toUpperCase() !== 'EXECUTION') continue;
    if (a.assetCategory && a.assetCategory !== 'STK' && a.assetCategory !== 'OPT') continue;
    const when = readTime(a);
    const id = a.tradeID || a.execID || a.transactionID;
    const price = num(a.price || a.tradePrice);
    const size = Math.abs(num(a.quantity));
    const direction = (a.buySell || '').toUpperCase();
    if (!when || !id || !a.symbol || !size || !price || !/^(BUY|SELL)/.test(direction)) { skipped++; continue; }
    const buy = direction.startsWith('BUY');
    const option = a.assetCategory === 'OPT';
    const codes = a.openCloseIndicator || a.code || a.notes || '';
    const parts = codes.toUpperCase().split(';');
    const closes = parts.includes('C') && !parts.includes('O');
    const multiplier = num(a.multiplier) || (option ? 100 : 1);
    const qty = buy ? size : -size;
    fills.push({
      id, symbol: a.symbol, description: a.description || '', exchange: a.exchange || '',
      side: `${buy ? 'BUY' : 'SELL'}${closes ? 'TOCLOSE' : 'TOOPEN'}`,
      ...when, currency: a.currency || 'USD', codes, qty, multiplier, price,
      proceeds: qty * price * multiplier, // same sign as the .tlg column
      commission: num(a.commission || a.ibCommission),
      instrument: option ? 'option' : 'stock', source: 'flex',
    });
  }
  return { fills, skipped };
};

// Adds synced fills to stored trades. A day that already has a .tlg import is
// left alone, because the .tlg is the final record.
export const mergeFlex = (stored, fills) => {
  const next = { ...stored };
  const dates = [];
  let added = 0;
  const byDate = {};
  fills.forEach((f) => { (byDate[f.date] = byDate[f.date] || []).push(f); });
  Object.entries(byDate).forEach(([date, list]) => {
    const have = stored[date] || [];
    if (have.some((f) => f.source !== 'flex')) return;
    const ids = new Set(have.map((f) => f.id));
    const fresh = list.filter((f) => !ids.has(f.id));
    if (fresh.length === 0) return;
    added += fresh.length;
    dates.push(date);
    next[date] = [...have, ...fresh].sort((a, b) => a.time.localeCompare(b.time));
  });
  return { trades: next, dates, added };
};
