import { readBoundedJson, JsonBodyError } from './bounded-json.ts';
import { solanaPacketLimit } from './solana-signed-transaction.ts';

export const solanaBroadcastBodyLimit = 65536;
const maxBase64Length = Math.ceil(solanaPacketLimit / 3) * 4;

export interface BroadcastOptions {
  timeoutMs?: number;
  skipPreflight?: boolean;
  maxRetries?: number;
}

export class SolanaBroadcastError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = 'SolanaBroadcastError';
  }
}

function validateBroadcastUrl(endpoint: string): URL {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    throw new SolanaBroadcastError('invalid_endpoint', 'Endpoint must be a valid URL');
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) {
    throw new SolanaBroadcastError('invalid_endpoint', 'Endpoint must be a clean HTTPS URL without credentials');
  }
  return url;
}

/**
 * Isolated cryptographic transaction broadcaster.
 * Transmits pre-signed, pre-persisted wire bytes to Solana JSON-RPC.
 * Strictly enforces packet MTU bounds and response bounds.
 */
export async function broadcastSolanaTransaction(
  endpoint: string,
  base64WireTx: string,
  options?: BroadcastOptions,
  fetcher: typeof fetch = fetch
): Promise<string> {
  const url = validateBroadcastUrl(endpoint);

  // Validate wire payload before any network I/O
  if (typeof base64WireTx !== 'string' || base64WireTx.length === 0) {
    throw new SolanaBroadcastError('invalid_wire_encoding', 'Transaction must be a non-empty string');
  }
  if (base64WireTx.length > maxBase64Length) {
    throw new SolanaBroadcastError('wire_too_large', `Transaction exceeds packet limit of ${solanaPacketLimit} bytes`);
  }

  const wireBuffer = Buffer.from(base64WireTx, 'base64');
  if (wireBuffer.length === 0 || wireBuffer.length > solanaPacketLimit || wireBuffer.toString('base64') !== base64WireTx) {
    throw new SolanaBroadcastError('invalid_wire_encoding', 'Transaction is not canonically base64-encoded wire bytes');
  }

  const timeoutMs = options?.timeoutMs ?? 15_000;
  const signal = AbortSignal.timeout(timeoutMs);
  const id = 1;

  const rpcPayload = {
    jsonrpc: '2.0',
    id,
    method: 'sendTransaction',
    params: [
      base64WireTx,
      {
        encoding: 'base64',
        preflightCommitment: 'finalized',
        maxRetries: options?.maxRetries ?? 3,
        skipPreflight: options?.skipPreflight ?? false,
      },
    ],
  };

  let response: Response;
  try {
    response = await fetcher(url, {
      method: 'POST',
      redirect: 'error',
      cache: 'no-store',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(rpcPayload),
    });
  } catch {
    if (signal.aborted) {
      throw new SolanaBroadcastError('broadcast_timeout', 'Broadcast timed out awaiting RPC response');
    }
    throw new SolanaBroadcastError('broadcast_failed', 'Network request failed during broadcast');
  }

  if (!response.ok) {
    void response.body?.cancel().catch(() => {});
    throw new SolanaBroadcastError('broadcast_http_error', `Broadcast HTTP error: ${response.status}`);
  }

  let body: any;
  try {
    body = await readBoundedJson(response, solanaBroadcastBodyLimit, signal);
  } catch (err) {
    if (signal.aborted) {
      throw new SolanaBroadcastError('broadcast_timeout', 'Response reading timed out');
    }
    if (err instanceof JsonBodyError && err.reason === 'too_large') {
      throw new SolanaBroadcastError('response_too_large', 'Broadcast response exceeded maximum byte limit');
    }
    throw new SolanaBroadcastError('invalid_response', 'Malformed response envelope received from RPC');
  }

  if (!body || typeof body !== 'object' || Array.isArray(body) || body.jsonrpc !== '2.0' || body.id !== id) {
    throw new SolanaBroadcastError('invalid_response', 'RPC envelope format invalid');
  }

  if (body.error) {
    const errorMsg = typeof body.error.message === 'string' ? body.error.message : 'Unknown on-chain error';
    throw new SolanaBroadcastError('broadcast_rejected', `Broadcast rejected by validator: ${errorMsg}`);
  }

  if (typeof body.result !== 'string' || body.result.length === 0) {
    throw new SolanaBroadcastError('invalid_signature_returned', 'RPC did not return a valid transaction signature');
  }

  return body.result;
}
