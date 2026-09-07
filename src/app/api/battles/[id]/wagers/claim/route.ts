import { solanaPreviewEnabled, frozenSolanaResponse } from '@/lib/solana-release';
import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import { AccountSessionError, requireAccount } from '@/lib/account-session';
import { readBoundedJson } from '@/lib/bounded-json';
import { isSolanaAsset, isSolanaBase58, verifiedSolanaAddresses, type SolanaAsset } from '@/lib/solana-contract';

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

    const wagerId = typeof rawBody.wagerId === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawBody.wagerId)
      ? rawBody.wagerId
      : null;

    // Call atomic stored procedure: single wager claim or batch battle claim
    if (wagerId) {
      let { data: claimResult, error: claimError } = await supabase
        .schema('finance')
        .rpc('claim_prediction_wager', {
          p_wager_id: wagerId,
          p_destination: destination,
        });

      if (claimError && claimError.message?.includes('schema "finance" does not exist')) {
        const fallback = await supabase.rpc('claim_prediction_wager', {
          p_wager_id: wagerId,
          p_destination: destination,
        });
        claimResult = fallback.data;
        claimError = fallback.error;
      }

      if (claimError) {
        const msg = claimError.message || '';
        if (msg.includes('wager_already_claimed')) {
          return reply('This prediction wager has already been claimed.', 409);
        }
        if (msg.includes('insufficient_funds')) {
          return reply('Available balance is insufficient to disburse winnings.', 409);
        }
        if (msg.includes('payout_insufficient_for_fee')) {
          return reply('Winning payout is insufficient to cover the Solana network gas fee reserve.', 409);
        }
        if (msg.includes('wager_not_won')) {
          return reply('Only winning prediction slips are eligible for on-chain payout.', 400);
        }
        if (msg.includes('wager_not_found')) {
          return reply('Prediction wager not found.', 404);
        }
        if (msg.includes('unverified_wallet') || msg.includes('unauthorized')) {
          return reply('Destination address must be an authenticated Web3 identity of your account.', 403);
        }
        return reply(msg || 'Failed to claim winning prediction.', 500);
      }

      const resObj = typeof claimResult === 'object' && claimResult !== null ? (claimResult as Record<string, unknown>) : {};
      const status = typeof resObj.status === 'string' ? resObj.status : 'queued';
      const signature = typeof resObj.signature === 'string' ? resObj.signature : null;
      const explorerUrl = signature
        ? `https://explorer.solana.com/tx/${signature}${asset === 'SOL_DEVNET' ? '?cluster=devnet' : ''}`
        : null;

      const message = status === 'confirmed'
        ? 'Winning prediction payout confirmed on Solana.'
        : (status === 'in_flight'
          ? 'Winning prediction payout is already in flight to Solana.'
          : 'Winning prediction payout successfully reserved and enqueued for on-chain broadcast.');

      return Response.json(
        {
          success: true,
          battleId: id,
          wagerId,
          withdrawalId: resObj.withdrawal_id,
          signature,
          amountLamports: String(resObj.amount_lamports || '0'),
          feeLamports: String(resObj.fee_lamports || '5000'),
          destination: resObj.destination || destination,
          status,
          explorerUrl,
          message
        },
        { status: status === 'queued' ? 201 : 200, headers }
      );
    } else {
      // Batch claim all eligible wagers for this battle
      let { data: batchResult, error: batchError } = await supabase
        .schema('finance')
        .rpc('claim_battle_prediction_wagers', {
          p_battle: id,
          p_asset: asset,
          p_destination: destination,
        });

      if (batchError && batchError.message?.includes('schema "finance" does not exist')) {
        const fallback = await supabase.rpc('claim_battle_prediction_wagers', {
          p_battle: id,
          p_asset: asset,
          p_destination: destination,
        });
        batchResult = fallback.data;
        batchError = fallback.error;
      }

      if (batchError) {
        const msg = batchError.message || '';
        if (msg.includes('wager_already_claimed')) {
          return reply('All winning prediction wagers for this battle have already been claimed.', 409);
        }
        if (msg.includes('insufficient_funds')) {
          return reply('Available balance is insufficient to disburse winnings.', 409);
        }
        return reply(msg || 'Failed to claim winning predictions.', 500);
      }

      const batchObj = typeof batchResult === 'object' && batchResult !== null ? (batchResult as Record<string, unknown>) : {};
      const claimedCount = Number(batchObj.claimed_count || 0);

      if (claimedCount === 0) {
        return reply('No unclaimed winning prediction wagers found for this battle and asset.', 404);
      }

      return Response.json(
        {
          success: true,
          battleId: id,
          asset,
          claimedCount,
          claims: batchObj.claims || [],
          status: 'queued',
          message: `Successfully queued ${claimedCount} winning prediction payouts for on-chain broadcast.`
        },
        { status: 201, headers }
      );
    }
  } catch (error) {
    if (error instanceof AccountSessionError) {
      return reply(error.status === 401 ? 'Sign in before claiming winnings.' : error.message, error.status);
    }
    return reply('Internal error processing on-chain winnings claim.', 500);
  }
}
