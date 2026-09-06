import { assets, type Asset } from './money.ts';
import { JsonBodyError, readBoundedJson } from './bounded-json.ts';

export class EntryRequestError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function readEntryAsset(request: Request): Promise<Asset> {
  let body: unknown;
  try {
    body = await readBoundedJson(request, 512, AbortSignal.any([request.signal, AbortSignal.timeout(5000)]));
  } catch (error) {
    if (error instanceof JsonBodyError) {
      if (error.reason === 'media_type') throw new EntryRequestError('Send a JSON request.', 415);
      if (error.reason === 'too_large') throw new EntryRequestError('Request too large.', 413);
      if (error.reason === 'aborted') throw new EntryRequestError('Entry request timed out. Try again.', 408);
    }
    throw new EntryRequestError('Invalid entry request.', 400);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)
    || Object.keys(body).length !== 1 || !('asset' in body)
    || !assets.includes(body.asset as Asset)) {
    throw new EntryRequestError('Choose a supported entry asset.', 400);
  }
  return body.asset as Asset;
}
