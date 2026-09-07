import { studioClient, json } from "@/lib/studio/server";
export async function GET() {
  const {
    data: { user },
  } = await (await studioClient()).auth.getUser();
  if (!user) return json({ error: "Sign in required" }, 401);
  try {
    return json({
      iceServers: JSON.parse(process.env.STUDIO_ICE_SERVERS || "[]"),
    });
  } catch {
    return json({ error: "Audio relay configuration is invalid" }, 503);
  }
}
