import test from 'node:test';
import assert from 'node:assert/strict';
import { displaySymbol } from './symbol.js';
test('options read as ticker, strike, type and expiry; stocks are unchanged', () => {
  assert.equal(displaySymbol('SNXX  270115C00025000'), 'SNXX $25 Call, exp 01-15-2027');
  assert.equal(displaySymbol('F     261218P00012500'), 'F $12.50 Put, exp 12-18-2026');
  assert.equal(displaySymbol('ASTS'), 'ASTS');
  assert.equal(displaySymbol('BRK B'), 'BRK B');
});
