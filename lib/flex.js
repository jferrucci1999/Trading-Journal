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
    // Expired and assigned options are booked at a price of 0, so 0 is valid.
    const priceText = a.price || a.tradePrice;
    const price = num(priceText);
    const size = Math.abs(num(a.quantity));
    const direction = (a.buySell || '').toUpperCase();
    if (!when || !id || !a.symbol || !size || !priceText || !/^(BUY|SELL)/.test(direction)) { skipped++; continue; }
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
    if (have.some((f) => f.source !== 'flex' || f.final)) return;
    const ids = new Set(have.map((f) => f.id));
    const fresh = list.filter((f) => !ids.has(f.id));
    if (fresh.length === 0) return;
    added += fresh.length;
    dates.push(date);
    next[date] = [...have, ...fresh].sort((a, b) => a.time.localeCompare(b.time));
  });
  return { trades: next, dates, added };
};

// The Activity Flex Query: past days' final trades, plus what was still open
// at the end of its last day, with the cost of each position.
export const parseFlexHistory = (xml) => {
  const { fills, skipped } = parseFlexTrades(xml);
  const open = [...xml.matchAll(/<OpenPosition\s[^>]*>/g)].map(([tag]) => attrsOf(tag));
  const dateOf = (name) => {
    const d = String((xml.match(new RegExp(`<FlexStatement\\s[^>]*?${name}="([^"]*)"`)) || [])[1] || '').replace(/\D/g, '');
    return d.length === 8 ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}` : null;
  };
  const from = dateOf('fromDate');
  const through = dateOf('toDate');
  const byLot = open.filter((a) => /^(closed_?)?lots?$/i.test(a.levelOfDetail || ''));
  const lots = (byLot.length ? byLot : open)
    .filter((a) => a.assetCategory === 'STK' || a.assetCategory === 'OPT')
    .sort((a, b) => String(a.openDateTime || '').localeCompare(String(b.openDateTime || '')))
    .map((a) => {
      const qty = num(a.position || a.quantity);
      const multiplier = num(a.multiplier) || (a.assetCategory === 'OPT' ? 100 : 1);
      const price = a.costBasisMoney ? num(a.costBasisMoney) / (qty * multiplier) : num(a.costBasisPrice);
      return { symbol: a.symbol, qty, multiplier, price, instrument: a.assetCategory === 'OPT' ? 'option' : 'stock' };
    })
    .filter((l) => l.symbol && l.qty);
  // No section at all means the query is missing it, not that nothing is held.
  return { fills, skipped, from, through, lots: /<OpenPositions[\s/>]/.test(xml) ? lots : null };
};

// Fills in missed days and replaces same-day synced fills with the final ones.
// Days that have a .tlg import are left alone.
export const mergeHistory = (stored, fills, through) => {
  const next = { ...stored };
  const byDate = {};
  fills.forEach((f) => { if (!through || f.date <= through) (byDate[f.date] = byDate[f.date] || []).push({ ...f, final: true }); });
  const dates = Object.keys(byDate).filter((date) => {
    const have = stored[date] || [];
    if (have.some((f) => f.source !== 'flex')) return false;
    return !(have.length === byDate[date].length && have.every((f) => f.final));
  });
  dates.forEach((date) => { next[date] = byDate[date].sort((a, b) => a.time.localeCompare(b.time)); });
  return { trades: next, dates };
};

// What was held just before the history starts, worked back from what is held at
// its end. Quantities only. It clears out positions the journal still thinks are
// open because the days when they were closed were never imported.
export const openingPositions = ({ from, fills, lots }) => {
  if (!from || !lots) return null;
  const held = {};
  lots.forEach((l) => { held[l.symbol] = held[l.symbol] || { ...l, qty: 0, price: null }; held[l.symbol].qty += l.qty; });
  fills.forEach((f) => {
    held[f.symbol] = held[f.symbol] || { symbol: f.symbol, qty: 0, multiplier: f.multiplier, price: null, instrument: f.instrument };
    held[f.symbol].qty -= f.qty;
  });
  const date = new Date(Date.parse(`${from}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
  return { date, lots: Object.values(held).filter((l) => Math.abs(l.qty) > 1e-6) };
};
