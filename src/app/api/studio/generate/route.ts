import { generationReceipt } from '@/lib/studio/generation-receipt';
import { putStudioImage, studioImageBucket } from '@/lib/studio/r2';
import {
  createGatewayClient,
  generateGatewayImage,
} from "@/lib/studio/gateway";
import { decodePngBase64 } from "@/lib/studio/image-download";
import { createAdminClient } from "@/utils/supabase/admin";
import {
  studioClient,
  json,
  checked,
  body,
  failure,
} from "@/lib/studio/server";
type GenerationReceipt = {
  id: string;
  status: "running" | "succeeded" | "failed" | "unknown";
  effective_prompt: string;
  user_id: string;
  room_id: string;
  prompt: string;
  parent_id: string | null;
  created_at: string;
  claimed_at: string | null;
  completed_at: string | null;
};
export const runtime = "nodejs";
export const maxDuration = 300;
export async function POST(request: Request) {
  let claimedId: string | undefined;
  try {
    const db = await studioClient();
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user) return json({ error: "Sign in to generate an image." }, 401);
    if (
      !process.env.GALX_API_KEY ||
      !(
        process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
      )
    )
      return json(
        {
          error:
            "Image generation is temporarily unavailable. Please try again later.",
        },
        503,
      );
    studioImageBucket(); // Fail before reserving or charging when the binding is missing.
    const input = await body(request);
    if (
      typeof input.prompt !== "string" ||
      !input.prompt.trim() ||
      input.prompt.length > 12000 ||
      typeof input.id !== "string" ||
      typeof input.room_id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.id) ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.room_id)
    )
      return json(
        { error: "A request ID, room, and prompt are required." },
        400,
      );
    const admin = createAdminClient();
    const { data: g } = checked(
      await db
        .rpc("studio_reserve_generation", {
          p_id: input.id,
          p_room: input.room_id,
          p_prompt: input.prompt.trim(),
          p_parent: input.parent_id || null,
        })
        .single<GenerationReceipt>(),
    );
    if (!g) throw new Error("Generation reservation returned no record");
    if (g.status !== "running") return json({ data: generationReceipt(g) });
    const { data: claim } = checked(
      await admin
        .from("studio_generations")
        .update({ claimed_at: new Date().toISOString() })
        .eq("id", g.id)
        .is("claimed_at", null)
        .eq("status", "running")
        .select()
        .maybeSingle(),
    );
    if (!claim) return json({ data: generationReceipt(g) }, 202);
    claimedId = g.id;
    const openai = createGatewayClient(process.env.GALX_API_KEY);
    const response = await generateGatewayImage(openai, g.effective_prompt, g.id);
    const result = response.data?.[0];
    // The explicit inline contract needs no arbitrary URL fetch.
    const bytes = decodePngBase64(result?.b64_json);
    const path = `${user.id}/${g.id}.png`;
    await putStudioImage(path, bytes);
    const { data: artworkId } = checked(
      await admin.rpc("studio_finish_generation", { p_id: g.id, p_path: path }),
    );
    return json(
      { data: generationReceipt({ ...g, status: "succeeded", artwork_id: artworkId }) },
      201,
    );
  } catch (error) {
    if (claimedId) {
      // Never retry an ambiguous paid call automatically. Preserve the durable receipt for reconciliation.
      try {
        const admin = createAdminClient();
        const result = await admin.from('studio_generations').update({
          status: 'unknown', error: 'Generation could not be confirmed. Contact support before retrying.',
          completed_at: new Date().toISOString(),
        }).eq('id', claimedId).eq('status', 'running');
        if (result.error) console.error('Generation receipt reconciliation deferred');
      } catch { console.error('Generation receipt reconciliation unavailable'); }
      return json({
        error: 'Your request was submitted, but its image result could not be confirmed. Check status before creating again.',
        code: 'generation_unconfirmed', request_id: claimedId,
      }, 503);
    }
    return failure(error);
  }
}
