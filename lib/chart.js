// 1-minute chart math. Times are minutes after midnight, New York time.

export const DAY_START = 4 * 60; // premarket opens 4:00
export const DAY_END = 20 * 60;

const nyParts = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});

export const toNewYork = (iso) => {
  const p = Object.fromEntries(nyParts.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minute: Number(p.hour) * 60 + Number(p.minute) };
};

// The UTC instant of a New York wall-clock minute on a date.
export const newYorkToUtc = (date, minute) => {
  const guess = Date.parse(`${date}T00:00:00Z`) + minute * 60000;
  const seen = toNewYork(new Date(guess).toISOString());
  const drift = Date.parse(`${seen.date}T00:00:00Z`) + seen.minute * 60000 - guess;
  return new Date(guess - drift);
};

// Standard EMA: seeded with the simple average of the first n closes.
export const ema = (closes, n) => {
  const k = 2 / (n + 1);
  const out = [];
  let sum = 0;
  let prev = null;
  closes.forEach((c, i) => {
    if (i < n) sum += c;
    if (i === n - 1) prev = sum / n;
    else if (i >= n) prev = c * k + prev * (1 - k);
    out.push(i >= n - 1 ? prev : null);
  });
  return out;
};

// raw: provider bars, oldest first, including earlier days. The earlier days
// warm up the EMAs, which carry across days. VWAP restarts at each day's first
// premarket bar and uses (high + low + close) / 3.
export const buildDayBars = (raw, date) => {
  const closes = raw.map((b) => b.c);
  const e9 = ema(closes, 9);
  const e20 = ema(closes, 20);
  const bars = [];
  let pv = 0;
  let vol = 0;
  raw.forEach((b, i) => {
    const ny = toNewYork(b.t);
    if (ny.date !== date || ny.minute < DAY_START || ny.minute >= DAY_END) return;
    pv += ((b.h + b.l + b.c) / 3) * b.v;
    vol += b.v;
    bars.push({ m: ny.minute, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v, e9: e9[i], e20: e20[i], vwap: vol ? pv / vol : null });
  });
  return bars;
};

export const minuteOf = (time) => {
  const [h, m] = String(time).split(':').map(Number);
  return h * 60 + m;
};

// Bars around a trade: 45 minutes before the entry to 30 after the exit.
export const tradeWindow = (bars, trade) => {
  const exit = minuteOf(trade.exitTime);
  const entry = trade.kind === 'swing' ? exit : minuteOf(trade.entryTime);
  return bars.filter((b) => b.m >= entry - 45 && b.m <= exit + 30);
};

// Fills belonging to one trade, joined per minute and direction.
export const fillMarks = (fills, trade) => {
  const from = trade.kind === 'swing' ? '00:00:00' : trade.entryTime;
  const marks = {};
  (fills || [])
    .filter((f) => f.symbol === trade.symbol && f.time >= from && f.time <= trade.exitTime)
    .forEach((f) => {
      const m = minuteOf(f.time);
      const buy = f.qty > 0;
      const k = `${m}|${buy}`;
      const q = Math.abs(f.qty);
      const cur = marks[k] || (marks[k] = { m, buy, qty: 0, cost: 0 });
      cur.qty += q;
      cur.cost += q * f.price;
    });
  return Object.values(marks).map(({ cost, ...x }) => ({ ...x, price: cost / x.qty })).sort((a, b) => a.m - b.m);
};

// True when fills sit well outside the candles, e.g. a time zone mismatch.
export const fillsMissCandles = (marks, bars) => {
  const by = new Map(bars.map((b) => [b.m, b]));
  const checked = marks.filter((f) => by.has(f.m));
  const off = checked.filter((f) => { const b = by.get(f.m); return f.price > b.h * 1.02 || f.price < b.l * 0.98; });
  return checked.length > 0 && off.length > checked.length / 2;
};
