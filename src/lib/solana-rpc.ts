import { JsonBodyError, readBoundedJson } from './bounded-json.ts';

export const solanaRpcBodyLimit = 65536;
function rpcUrl(endpoint: string) {
  let url: URL;
  try { url = new URL(endpoint); } catch { throw new Error('invalid_rpc_url'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) throw new Error('invalid_rpc_url');
  return url;
}

// Different hosts are necessary, but operator review must also establish that
// they use independent providers/backends. Host aliases cannot prove that.
export function createSolanaWitnesses(primary: string, witness: string, fetcher: typeof fetch = fetch) {
  const first = rpcUrl(primary), second = rpcUrl(witness);
  if (first.hostname.toLowerCase().replace(/\.$/, '') === second.hostname.toLowerCase().replace(/\.$/, '')) {
    throw new Error('independent_rpc_required');
  }
  return [createSolanaRpc(first.href, fetcher), createSolanaRpc(second.href, fetcher)] as const;
}
// Only read-only methods used by transfer verification/recovery. No retries or signing
// live here; one timeout covers fetching headers AND reading the response body.
export function createSolanaRpc(endpoint: string, fetcher: typeof fetch = fetch) {
  const url = rpcUrl(endpoint);
  let nextId = 0;
  return async (method: string, params: unknown[]): Promise<unknown> => {
    if (!['getGenesisHash', 'getTransaction', 'getSignatureStatuses', 'getBlockHeight', 'isBlockhashValid', 'getSlot', 'getAccountInfo', 'getLatestBlockhash'].includes(method)) throw new Error('unsupported_rpc_method');
    const id = ++nextId;
    const signal = AbortSignal.timeout(15000);
    try {
      const response = await fetcher(url, {
        method: 'POST', redirect: 'error', cache: 'no-store', signal,
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
      });
      if (!response.ok) {
        void response.body?.cancel().catch(() => {});
        throw new Error('rpc_http_error');
      }
      const body = await readBoundedJson(response, solanaRpcBodyLimit, signal);
      if (!body || typeof body !== 'object' || Array.isArray(body)
        || !('jsonrpc' in body) || body.jsonrpc !== '2.0' || !('id' in body) || body.id !== id
        || Object.hasOwn(body, 'error') || !Object.hasOwn(body, 'result') || !('result' in body)) throw new Error('invalid_rpc_response');
      return body.result;
    } catch (error) {
      if (signal.aborted) throw new Error('rpc_timeout');
      if (error instanceof JsonBodyError && error.reason === 'too_large') throw new Error('rpc_response_too_large');
      // Do not propagate fetch causes, URLs, credentials, or JSON-RPC error data.
      throw new Error('rpc_request_failed');
    }
  };
}
