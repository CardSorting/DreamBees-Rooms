import { generationReceipt } from '@/lib/studio/generation-receipt';
import {
  studioClient,
  json,
  body,
  checked,
  failure,
} from "@/lib/studio/server";
const resources = [
  "profiles",
  "rooms",
  "members",
  "invitations",
  "generations",
  "artworks",
  "comments",
  "messages",
  "likes",
  "artwork_bookmarks",
  "room_bookmarks",
  "follows",
  "presets",
  "publications",
  "favors",
  "presence",
  "signals",
] as const;
type Resource = (typeof resources)[number];
const fields: Partial<Record<Resource, string[]>> = {
  presets: ["room_id", "title", "prompt"],
  publications: ["artwork_id", "category", "note"],
  favors: ["artwork_id"],
  signals: ["sender_session", "recipient_session", "payload"],
  profiles: ["handle", "display_name", "bio"],
  rooms: ["slug", "title", "description", "visibility", "style_prompt"],
  members: ["room_id"],
  invitations: ["room_id", "invited_user_id"],
  comments: ["artwork_id", "body"],
  messages: ["room_id", "body"],
  likes: ["artwork_id"],
  artwork_bookmarks: ["artwork_id"],
  room_bookmarks: ["room_id"],
  follows: ["followed_id"],
};
const filters = [
  "id",
  "slug",
  "handle",
  "room_id",
  "user_id",
  "artwork_id",
  "followed_id",
  "generation_id",
  "invited_user_id",
  "recipient_session",
];
async function resourceOf(context: { params: Promise<{ resource: string }> }) {
  const { resource } = await context.params;
  if (!resources.includes(resource as Resource))
    throw new Error("Unknown resource");
  return resource as Resource;
}
export async function GET(
  request: Request,
  context: { params: Promise<{ resource: string }> },
) {
  try {
    const resource = await resourceOf(context),
      db = await studioClient(),
      url = new URL(request.url);
    const offset = Math.max(0, Number(url.searchParams.get("offset")) || 0);
    if (!Number.isSafeInteger(offset) || offset > 100000)
      return json({ error: "Invalid page offset." }, 400);
    const table =
      (
        {
          artworks: "studio_artwork_cards",
          rooms: "studio_room_cards",
          profiles: "studio_profile_cards",
        } as Record<string, string>
      )[resource] || `studio_${resource}`;
    let query = db
      .from(table)
      .select("*")
      .order("created_at", { ascending: false })
      .range(offset, offset + 49);
    if (resource === 'generations') {
      const { data: { user }, error } = await db.auth.getUser();
      if (error || !user) return json({ error: 'Sign in to view your image requests.' }, 401);
      query = query.eq('user_id', user.id);
    }
    for (const key of filters)
      if (url.searchParams.has(key))
        query = query.eq(key, url.searchParams.get(key)!);
    if (resource === "presence")
      query = query.gt("last_seen", new Date(Date.now() - 45000).toISOString());
    if (resource === "artworks" && url.searchParams.has("published"))
      query = query.not("publication", "is", null);
    if (resource === "artworks" && url.searchParams.has("saved"))
      query = query.eq("bookmarked", true);
    const search = url.searchParams.get("q")?.trim();
    if (search && resource === "artworks") {
      if (search.length > 200)
        return json({ error: "Search must be 200 characters or fewer." }, 400);
      query = query.ilike("prompt", `%${search.replace(/[\\%_]/g, "\\$&")}%`);
    }
    const rows = checked(await query).data || [];
    if (resource === 'generations') return json({ data: rows.map(generationReceipt) });
    const creatorIds = [
      ...new Set(rows.map((row) => row.user_id).filter(Boolean)),
    ];
    if (creatorIds.length) {
      const creators =
        checked(
          await db
            .from("studio_profiles")
            .select("id,handle,display_name")
            .in("id", creatorIds),
        ).data || [];
      const byId = new Map(creators.map((creator) => [creator.id, creator]));
      for (const row of rows) row.creator = byId.get(row.user_id) || null;
    }
    if (resource === "artworks")
      for (const row of rows) row.image_url = `/api/studio/images/${row.id}`;
    return json({ data: rows });
  } catch (error) {
    return failure(error);
  }
}
export async function POST(
  request: Request,
  context: { params: Promise<{ resource: string }> },
) {
  try {
    const resource = await resourceOf(context),
      db = await studioClient();
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user) return json({ error: "Sign in to continue." }, 401);
    const input = await body(request);
    if (resource === "presence")
      return json({
        data: checked(
          await db.rpc("studio_stage", {
            p_room: input.room_id,
            p_session: input.session_id,
            p_action: input.action,
            p_target: input.target || null,
          }),
        ).data,
      });
    if (resource === "invitations" && input.accept)
      return json({
        data: checked(
          await db.rpc("studio_accept_invitation", { p_id: input.accept }),
        ).data,
      });
    if (!fields[resource])
      return json(
        { error: "This resource is managed by the generation service." },
        405,
      );
    const values: Record<string, unknown> = {};
    for (const field of fields[resource]!)
      if (input[field] !== undefined) values[field] = input[field];
    if (resource === "profiles") values.id = user.id;
    else if (resource === "rooms") values.owner_id = user.id;
    else if (!["invitations", "presets", "signals"].includes(resource))
      values.user_id = user.id;
    const result =
      resource === "profiles"
        ? await db.from("studio_profiles").upsert(values).select().single()
        : await db.from(`studio_${resource}`).insert(values).select().single();
    return json({ data: checked(result).data }, 201);
  } catch (error) {
    return failure(error);
  }
}
export async function PATCH(
  request: Request,
  context: { params: Promise<{ resource: string }> },
) {
  try {
    if ((await resourceOf(context)) !== "rooms")
      return json({ error: "Method unavailable" }, 405);
    const db = await studioClient(),
      input = await body(request);
    const values: Record<string, unknown> = {};
    for (const k of ["title", "description", "style_prompt", "archived"])
      if (input[k] !== undefined) values[k] = input[k];
    return json({
      data: checked(
        await db
          .from("studio_rooms")
          .update(values)
          .eq("id", input.id)
          .select()
          .single(),
      ).data,
    });
  } catch (error) {
    return failure(error);
  }
}
export async function DELETE(
  request: Request,
  context: { params: Promise<{ resource: string }> },
) {
  try {
    const resource = await resourceOf(context),
      db = await studioClient(),
      input = await body(request);
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user) return json({ error: "Sign in to continue." }, 401);
    if (
      ![
        "members",
        "invitations",
        "comments",
        "messages",
        "likes",
        "artwork_bookmarks",
        "room_bookmarks",
        "follows",
        "presets",
        "publications",
        "favors",
        "signals",
      ].includes(resource)
    )
      return json({ error: "Method unavailable" }, 405);
    let query = db.from(`studio_${resource}`).delete();
    const key = [
      "invitations",
      "comments",
      "messages",
      "presets",
      "signals",
    ].includes(resource)
      ? "id"
      : resource === "follows"
        ? "followed_id"
        : resource === "members" || resource === "room_bookmarks"
          ? "room_id"
          : "artwork_id";
    if (typeof input[key] !== "string") throw new Error("Missing target");
    query = query.eq(key, input[key]);
    if (
      !["invitations", "comments", "messages", "presets", "signals"].includes(
        resource,
      )
    )
      query = query.eq(
        "user_id",
        resource === "members" ? input.user_id || user.id : user.id,
      );
    checked(await query);
    return json({ data: true });
  } catch (error) {
    return failure(error);
  }
}
