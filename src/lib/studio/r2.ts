import { getCloudflareContext } from '@opennextjs/cloudflare';

export function studioImageBucket() {
  const bucket = getCloudflareContext().env.STUDIO_IMAGES;
  if (!bucket) throw new Error('Image storage unavailable');
  return bucket;
}

export function studioImageKey(path: string) {
  if (!/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.png$/i.test(path)) throw new Error('Invalid image path');
  return `studio-artworks/${path}`;
}

export async function putStudioImage(path: string, bytes: Uint8Array) {
  const result = await studioImageBucket().put(studioImageKey(path), bytes, {
    httpMetadata: { contentType: 'image/png', cacheControl: 'private, no-store' },
    onlyIf: { etagDoesNotMatch: '*' },
  });
  if (!result) throw new Error('Image already exists');
}
