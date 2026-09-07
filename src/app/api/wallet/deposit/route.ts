import { solanaPreviewEnabled, frozenSolanaResponse } from '@/lib/solana-release';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';
import { createAdminClient } from '@/utils/supabase/admin';
import { AccountSessionError, requireAccount } from '@/lib/account-session';
import { isSolanaAsset, isSolanaBase58, solanaGenesis, verifiedSolanaAddresses, type SolanaAsset } from '@/lib/solana-contract';
import { createSolanaWitnesses } from '@/lib/solana-rpc';
import { verifyWitnessedSolanaTransfer } from '@/lib/solana-deposit';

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

  const { signature, sender, asset = 'SOL_DEVNET' } = body as Record<string, unknown>;

  if (typeof signature !== 'string' || !isSolanaBase58(signature, 64)) {
    return reply('Invalid transaction signature format.', 400);
  }
  if (typeof sender !== 'string' || !isSolanaBase58(sender, 32)) {
    return reply('Invalid sender wallet address format.', 400);
  }
  if (!isSolanaAsset(asset as string)) {
    return reply('Unsupported asset. Must be SOL or SOL_DEVNET.', 400);
  }

  const solAsset = asset as SolanaAsset;

  try {
    const supabase = createClient(await cookies());
    const user = await requireAccount(supabase.auth);

    // Anti-spoofing: Verify sender is an authenticated Web3 identity of this user
    const userAddresses = verifiedSolanaAddresses(user);
    if (!userAddresses.includes(sender)) {
      return reply('Sender address is not a verified Solana identity for this account.', 403);
    }

    const admin = createAdminClient();

    // Fetch custody configuration
    let config: { asset: string; genesis_hash: string; treasury: string; deposits_enabled: boolean } | null = null;
    const { data: configRows, error: configError } = await admin
      .schema('finance')
      .rpc('get_solana_custody_relational', { p_asset: solAsset });

    if (!configError && Array.isArray(configRows) && configRows.length > 0) {
      config = configRows[0];
    } else {
      const { data: legacyConfig, error: legacyError } = await admin.rpc('solana_custody_config', { p_asset: solAsset });
      if (!legacyError && legacyConfig) config = legacyConfig;
    }

    if (!config) {
      return reply('Solana custody is not configured for this asset.', 503);
    }
    if (!config.deposits_enabled) {
      return reply('Deposits are currently disabled for this asset.', 400);
    }
    if (config.genesis_hash !== solanaGenesis[solAsset]) {
      return reply('Custody network genesis mismatch.', 500);
    }

    // Connect to dual independent RPC witnesses
    const rpcA = process.env.SOLANA_RPC_URL;
    const rpcB = process.env.SOLANA_WITNESS_RPC_URL;

    if (!rpcA || !rpcB) {
      return reply('Solana RPC witness endpoints are not configured on the server.', 503);
    }

    const rpcs = createSolanaWitnesses(rpcA, rpcB);

    // Verify deposit transaction against dual witnesses
    const receipt = await verifyWitnessedSolanaTransfer({
      asset: solAsset,
      sender,
      signature,
      treasury: config.treasury,
      expectedGenesis: config.genesis_hash,
      rpcs,
    });

    // Credit user balance in double-entry PostgreSQL ledger
    let recordResult = await admin.schema('finance').rpc('record_sol_deposit', {
      p_signature: signature,
      p_asset: solAsset,
      p_user: user.id,
      p_sender: sender,
      p_treasury: config.treasury,
      p_amount: receipt.amount,
      p_slot: receipt.slot,
    });

    if (recordResult.error) {
      recordResult = await admin.rpc('record_sol_deposit', {
        p_signature: signature,
        p_asset: solAsset,
        p_user: user.id,
        p_sender: sender,
        p_treasury: config.treasury,
        p_amount: receipt.amount,
        p_slot: receipt.slot,
      });
    }

    if (recordResult.error) {
      const code = recordResult.error.message || recordResult.error.code;
      if (code === 'deposit_conflict') {
        return reply('This deposit signature was already credited to another transaction.', 409);
      }
      return reply(`Deposit rejected by ledger: ${code}`, 400);
    }

    return NextResponse.json({
      ok: true,
      transferId: recordResult.data,
      signature,
      asset: solAsset,
      amount: receipt.amount,
      slot: receipt.slot,
    }, { headers });

  } catch (error) {
    if (error instanceof AccountSessionError) {
      return reply(error.status === 401 ? 'Sign in before making a deposit.' : error.message, error.status);
    }
    const message = error instanceof Error ? error.message : 'Unknown error';
    if (message.includes('awaiting_finality')) {
      return reply('Deposit transaction is awaiting finality on Solana. Please wait a few seconds and try again.', 202);
    }
    if (message.includes('wrong_network')) {
      return reply('Transaction was executed on an incorrect Solana cluster.', 400);
    }
    if (message.includes('transfer_mismatch')) {
      return reply('Transaction does not match expected deposit transfer to treasury.', 400);
    }
    if (message.includes('rpc_evidence_disagreement')) {
      return reply('RPC witness disagreement. Please wait a moment and try again.', 503);
    }
    return reply(`Deposit verification failed: ${message}`, 500);
  }
}
