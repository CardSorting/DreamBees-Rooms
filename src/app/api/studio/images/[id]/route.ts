import { studioClient } from '@/lib/studio/server';
import { studioImageBucket, studioImageKey } from '@/lib/studio/r2';
export const dynamic = 'force-dynamic';
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response(null, {status:404, headers});
  try {
    // Authorize on every read through the caller's RLS session, before touching R2.
    const db = await studioClient();
    const { data, error } = await db.from('studio_artworks').select('storage_path').eq('id', id).maybeSingle();
    if (error) return new Response(null, {status:503, headers});
    if (!data) return new Response(null, {status:404, headers});
    const object = await studioImageBucket().get(studioImageKey(data.storage_path));
    if (!object) return new Response(null, {status:404, headers});
    // Bridge Worker stream types to the standard Web stream used by Next.js.
    // Stream chunks without buffering the image, and propagate cancellation to R2.
    const reader = object.body.getReader();
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const result = await reader.read();
          if (result.done) { controller.close(); reader.releaseLock(); }
          else controller.enqueue(result.value);
        } catch (error) { controller.error(error); reader.releaseLock(); }
      },
      async cancel(reason) { try { await reader.cancel(reason); } finally { reader.releaseLock(); } },
    });
    return new Response(stream, {headers: { ...headers, 'Content-Type': 'image/png', 'Content-Length': String(object.size) }});
  } catch {
    return new Response(null, {status:503, headers});
  }
}
