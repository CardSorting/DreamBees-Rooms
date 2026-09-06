export const accountA = '00000000-0000-4000-8000-000000000001';
export const accountB = '00000000-0000-4000-8000-000000000002';
export function walletFixture() {
  const entries = [
    { title: 'Freestyle · prize received', outcome: 'prize', financial_result: 'gain', base_amount: '200', bonus_amount: '8', returned_amount: '208', net_amount: '108', rank: 1, asset_rank: 1 },
    { title: 'Freestyle · prize below entry cost', outcome: 'prize', financial_result: 'loss', base_amount: '85', bonus_amount: '3', returned_amount: '88', net_amount: '-12', rank: 2, asset_rank: 2 },
    { title: 'Freestyle · no prize', outcome: 'no_prize', financial_result: 'loss', returned_amount: '0', net_amount: '-100', rank: 3, asset_rank: 3 },
    { title: 'Cancelled round', state: 'cancelled', outcome: 'refunded', financial_result: 'break_even', refund_amount: '100', returned_amount: '100', net_amount: '0' },
    { title: 'Awaiting the final result', state: 'locked', outcome: 'pending', financial_result: 'pending', returned_amount: null, net_amount: null },
    { title: 'Devnet test · tiny amount', asset: 'SOL_DEVNET', outcome: 'no_prize', financial_result: 'loss', entry_amount: '1', returned_amount: '0', net_amount: '-1', rank: 3, asset_rank: 2 },
  ].map((r, i) => ({ id: `10000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, battle_id: `20000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
    created_at: '2026-09-05T12:00:00+00:00', asset: 'CREDITS', state: 'settled', rank: null, asset_rank: null,
    entry_amount: '100', base_amount: '0', bonus_amount: '0', refund_amount: '0', ...r }));
  return { balances: [
    { asset: 'CREDITS', decimals: 0, available: '1200', entry_enabled: true },
    { asset: 'SOL', decimals: 9, available: '0', entry_enabled: false },
    { asset: 'SOL_DEVNET', decimals: 9, available: '1000000001', entry_enabled: false },
  ], activity: [], entries };
}
