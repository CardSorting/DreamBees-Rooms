import assert from 'node:assert/strict';
import test from 'node:test';
import { formatAmount } from '../src/lib/money.ts';

test('amount formatting preserves lamports and large credit integers', () => {
  assert.equal(formatAmount('1','SOL'),'0.000000001 SOL');
  assert.equal(formatAmount('1000000001','SOL_DEVNET'),'1.000000001 devnet SOL');
  assert.equal(formatAmount('9007199254740993','CREDITS'),'9,007,199,254,740,993 credits');
});
test('negative lamport amounts retain sign and exact fractional precision', () => {
  assert.equal(formatAmount('-1','SOL'),'−0.000000001 SOL');
  assert.equal(formatAmount('-1000000001','SOL_DEVNET'),'−1.000000001 devnet SOL');
  assert.equal(formatAmount('-12','CREDITS'),'−12 credits');
  assert.equal(formatAmount('0','SOL'),'0 SOL');
});
