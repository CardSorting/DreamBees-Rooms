import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import { AccountSessionError, requireAccount } from '@/lib/account-session';
import { readBoundedJson } from '@/lib/bounded-json';
import { isSolanaAsset, isSolanaBase58, verifiedSolanaAddresses, type SolanaAsset } from '@/lib/solana-contract';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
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

    const userAddresses = verifiedSolanaAddresses(user);
    if (userAddresses.length === 0) {
      return reply('No verified Solana identity linked to this account.', 403);
    }

    let rawBody: Record<string, unknown> = {};
    try {
      const parsed = await readBoundedJson(request, 2048, AbortSignal.timeout(3000));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        rawBody = parsed as Record<string, unknown>;
      }
    } catch {
      // Body is optional; fallback to default verified wallet
    }

    const asset = (typeof rawBody.asset === 'string' && isSolanaAsset(rawBody.asset))
      ? (rawBody.asset as SolanaAsset)
      : 'SOL_DEVNET';

    const preferredDestination = typeof rawBody.destination === 'string' ? rawBody.destination : null;
    const destination = preferredDestination && userAddresses.includes(preferredDestination)
      ? preferredDestination
      : userAddresses[0];

    if (!isSolanaBase58(destination, 32)) {
      return reply('Invalid destination Solana address.', 400);
    }

    // 1. Fetch user's won wagers for this battle and asset
    let { data: wonWagers, error: wagerError } = await supabase
      .schema('finance')
      .from('prediction_wagers')
      .select('id, asset, amount, payout_amount, status')
      .eq('battle_id', id)
      .eq('user_id', user.id)
      .eq('asset', asset)
      .eq('status', 'won');

    if (wagerError && wagerError.message?.includes('schema "finance" does not exist')) {
      const fallback = await supabase
        .from('prediction_wagers')
        .select('id, asset, amount, payout_amount, status')
        .eq('battle_id', id)
        .eq('user_id', user.id)
        .eq('asset', asset)
        .eq('status', 'won');
      wonWagers = fallback.data;
      wagerError = fallback.error;
    }

    if (wagerError || !wonWagers || wonWagers.length === 0) {
      return reply('No winning prediction wagers found for this battle and asset.', 404);
    }

    const totalWonLamports = wonWagers.reduce((sum, w) => sum + BigInt(w.payout_amount || 0), 0n);
    if (totalWonLamports <= 0n) {
      return reply('Winning prediction balance is zero.', 400);
    }

    // 2. Fetch current ledger balance to bound the disbursement
    let { data: balanceRows } = await supabase
      .schema('finance')
      .from('accounts')
      .select('balance')
      .eq('owner_id', user.id)
      .eq('asset', asset)
      .eq('purpose', 'user')
      .limit(1);

    const availableLamports = BigInt(balanceRows?.[0]?.balance ?? 0);
    const standardFeeLamports = 5000n;

    const claimableLamports = totalWonLamports < availableLamports ? totalWonLamports : availableLamports;
    if (claimableLamports <= standardFeeLamports) {
      return reply('Available balance is insufficient to cover the standard Solana gas reserve (5,000 lamports).', 409);
    }

    const netDisbursementLamports = claimableLamports - standardFeeLamports;

    // 3. Reserve custodial withdrawal outbox entry
    let { data: withdrawalId, error: withdrawError } = await supabase
      .schema('finance')
      .rpc('request_sol_withdrawal', {
        p_asset: asset,
        p_destination: destination,
        p_amount: Number(netDisbursementLamports),
        p_fee_lamports: Number(standardFeeLamports)
      });

    if (withdrawError && withdrawError.message?.includes('schema "finance" does not exist')) {
      const fallback = await supabase.rpc('request_sol_withdrawal', {
        p_asset: asset,
        p_destination: destination,
        p_amount: Number(netDisbursementLamports),
        p_fee_lamports: Number(standardFeeLamports)
      });
      withdrawalId = fallback.data;
      withdrawError = fallback.error;
    }

    if (withdrawError) {
      const msg = withdrawError.message || '';
      if (msg.includes('insufficient_funds')) {
        return reply('Insufficient ledger balance to disburse winnings.', 409);
      }
      return reply(msg || 'Failed to disburse winning prediction payout.', 500);
    }

    return Response.json(
      {
        success: true,
        withdrawalId,
        battleId: id,
        asset,
        destination,
        amountLamports: netDisbursementLamports.toString(),
        feeLamports: standardFeeLamports.toString(),
        status: 'queued',
        message: 'Prediction winnings successfully queued for on-chain broadcast.'
      },
      { status: 201, headers }
    );
  } catch (error) {
    if (error instanceof AccountSessionError) {
      return reply(error.status === 401 ? 'Sign in before claiming winnings.' : error.message, error.status);
    }
    return reply('Internal error processing on-chain winnings claim.', 500);
  }
}
