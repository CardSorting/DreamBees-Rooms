type Failure = 'media_type' | 'too_large' | 'invalid_json' | 'aborted';
export class JsonBodyError extends Error {
  readonly reason: Failure;
  constructor(reason: Failure) { super(reason); this.reason = reason; }
}

// Share the same byte boundary at inbound entry and outbound RPC edges. Count
// streamed (decompressed) bytes; Content-Length is only an early rejection hint.
export async function readBoundedJson(
  message: Pick<Request, 'headers' | 'body'>, limit: number, signal?: AbortSignal,
): Promise<unknown> {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1048576) throw new RangeError('invalid_json_limit');
  const rejectBody = (reason: Failure): never => {
    void message.body?.cancel().catch(() => {});
    throw new JsonBodyError(reason);
  };
  if (signal?.aborted) rejectBody('aborted');
  const mediaType = message.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
  if (mediaType !== 'application/json') rejectBody('media_type');
  const length = message.headers.get('content-length');
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > limit)) rejectBody('too_large');
  if (!message.body) throw new JsonBodyError('invalid_json');
  const reader = message.body.getReader();
  const abort = () => { void reader.cancel().catch(() => {}); };
  signal?.addEventListener('abort', abort, { once: true });
  const bytes = new Uint8Array(limit);
  let size = 0;
  try {
    while (true) {
      if (signal?.aborted) throw new JsonBodyError('aborted');
      const { done, value } = await reader.read();
      if (signal?.aborted) throw new JsonBodyError('aborted');
      if (done) break;
      if (value.byteLength > limit - size) {
        void reader.cancel().catch(() => {});
        throw new JsonBodyError('too_large');
      }
      bytes.set(value, size);
      size += value.byteLength;
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)));
  } catch (error) {
    if (signal?.aborted) throw new JsonBodyError('aborted');
    if (error instanceof JsonBodyError) throw error;
    // Upstream errors may include RPC URLs, auth tokens or response fragments.
    throw new JsonBodyError('invalid_json');
  } finally {
    signal?.removeEventListener('abort', abort);
    reader.releaseLock();
  }
}
