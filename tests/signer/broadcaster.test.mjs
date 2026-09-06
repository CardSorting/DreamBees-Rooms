import test from 'node:test';
import assert from 'node:assert/strict';
import { broadcastSolanaTransaction, SolanaBroadcastError } from '../../src/lib/solana-broadcast.ts';

const validRpcUrl = 'https://api.devnet.solana.com';
const fakeSignature = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d1111111111111111111111111111111111111111';
// 100-byte valid base64 payload
const validWireTx = Buffer.alloc(100, 1).toString('base64');

test('broadcastSolanaTransaction rejects invalid or insecure RPC endpoints', async () => {
  for (const badUrl of ['http://devnet.solana.com', 'not-a-url', 'https://user:pass@rpc.com', 'https://rpc.com/#tag']) {
    await assert.rejects(
      () => broadcastSolanaTransaction(badUrl, validWireTx),
      (err) => err instanceof SolanaBroadcastError && err.code === 'invalid_endpoint'
    );
  }
});

test('broadcastSolanaTransaction rejects malformed or oversized wire transactions', async () => {
  // Empty
  await assert.rejects(
    () => broadcastSolanaTransaction(validRpcUrl, ''),
    (err) => err instanceof SolanaBroadcastError && err.code === 'invalid_wire_encoding'
  );

  // Non-base64 characters
  await assert.rejects(
    () => broadcastSolanaTransaction(validRpcUrl, '%%%not_base64%%%'),
    (err) => err instanceof SolanaBroadcastError && err.code === 'invalid_wire_encoding'
  );

  // Oversized (> 1232 bytes)
  const oversizedWire = Buffer.alloc(1300).toString('base64');
  await assert.rejects(
    () => broadcastSolanaTransaction(validRpcUrl, oversizedWire),
    (err) => err instanceof SolanaBroadcastError && (err.code === 'wire_too_large' || err.code === 'invalid_wire_encoding')
  );
});

test('broadcastSolanaTransaction dispatches canonical JSON-RPC payload and parses signature', async () => {
  let capturedRequest = null;

  const mockFetcher = async (url, init) => {
    capturedRequest = {
      url: String(url),
      method: init.method,
      headers: init.headers,
      body: JSON.parse(init.body),
    };

    return new Response(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        result: fakeSignature,
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  };

  const sig = await broadcastSolanaTransaction(validRpcUrl, validWireTx, { maxRetries: 5 }, mockFetcher);

  assert.equal(sig, fakeSignature);
  assert.equal(capturedRequest.url, 'https://api.devnet.solana.com/');
  assert.equal(capturedRequest.method, 'POST');
  assert.equal(capturedRequest.body.method, 'sendTransaction');
  assert.equal(capturedRequest.body.params[0], validWireTx);
  assert.equal(capturedRequest.body.params[1].maxRetries, 5);
  assert.equal(capturedRequest.body.params[1].encoding, 'base64');
});

test('broadcastSolanaTransaction handles on-chain rejection from validator', async () => {
  const mockFetcher = async () => {
    return new Response(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        error: {
          code: -32002,
          message: 'Transaction simulation failed: Blockhash not found',
        },
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  };

  await assert.rejects(
    () => broadcastSolanaTransaction(validRpcUrl, validWireTx, {}, mockFetcher),
    (err) => err instanceof SolanaBroadcastError && err.code === 'broadcast_rejected' && err.message.includes('Blockhash not found')
  );
});

test('broadcastSolanaTransaction handles HTTP error status safely', async () => {
  const mockFetcher = async () => {
    return new Response('Rate limited', { status: 429 });
  };

  await assert.rejects(
    () => broadcastSolanaTransaction(validRpcUrl, validWireTx, {}, mockFetcher),
    (err) => err instanceof SolanaBroadcastError && err.code === 'broadcast_http_error'
  );
});
