// Brokers write options as SNXX  270115C00025000: root, expiry as yymmdd,
// call or put, then the strike times 1000. Stored data keeps that code; these
// helpers only change how it reads on screen.
export const parseOption = (symbol) => {
  const m = /^([A-Z0-9.]+)\s*(\d{2})(\d{2})(\d{2})([CP])(\d{8})$/.exec(String(symbol || '').trim());
  if (!m) return null;
  return { root: m[1], expiry: `${m[3]}-${m[4]}-20${m[2]}`, type: m[5] === 'C' ? 'Call' : 'Put', strike: Number(m[6]) / 1000 };
};

export const displaySymbol = (symbol) => {
  const o = parseOption(symbol);
  if (!o) return symbol;
  const strike = Number.isInteger(o.strike) ? o.strike : o.strike.toFixed(o.strike * 100 % 1 ? 3 : 2);
  return `${o.root} $${strike} ${o.type}, exp ${o.expiry}`;
};
