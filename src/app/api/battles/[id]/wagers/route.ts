import { solanaPreviewEnabled, frozenSolanaResponse } from '@/lib/solana-release';
import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import { AccountSessionError, requireAccount } from '@/lib/account-session';
import { readBoundedJson } from '@/lib/bounded-json';
import { verifiedSolanaAddresses } from '@/lib/solana-contract';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!solanaPreviewEnabled) return frozenSolanaResponse();
  const headers = { 'Cache-Control': 'private, no-store' };
  const reply = (error: string, status: number) => Response.json({ error }, { status, headers });

  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) {
    return reply('Request origin not allowed.', 403);
  }

  const { id } = await params;
  if (id.length !== 36 || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return reply('Battle not found.', 404);
  }

  try {
    const cookieStore = await cookies();
    const supabase = createClient(cookieStore);
    const user = await requireAccount(supabase.auth);

    const body = await readBoundedJson(request, 4096, AbortSignal.timeout(5000));
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return reply('Invalid wager payload.', 400);
    }

    const {
      side,
      amount,
      asset: rawAsset,
      idempotencyKey: rawIdempotencyKey,
      sender: rawSender,
      solanaAddress: rawSolanaAddress,
      depositSignature: rawDepositSignature
    } = body as Record<string, unknown>;

    const idempotencyKey = typeof rawIdempotencyKey === 'string' && rawIdempotencyKey.trim().length > 0 ? rawIdempotencyKey.trim() : null;
    const requestedSolAddress = typeof rawSolanaAddress === 'string' && rawSolanaAddress.trim().length > 0
      ? rawSolanaAddress.trim()
      : (typeof rawSender === 'string' && rawSender.trim().length > 0 ? rawSender.trim() : null);
    const depositSig = typeof rawDepositSignature === 'string' && rawDepositSignature.trim().length > 0 ? rawDepositSignature.trim() : null;

    if (side !== 'A' && side !== 'B') {
      return reply('Invalid prediction side. Must be "A" or "B".', 400);
    }

    const asset = typeof rawAsset === 'string' ? rawAsset : 'CREDITS';
    if (!['CREDITS', 'SOL_DEVNET', 'SOL'].includes(asset)) {
      return reply('Invalid wager asset. Must be CREDITS, SOL_DEVNET, or SOL.', 400);
    }

    if (['SOL_DEVNET', 'SOL'].includes(asset)) {
      const solanaAddresses = verifiedSolanaAddresses(user);
      if (solanaAddresses.length === 0) {
        return reply('A verified Solana wallet is required to place SOL prediction wagers.', 403);
      }
      if (requestedSolAddress && !solanaAddresses.includes(requestedSolAddress)) {
        return reply('Selected wallet is not an authenticated Web3 identity of this account.', 403);
      }
    }

    if (typeof amount !== 'number' || !Number.isInteger(amount) || amount <= 0 || amount > Number.MAX_SAFE_INTEGER) {
      return reply('Invalid wager amount. Must be a positive integer.', 400);
    }

    let { data, error } = await supabase.schema('finance').rpc('place_prediction_wager', {
      p_battle: id,
      p_side: side,
      p_amount: amount,
      p_asset: asset,
      p_idempotency_key: idempotencyKey,
      p_solana_address: requestedSolAddress,
      p_deposit_signature: depositSig
    });

    if (error && error.message?.includes('schema "finance" does not exist')) {
      const fallback = await supabase.rpc('place_prediction_wager', {
        p_battle: id,
        p_side: side,
        p_amount: amount,
        p_asset: asset,
        p_idempotency_key: idempotencyKey,
        p_solana_address: requestedSolAddress,
        p_deposit_signature: depositSig
      });
      data = fallback.data;
      error = fallback.error;
    }

    if (error) {
      const msg = error.message || '';
      if (msg.includes('unverified_wallet')) {
        return reply('A verified Solana wallet identity is required to place SOL prediction wagers.', 403);
      }
      if (msg.includes('insufficient_funds') || msg.includes('balance') || msg.includes('violates check constraint') || msg.includes('negative')) {
        return reply('Insufficient balance to place this prediction wager.', 409);
      }
      if (msg.includes('prediction_market_not_open') || msg.includes('battle_not_open')) {
        return reply('This prediction market is closed for new wagers.', 409);
      }
      if (msg.includes('battle_not_active')) {
        return reply('This battle is no longer active for predictions.', 409);
      }
      if (msg.includes('invalid_prediction_side')) {
        return reply('Invalid prediction side.', 400);
      }
      if (msg.includes('invalid_wager_amount')) {
        return reply('Invalid wager amount.', 400);
      }
      return reply(msg || 'Failed to place prediction wager.', 500);
    }

    return Response.json(
      {
        success: true,
        wagerId: data,
        battleId: id,
        side,
        amount,
        asset
      },
      { status: 201, headers }
    );
  } catch (error) {
    if (error instanceof AccountSessionError) {
      return reply(error.status === 401 ? 'Sign in before placing a prediction wager.' : error.message, error.status);
    }
    return reply('Internal service error processing prediction wager.', 500);
  }
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!solanaPreviewEnabled) return frozenSolanaResponse();
  const headers = { 'Cache-Control': 'private, no-store' };
  const reply = (error: string, status: number) => Response.json({ error }, { status, headers });

  const { id } = await params;
  if (id.length !== 36 || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return reply('Battle not found.', 404);
  }

  try {
    const cookieStore = await cookies();
    const supabase = createClient(cookieStore);

    let user: { id: string } | null = null;
    try {
      user = await requireAccount(supabase.auth);
    } catch {
      // Viewer is unauthenticated/anonymous; allowed for public market stats
    }

    // 1. Fetch prediction markets across assets
    let { data: markets, error: marketError } = await supabase
      .schema('finance')
      .from('prediction_markets')
      .select('battle_id, asset, total_staked, staked_a, staked_b, status, fee_bps, total_payout, winning_side, created_at, settled_at')
      .eq('battle_id', id);

    if (marketError && marketError.message?.includes('schema "finance" does not exist')) {
      const fallback = await supabase
        .from('prediction_markets')
        .select('battle_id, asset, total_staked, staked_a, staked_b, status, fee_bps, total_payout, winning_side, created_at, settled_at')
        .eq('battle_id', id);
      markets = fallback.data;
      marketError = fallback.error;
    }

    // 2. Fetch anonymized public wager activity (no raw user UUIDs leaked)
    let { data: recentWagers, error: wagerError } = await supabase
      .schema('finance')
      .from('v_public_prediction_wagers')
      .select('wager_id, battle_id, asset, target_side, amount, locked_odds, quadratic_influence, contributor_alias, contributor_wallet, deposit_signature_masked, status, payout_amount, claim_status, claim_signature, created_at')
      .eq('battle_id', id)
      .order('created_at', { ascending: false })
      .limit(25);

    if (wagerError && wagerError.message?.includes('schema "finance" does not exist')) {
      const fallback = await supabase
        .from('v_public_prediction_wagers')
        .select('wager_id, battle_id, asset, target_side, amount, locked_odds, quadratic_influence, contributor_alias, contributor_wallet, deposit_signature_masked, status, payout_amount, claim_status, claim_signature, created_at')
        .eq('battle_id', id)
        .order('created_at', { ascending: false })
        .limit(25);
      recentWagers = fallback.data;
    }

    // 3. If caller is authenticated, fetch their private wager receipts
    let myWagers: unknown[] = [];
    if (user) {
      const { data: myData } = await supabase
        .schema('finance')
        .from('prediction_wagers')
        .select('id, battle_id, asset, target_side, amount, locked_odds, quadratic_influence, status, payout_amount, claim_status, claim_withdrawal_id, claim_signature, claim_destination, user_alias, solana_address, deposit_signature, created_at, settled_at, claimed_at')
        .eq('battle_id', id)
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });
      myWagers = myData || [];
    }

    // 4. Fetch verifiable settlement manifests if market concluded
    let { data: settlements } = await supabase
      .schema('finance')
      .from('prediction_settlements')
      .select('asset, winning_side, total_staked, staked_winner, staked_loser, distributable_pool, total_payout, platform_rake, dust_amount, winners_count, losers_count, settlement_digest, settled_at')
      .eq('battle_id', id);

    if (!settlements) {
      const fallback = await supabase
        .from('prediction_settlements')
        .select('asset, winning_side, total_staked, staked_winner, staked_loser, distributable_pool, total_payout, platform_rake, dust_amount, winners_count, losers_count, settlement_digest, settled_at')
        .eq('battle_id', id);
      settlements = fallback.data;
    }

    // 5. Calculate dynamic parimutuel multipliers for public view
    const formattedMarkets = (markets || []).map(m => {
      const total = Number(m.total_staked || 0);
      const stakedA = Number(m.staked_a || 0);
      const stakedB = Number(m.staked_b || 0);
      const feeBps = m.fee_bps ?? 250;
      const netPool = total * (1 - feeBps / 10000);

      const oddsA = stakedA > 0 ? Math.max(1.05, Number((netPool / stakedA).toFixed(2))) : 1.85;
      const oddsB = stakedB > 0 ? Math.max(1.05, Number((netPool / stakedB).toFixed(2))) : 2.10;

      return {
        ...m,
        oddsA,
        oddsB
      };
    });

    // 6. Solvency Audit Manifest
    let solvency: Record<string, unknown> | null = null;
    try {
      const { data: solvencyData } = await supabase
        .schema('finance')
        .rpc('verify_battle_pool_solvency', { p_battle: id });
      if (solvencyData && typeof solvencyData === 'object') {
        solvency = solvencyData as Record<string, unknown>;
      }
    } catch {
      // Solvency verification is non-fatal for public metadata
    }

    return Response.json(
      {
        battleId: id,
        markets: formattedMarkets,
        recentWagers: recentWagers || [],
        settlements: settlements || [],
        solvency,
        myWagers
      },
      { headers }
    );
  } catch {
    return reply('Failed to load prediction market information.', 503);
  }
}
