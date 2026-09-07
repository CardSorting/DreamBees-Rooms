import { solanaPreviewEnabled, frozenSolanaResponse } from '@/lib/solana-release';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';
import { AccountSessionError, requireAccount } from '@/lib/account-session';
import { isSolanaAsset, isSolanaBase58, verifiedSolanaAddresses, type SolanaAsset } from '@/lib/solana-contract';

export async function POST(request: Request) {
  if (!solanaPreviewEnabled) return frozenSolanaResponse();
  const headers = { 'Cache-Control': 'private, no-store' };
  const reply = (error: string, status: number, details?: Record<string, unknown>) =>
    NextResponse.json({ error, ...details }, { status, headers });

  if (request.headers.get('origin') && request.headers.get('origin') !== new URL(request.url).origin) {
    return reply('Request origin not allowed.', 403);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return reply('Invalid request body.', 400);
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return reply('Malformed payload.', 400);
  }

  const { address, amount, asset = 'SOL_DEVNET' } = body as Record<string, unknown>;

  if (typeof address !== 'string' || !isSolanaBase58(address, 32)) {
    return reply('Invalid destination wallet address.', 400);
  }
  if (!isSolanaAsset(asset as string)) {
    return reply('Unsupported asset. Must be SOL or SOL_DEVNET.', 400);
  }
  if (typeof amount !== 'string' || !/^[1-9][0-9]*$/.test(amount) || BigInt(amount) > 9007199254740991n) {
    return reply('Invalid withdrawal amount.', 400);
  }

  const solAsset = asset as SolanaAsset;

  try {
    const supabase = createClient(await cookies());
    const user = await requireAccount(supabase.auth);

    // Anti-spoofing: Verify destination is an authenticated Web3 identity of this user
    const userAddresses = verifiedSolanaAddresses(user);
    if (!userAddresses.includes(address)) {
      return reply('Destination address must match a verified wallet connected to your account.', 403);
    }

    const withdrawalId = crypto.randomUUID();

    // Call request_sol_withdrawal as authenticated user
    let { data, error } = await supabase.schema('finance').rpc('request_sol_withdrawal', {
      p_id: withdrawalId,
      p_asset: solAsset,
      p_address: address,
      p_amount: amount,
    });

    if (error) {
      const fallback = await supabase.rpc('request_sol_withdrawal', {
        p_id: withdrawalId,
        p_asset: solAsset,
        p_address: address,
        p_amount: amount,
      });
      data = fallback.data;
      error = fallback.error;
    }

    if (error) {
      const code = error.message || error.code;
      if (code === 'unverified_wallet') {
        return reply('Withdrawals are restricted to wallets that have previously completed a verified deposit.', 400);
      }
      if (code === 'withdrawals_disabled') {
        return reply('Withdrawals are currently paused for this asset.', 400);
      }
      if (code === 'custody_not_configured') {
        return reply('Solana custody is not configured for this asset.', 503);
      }
      if (code === 'insufficient_funds' || code?.includes('insufficient')) {
        return reply('Insufficient balance for this withdrawal amount.', 400);
      }
      return reply(`Withdrawal request rejected: ${code}`, 400);
    }

    return NextResponse.json({
      ok: true,
      withdrawalId: data || withdrawalId,
      asset: solAsset,
      address,
      amount,
      state: 'queued',
      message: 'Withdrawal reserved in ledger outbox. It will be signed and broadcast on-chain shortly.',
    }, { headers });

  } catch (error) {
    if (error instanceof AccountSessionError) {
      return reply(error.status === 401 ? 'Sign in before requesting a withdrawal.' : error.message, error.status);
    }
    const message = error instanceof Error ? error.message : 'Unknown error';
    return reply(`Withdrawal failed: ${message}`, 500);
  }
}
