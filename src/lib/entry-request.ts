import { assets, type Asset } from './money.ts';

export class EntryRequestError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

// Bound bytes while reading, including chunked bodies and dishonest length headers.
export async function readEntryAsset(request: Request): Promise<Asset> {
  const limit = 512;
  const mediaType = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
  if (mediaType !== 'application/json') throw new EntryRequestError('Send a JSON request.', 415);
  const length = request.headers.get('content-length');
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > limit)) {
    void request.body?.cancel().catch(() => {});
    throw new EntryRequestError('Request too large.', 413);
  }
  if (!request.body) throw new EntryRequestError('Invalid entry request.', 400);
  const reader = request.body.getReader();
  const bytes = new Uint8Array(limit);
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.byteLength > limit - size) {
        void reader.cancel().catch(() => {});
        throw new EntryRequestError('Request too large.', 413);
      }
      bytes.set(value, size);
      size += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)));
  } catch {
    throw new EntryRequestError('Invalid entry request.', 400);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)
    || Object.keys(body).length !== 1 || !('asset' in body)
    || !assets.includes(body.asset as Asset)) {
    throw new EntryRequestError('Choose a supported entry asset.', 400);
  }
  return body.asset as Asset;
}
