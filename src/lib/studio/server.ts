import { readBoundedJson } from "@/lib/bounded-json";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
export async function studioClient() {
  return createClient(await cookies());
}
export function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
export function failure(error: unknown) {
  const message =
    error instanceof Error ? error.message : "Studio request failed";
  const known: Record<string, number> = {
    "Join an active room first": 403,
    "Hourly generation limit reached": 429,
    "A generation is already running": 409,
    "Request key conflict": 409,
    "Invitation unavailable": 404,
    "Remix source unavailable": 404,
    "Only the room owner manages speakers": 403,
    "Audio room is full": 409,
  };
  if (known[message]) return json({ error: message }, known[message]);
  console.error("Studio request failed");
  return json(
    {
      error: "Unable to complete this action. Check your access and try again.",
    },
    400,
  );
}
export async function body(request: Request) {
  if (
    request.headers.get("origin") &&
    request.headers.get("origin") !== new URL(request.url).origin
  )
    throw new Error("Invalid origin");
  const value = await readBoundedJson(request, 65536, request.signal);
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid request");
  return value as Record<string, any>;
}
export function checked<T extends { error: unknown }>(result: T): T {
  if (result.error)
    throw new Error(
      (result.error as { message?: string }).message ||
        "Database request failed",
    );
  return result;
}
