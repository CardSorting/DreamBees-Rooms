"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { solanaPreviewEnabled } from "@/lib/solana-release";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import "./studio.css";
import { AudioStage } from "./AudioStage";
type Row = { id: string; [key: string]: any };
async function api(
  resource: string,
  method = "GET",
  values?: unknown,
): Promise<any> {
  const response = await fetch(`/api/studio/${resource}`, {
    method,
    cache: "no-store",
    headers: values ? { "Content-Type": "application/json" } : undefined,
    body: values ? JSON.stringify(values) : undefined,
    signal: AbortSignal.timeout(resource === "generate" ? 300000 : 20000),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Request failed");
  return result.data;
}
export function StudioNavigation({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const links = [
    ["/rooms/mainstream", "Rooms"],
    ["/watchlist", "Saved"],
    ["/u/me", "My studio"],
    ["/tournament", "Battle royale"],
    ...(solanaPreviewEnabled ? [["/wallet", "Wallet"]] : []),
    ["/profile", "Account"],
  ];
  return (
    <div className="studio-root">
      <a className="studio-skip" href="#workspace-content">
        Skip to content
      </a>
      <aside className="studio-sidebar">
        <Link className="studio-brand" href="/rooms/mainstream">
          DreamBees<span>Shared creative spaces</span>
        </Link>
        <nav aria-label="Main navigation">
          {links.map(([href, label]) => (
            <Link
              key={href}
              href={href}
              aria-current={
                pathname === href ||
                (href === "/rooms/mainstream" && pathname.startsWith("/rooms/"))
                  ? "page"
                  : undefined
              }
            >
              {label}
            </Link>
          ))}
        </nav>
      </aside>
      <div id="workspace-content" className="studio-content" tabIndex={-1}>
        {children}
      </div>
    </div>
  );
}

export function StudioWorkspace({
  slug,
  artId,
  handle,
  saved = false,
}: {
  slug?: string;
  artId?: string;
  handle?: string;
  saved?: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const loadRevision = useRef(0);
  const section =
    searchParams.get("section") === "conversation" ? "conversation" : "gallery";
  const [user, setUser] = useState<string | null>(null),
    [rooms, setRooms] = useState<Row[]>([]),
    [arts, setArts] = useState<Row[]>([]),
    [profiles, setProfiles] = useState<Row[]>([]);
  const [messages, setMessages] = useState<Row[]>([]),
    [comments, setComments] = useState<Row[]>([]),
    [roomBookmarks, setRoomBookmarks] = useState<Row[]>([]),
    [members, setMembers] = useState<Row[]>([]),
    [requests, setRequests] = useState<Row[]>([]),
    [follows, setFollows] = useState<Row[]>([]),
    [invites, setInvites] = useState<Row[]>([]);
  const [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [prompt, setPrompt] = useState(""),
    [parent, setParent] = useState<string | null>(null),
    [offset, setOffset] = useState(0),
    [search, setSearch] = useState(searchParams.get("q") || "");
  const [searchQuery, setSearchQuery] = useState(searchParams.get("q") || "");
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchQuery(search);
      setOffset(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);
  const [presets, setPresets] = useState<Row[]>([]),
    [feed, setFeed] = useState("room");
  const [generationKey, setGenerationKey] = useState<string | null>(null);
  const room = rooms.find((r) => r.slug === slug),
    profile =
      handle === "me"
        ? profiles.find((p) => p.id === user)
        : profiles.find(
            (p) => p.handle.toLowerCase() === handle?.toLowerCase(),
          );
  const me = profiles.find((p) => p.id === user),
    name = (id: string) =>
      profiles.find((p) => p.id === id)?.display_name || "Creator";
  const load = useCallback(async () => {
    const revision = ++loadRevision.current;
    try {
      const authResponse = await fetch("/api/auth/me", {
        cache: "no-store",
        signal: AbortSignal.timeout(20000),
      });
      if (!authResponse.ok && authResponse.status !== 401)
        throw new Error("Account service unavailable. Try again.");
      const authData = await authResponse.json();
      const uid = authData.user?.id || null;
      if (revision !== loadRevision.current) return;
      const [rs, ps] = await Promise.all([api("rooms"), api("profiles")]);
      if (slug && !rs.some((r: Row) => r.slug === slug))
        rs.push(...(await api(`rooms?slug=${encodeURIComponent(slug)}`)));
      if (uid && !ps.some((p: Row) => p.id === uid))
        ps.push(...(await api(`profiles?id=${uid}`)));
      if (
        handle &&
        handle !== "me" &&
        !ps.some((p: Row) => p.handle.toLowerCase() === handle.toLowerCase())
      )
        ps.push(
          ...(await api(`profiles?handle=${encodeURIComponent(handle)}`)),
        );
      if (revision !== loadRevision.current) return;
      const current = rs.find((r: Row) => r.slug === slug),
        target = ps.find((p: Row) =>
          handle === "me"
            ? p.id === uid
            : p.handle.toLowerCase() === handle?.toLowerCase(),
        );
      const query = artId
        ? `id=${encodeURIComponent(artId)}`
        : handle
          ? target
            ? `user_id=${target.id}`
            : "id=00000000-0000-0000-0000-000000000000"
          : current
            ? `room_id=${current.id}`
            : "";
      const [
        as,
        rbs,
        fs,
        ms,
        mb,
        presetsData,
        commentsData,
        generations,
        invitations,
        ownMembership,
      ] = await Promise.all([
        saved && !uid
          ? []
          : api(
              `artworks?${saved ? "saved=1" : feed === "published" ? "" : query}&offset=${offset}&q=${encodeURIComponent(searchQuery)}${feed === "published" ? "&published=1" : ""}`,
            ),
        uid
          ? api(
              `room_bookmarks?user_id=${uid}${current ? `&room_id=${current.id}` : ""}`,
            )
          : [],
        uid && target
          ? api(`follows?user_id=${uid}&followed_id=${target.id}`)
          : [],
        current ? api(`messages?room_id=${current.id}`) : [],
        current ? api(`members?room_id=${current.id}`) : [],
        current ? api(`presets?room_id=${current.id}`) : [],
        artId ? api(`comments?artwork_id=${encodeURIComponent(artId)}`) : [],
        uid ? api(`generations?user_id=${uid}`) : [],
        uid ? api(`invitations?invited_user_id=${uid}`) : [],
        uid && current
          ? api(`members?room_id=${current.id}&user_id=${uid}`)
          : [],
      ]);
      // Commit only a complete response for the current route and identity.
      if (revision !== loadRevision.current) return;
      setUser(uid);
      setRooms(rs);
      setProfiles(ps);
      setArts(as);
      setRoomBookmarks(rbs);
      setFollows(fs);
      setMessages(ms.reverse());
      setMembers([
        ...mb,
        ...ownMembership.filter(
          (member: Row) =>
            !mb.some((existing: Row) => existing.user_id === member.user_id),
        ),
      ]);
      setPresets(presetsData);
      setComments(commentsData.reverse());
      setRequests(generations);
      setInvites(invitations);
      setError("");
    } catch (e) {
      if (revision === loadRevision.current)
        setError(e instanceof Error ? e.message : "Unable to load studio.");
    } finally {
      if (revision === loadRevision.current) setLoading(false);
    }
  }, [slug, artId, handle, saved, offset, feed, searchQuery]);
  useEffect(() => {
    setPrompt("");
    setParent(null);
    setGenerationKey(null);
  }, [slug]);
  useEffect(() => {
    const remix = searchParams.get("remix");
    if (!slug || !remix) return;
    let active = true;
    void api(`artworks?id=${encodeURIComponent(remix)}`)
      .then((rows) => {
        if (active && rows[0]) {
          setPrompt(rows[0].prompt);
          setParent(rows[0].id);
        }
      })
      .catch((e) => setError(e.message));
    return () => {
      active = false;
    };
  }, [slug, searchParams]);
  useEffect(() => {
    void load();
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, 10000);
    return () => {
      clearInterval(timer);
      loadRevision.current++;
    };
  }, [load]);
  useEffect(() => {
    const {
      data: { subscription },
    } = createClient().auth.onAuthStateChange((event) => {
      if (
        event === "SIGNED_OUT" ||
        event === "SIGNED_IN" ||
        event === "USER_UPDATED"
      ) {
        loadRevision.current++;
        setUser(null);
        setProfiles([]);
        setMembers([]);
        setPresets([]);
        setFollows([]);
        setRoomBookmarks([]);
        setPrompt("");
        setParent(null);
        setGenerationKey(null);
        setArts([]);
        setRooms([]);
        setRequests([]);
        setMessages([]);
        setComments([]);
        setInvites([]);
        setLoading(true);
        setTimeout(() => void load(), 0);
      }
    });
    return () => subscription.unsubscribe();
  }, [load]);
  async function action(task: () => Promise<unknown>, message = "Saved") {
    setBusy(true);
    setError("");
    try {
      await task();
      setNotice(message);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusy(false);
    }
  }
  function toggle(
    resource: string,
    key: string,
    id: string,
    selected: boolean,
  ) {
    void action(
      () => api(resource, selected ? "DELETE" : "POST", { [key]: id }),
      selected ? "Removed" : "Saved",
    );
  }
  const isMember =
    !!user &&
    !!room &&
    ((!!user && room.owner_id === user) ||
      members.some((m) => m.user_id === user));
  const visible = arts.filter((a) =>
    a.prompt.toLowerCase().includes(search.toLowerCase()),
  );
  const title =
    room?.title ||
    (saved
      ? "Saved artwork and rooms"
      : handle
        ? profile?.display_name || "Creator studio"
        : artId
          ? "Artwork"
          : "Rooms");
  return (
    <main className="studio-workspace">
      <header className="studio-heading">
        <div>
          <h1>{title}</h1>
          <p>
            {room?.description ||
              (saved
                ? "Your bookmarks, synced to your account."
                : profile?.bio ||
                  "Create together. Keep every idea connected.")}
          </p>
        </div>
        <button onClick={() => void load()} disabled={busy}>
          Refresh
        </button>
      </header>
      {error && (
        <p className="studio-error" role="alert">
          {error} <button onClick={() => void load()}>Try again</button>
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {loading ? (
        <p role="status">Loading studio…</p>
      ) : (
        <>
          {!user && (
            <p>
              <Link href="/profile">Sign in</Link> to create, join rooms, or
              save artwork.
            </p>
          )}
          {user && !me && (
            <p>
              Set up your <Link href="/u/me">creator profile</Link> before
              creating or joining rooms.
            </p>
          )}
          {handle === "me" && user && (
            <form
              className="studio-form"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void action(
                  () => api("profiles", "POST", Object.fromEntries(f)),
                  "Profile saved",
                );
              }}
            >
              <h2>Your profile</h2>
              <label>
                Handle
                <input
                  name="handle"
                  required
                  pattern="[a-zA-Z0-9_]{3,32}"
                  maxLength={32}
                  defaultValue={me?.handle || ""}
                />
              </label>
              <label>
                Display name
                <input
                  name="display_name"
                  required
                  maxLength={80}
                  defaultValue={me?.display_name || ""}
                />
              </label>
              <label>
                Bio
                <textarea
                  name="bio"
                  maxLength={2000}
                  defaultValue={me?.bio || ""}
                />
              </label>
              <button disabled={busy}>Save profile</button>
            </form>
          )}
          {profile && (
            <p>
              @{profile.handle} · {profile.followers} followers ·{" "}
              {profile.following} following{" "}
              {user && user !== profile.id && (
                <button
                  disabled={busy || !me}
                  onClick={() =>
                    toggle(
                      "follows",
                      "followed_id",
                      profile.id,
                      follows.some(
                        (f) =>
                          f.user_id === user && f.followed_id === profile.id,
                      ),
                    )
                  }
                >
                  {follows.some(
                    (f) => f.user_id === user && f.followed_id === profile.id,
                  )
                    ? "Unfollow"
                    : "Follow"}
                </button>
              )}
            </p>
          )}
          {handle && handle !== "me" && !profile && <p>Creator not found.</p>}
          {invites.length > 0 && (
            <section>
              <h2>Room invitations</h2>
              {invites.map((i) => (
                <p key={i.id}>
                  Invitation expires{" "}
                  {new Date(i.expires_at).toLocaleDateString()}{" "}
                  <button
                    disabled={busy}
                    onClick={() =>
                      void action(
                        () => api("invitations", "POST", { accept: i.id }),
                        "Invitation accepted",
                      )
                    }
                  >
                    Accept
                  </button>
                  <button
                    disabled={busy}
                    onClick={() =>
                      void action(
                        () => api("invitations", "DELETE", { id: i.id }),
                        "Invitation declined",
                      )
                    }
                  >
                    Decline
                  </button>
                </p>
              ))}
            </section>
          )}
          {!artId && !handle && (
            <section className="studio-room-list" aria-label="Rooms">
              {rooms
                .filter(
                  (r) =>
                    !saved || roomBookmarks.some((b) => b.room_id === r.id),
                )
                .map((r) => (
                  <Link
                    aria-current={r.id === room?.id ? "page" : undefined}
                    key={r.id}
                    href={`/rooms/${r.slug}`}
                  >
                    {r.title}
                    {r.visibility === "private" ? " · Private" : ""}
                    {r.archived ? " · Archived" : ""}
                  </Link>
                ))}
            </section>
          )}
          {slug && !room && (
            <p>This room does not exist or you do not have access.</p>
          )}
          {slug && me && (
            <details>
              <summary>Create a room</summary>
              <form
                className="studio-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = Object.fromEntries(new FormData(e.currentTarget));
                  void action(async () => {
                    const r = await api("rooms", "POST", f);
                    router.push(`/rooms/${r.slug}`);
                  }, "Room created");
                }}
              >
                <label>
                  Title
                  <input name="title" maxLength={120} required />
                </label>
                <label>
                  URL slug
                  <input
                    name="slug"
                    pattern="[a-z0-9][a-z0-9-]{2,79}"
                    required
                  />
                </label>
                <label>
                  Description
                  <textarea name="description" maxLength={4000} />
                </label>
                <label>
                  Style direction
                  <textarea name="style_prompt" maxLength={4000} />
                </label>
                <label>
                  Visibility
                  <select name="visibility">
                    <option value="public">Public</option>
                    <option value="private">Private · invitation only</option>
                  </select>
                </label>
                <button disabled={busy}>Create room</button>
              </form>
            </details>
          )}
          {room && (
            <>
              <nav className="studio-tabs" aria-label="Room sections">
                <Link
                  href={`/rooms/${room.slug}`}
                  aria-current={section === "gallery" ? "page" : undefined}
                >
                  Gallery
                </Link>
                <Link
                  href={`/rooms/${room.slug}?section=conversation`}
                  aria-current={section === "conversation" ? "page" : undefined}
                >
                  Conversation
                </Link>
              </nav>
              <div className="studio-actions">
                <span>{room.member_count} members</span>
                {user && me && (
                  <>
                    <button
                      disabled={
                        busy ||
                        room.archived ||
                        (!!user && room.owner_id === user)
                      }
                      onClick={() =>
                        toggle("members", "room_id", room.id, isMember)
                      }
                    >
                      {isMember ? "Leave room" : "Join room"}
                    </button>
                    <button
                      disabled={busy}
                      onClick={() =>
                        toggle(
                          "room_bookmarks",
                          "room_id",
                          room.id,
                          roomBookmarks.some((b) => b.room_id === room.id),
                        )
                      }
                    >
                      {roomBookmarks.some((b) => b.room_id === room.id)
                        ? "Unsave room"
                        : "Save room"}
                    </button>
                  </>
                )}
              </div>
              {!!user && room.owner_id === user && (
                <details>
                  <summary>Room settings and invitations</summary>
                  <form
                    className="studio-form"
                    key={room.id}
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      void action(
                        () =>
                          api("rooms", "PATCH", {
                            id: room.id,
                            title: f.get("title"),
                            description: f.get("description"),
                            style_prompt: f.get("style_prompt"),
                            archived: f.has("archived"),
                          }),
                        "Room updated",
                      );
                    }}
                  >
                    <label>
                      Title
                      <input
                        name="title"
                        defaultValue={room.title}
                        required
                        maxLength={120}
                      />
                    </label>
                    <label>
                      Description
                      <textarea
                        name="description"
                        defaultValue={room.description}
                        maxLength={4000}
                      />
                    </label>
                    <label>
                      Style direction
                      <textarea
                        name="style_prompt"
                        defaultValue={room.style_prompt}
                        maxLength={4000}
                      />
                    </label>
                    <label>
                      <input
                        name="archived"
                        type="checkbox"
                        defaultChecked={room.archived}
                      />{" "}
                      Archive room (stops new generations and messages)
                    </label>
                    <button disabled={busy}>Save settings</button>
                  </form>
                  <form
                    className="studio-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const h = String(
                        new FormData(e.currentTarget).get("handle"),
                      );
                      void action(async () => {
                        const p = await api(
                          `profiles?handle=${encodeURIComponent(h)}`,
                        );
                        if (!p[0]) throw new Error("Creator not found");
                        return api("invitations", "POST", {
                          room_id: room.id,
                          invited_user_id: p[0].id,
                        });
                      }, "Invitation sent");
                    }}
                  >
                    <label>
                      Invite creator by handle
                      <input name="handle" required />
                    </label>
                    <button disabled={busy}>Invite</button>
                  </form>
                  {members
                    .filter((m) => m.user_id !== user)
                    .map((m) => (
                      <p key={m.user_id}>
                        {m.creator?.display_name || name(m.user_id)}{" "}
                        <button
                          disabled={busy}
                          onClick={() =>
                            void action(
                              () =>
                                api("members", "DELETE", {
                                  room_id: room.id,
                                  user_id: m.user_id,
                                }),
                              "Member removed",
                            )
                          }
                        >
                          Remove member
                        </button>
                      </p>
                    ))}
                </details>
              )}
              <div hidden={section !== "gallery"}>
                {presets.length > 0 && (
                  <div className="studio-actions" aria-label="Prompt presets">
                    {presets.map((p) => (
                      <span key={p.id}>
                        <button
                          onClick={() => {
                            setPrompt(p.prompt);
                            setGenerationKey(null);
                          }}
                        >
                          {p.title}
                        </button>
                        {!!user && room.owner_id === user && (
                          <button
                            disabled={busy}
                            onClick={() =>
                              void action(
                                () => api("presets", "DELETE", { id: p.id }),
                                "Preset deleted",
                              )
                            }
                          >
                            Delete preset
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                )}
                {!!user && room.owner_id === user && (
                  <details>
                    <summary>Add prompt preset</summary>
                    <form
                      className="studio-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const f = new FormData(e.currentTarget);
                        void action(
                          () =>
                            api("presets", "POST", {
                              room_id: room.id,
                              title: f.get("title"),
                              prompt: f.get("prompt"),
                            }),
                          "Preset saved",
                        );
                      }}
                    >
                      <label>
                        Preset title
                        <input name="title" required maxLength={100} />
                      </label>
                      <label>
                        Prompt
                        <textarea name="prompt" required maxLength={12000} />
                      </label>
                      <button disabled={busy}>Save preset</button>
                    </form>
                  </details>
                )}
                <form
                  className="studio-form studio-composer"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const id = generationKey || crypto.randomUUID();
                    setGenerationKey(id);
                    void action(async () => {
                      const result = await api("generate", "POST", {
                        id,
                        room_id: room.id,
                        prompt,
                        parent_id: parent,
                      });
                      if (result.status === "succeeded") {
                        setPrompt("");
                        setParent(null);
                        setGenerationKey(null);
                      } else if (
                        result.status === "unknown" ||
                        result.status === "failed"
                      ) {
                        throw new Error(
                          result.error || "Generation needs review.",
                        );
                      } else
                        setNotice(
                          "Generation is running. Check request history.",
                        );
                    }, "Generation request recorded");
                  }}
                >
                  <p className="studio-destination">
                    Creating in <strong>{room.title}</strong> ·{" "}
                    {room.visibility === "private"
                      ? "Private room"
                      : "Public room"}
                  </p>
                  <label htmlFor="studio-prompt">Describe your image</label>
                  <textarea
                    id="studio-prompt"
                    value={prompt}
                    onChange={(e) => {
                      setPrompt(e.target.value);
                      setGenerationKey(null);
                    }}
                    maxLength={12000}
                    required
                    placeholder="What would you like to create?"
                  />
                  {parent && (
                    <p>
                      Prompt remix of{" "}
                      <Link href={`/art/${parent}`}>source artwork</Link>{" "}
                      <button type="button" onClick={() => setParent(null)}>
                        Clear source
                      </button>
                    </p>
                  )}
                  <p>
                    1024 × 1024 · One image per request. Room style direction is
                    included.
                  </p>
                  <button disabled={busy || !isMember || room.archived || !me}>
                    {busy ? "Working…" : "Generate image"}
                  </button>
                </form>
              </div>
            </>
          )}
          <section hidden={!!room && section !== "gallery"}>
            {room?.slug === "mainstream" && (
              <div className="studio-actions">
                <button
                  onClick={() => {
                    setFeed("room");
                    setOffset(0);
                  }}
                >
                  Room creations
                </button>
                <button
                  onClick={() => {
                    setFeed("published");
                    setOffset(0);
                  }}
                >
                  Published community artwork
                </button>
              </div>
            )}
            <div className="studio-section-heading">
              <h2>{artId ? "Image and lineage" : "Artwork"}</h2>
              <label>
                Search prompts
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
            </div>
            {!visible.length && (
              <p>
                {searchQuery
                  ? "No artwork matches this search. Try a different phrase."
                  : "No artwork here yet."}
                {!searchQuery && room
                  ? " Join the room and generate the first image."
                  : ""}
              </p>
            )}
            <div className="studio-gallery">
              {visible.map((a) => (
                <article key={a.id}>
                  <Link href={`/art/${a.id}`}>
                    <img
                      src={a.image_url}
                      alt={a.prompt}
                      width={1024}
                      height={1024}
                      loading="lazy"
                    />
                  </Link>
                  <p>{a.prompt}</p>
                  {a.favor && <p>Curator pick</p>}
                  {a.publication && (
                    <p>
                      Published · {a.publication.category}
                      {a.publication.note ? ` — ${a.publication.note}` : ""}
                    </p>
                  )}
                  <p>
                    <Link href={`/u/${a.creator?.handle || a.user_id}`}>
                      {a.creator?.display_name || name(a.user_id)}
                    </Link>{" "}
                    · {new Date(a.created_at).toLocaleString()}
                  </p>
                  {a.parent_id && (
                    <p>
                      Remixed prompt from{" "}
                      <Link href={`/art/${a.parent_id}`}>source artwork</Link>
                    </p>
                  )}
                  <div className="studio-actions">
                    {a.room_owner === user && a.user_id !== user && (
                      <button
                        disabled={busy}
                        onClick={() =>
                          toggle("favors", "artwork_id", a.id, !!a.favor)
                        }
                      >
                        {a.favor ? "Remove curator pick" : "Curator pick"}
                      </button>
                    )}
                    {a.user_id === user && a.publication && (
                      <button
                        disabled={busy}
                        onClick={() =>
                          toggle("publications", "artwork_id", a.id, true)
                        }
                      >
                        Unpublish
                      </button>
                    )}
                    <button
                      disabled={busy || !me}
                      onClick={() =>
                        toggle("likes", "artwork_id", a.id, a.liked)
                      }
                    >
                      {a.liked ? "Unlike" : "Like"} ({a.like_count})
                    </button>
                    <button
                      disabled={busy || !me}
                      onClick={() =>
                        toggle(
                          "artwork_bookmarks",
                          "artwork_id",
                          a.id,
                          a.bookmarked,
                        )
                      }
                    >
                      {a.bookmarked ? "Unsave" : "Save"}
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => {
                        const r = rooms.find((r) => r.id === a.room_id);
                        if (room) {
                          setPrompt(a.prompt);
                          setParent(a.id);
                          setGenerationKey(null);
                          document.getElementById("studio-prompt")?.focus();
                        } else if (r)
                          router.push(`/rooms/${r.slug}?remix=${a.id}`);
                      }}
                    >
                      Remix prompt
                    </button>
                    <button
                      onClick={() =>
                        void action(
                          () =>
                            navigator.clipboard.writeText(
                              `${location.origin}/art/${a.id}`,
                            ),
                          "Link copied",
                        )
                      }
                    >
                      Copy link
                    </button>
                  </div>
                  {a.user_id === user && !a.publication && (
                    <details>
                      <summary>Publish to community</summary>
                      <p>
                        This makes this artwork, its prompt, and your creator
                        name visible to everyone, including when its room is
                        private.
                      </p>
                      <form
                        className="studio-form"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const f = new FormData(e.currentTarget);
                          void action(
                            () =>
                              api("publications", "POST", {
                                artwork_id: a.id,
                                category: f.get("category"),
                                note: f.get("note"),
                              }),
                            "Artwork published",
                          );
                        }}
                      >
                        <label>
                          Category
                          <input
                            name="category"
                            defaultValue="General"
                            maxLength={80}
                            required
                          />
                        </label>
                        <label>
                          Publication note
                          <textarea name="note" maxLength={2000} />
                        </label>
                        <button disabled={busy}>Publish publicly</button>
                      </form>
                    </details>
                  )}
                </article>
              ))}
            </div>
            {!artId && (
              <div className="studio-actions">
                <button
                  disabled={offset === 0}
                  onClick={() => setOffset(Math.max(0, offset - 50))}
                >
                  Previous
                </button>
                <button
                  disabled={arts.length < 50}
                  onClick={() => setOffset(offset + 50)}
                >
                  Next
                </button>
              </div>
            )}
          </section>
          {artId && arts.length > 0 && (
            <section>
              <h2>Comments</h2>
              {comments.map((c) => (
                <p key={c.id}>
                  <strong>{c.creator?.display_name || name(c.user_id)}</strong>{" "}
                  {c.body}{" "}
                  {c.user_id === user && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        void action(
                          () => api("comments", "DELETE", { id: c.id }),
                          "Comment deleted",
                        )
                      }
                    >
                      Delete
                    </button>
                  )}
                </p>
              ))}
              <form
                className="studio-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const text = new FormData(form).get("body");
                  void action(async () => {
                    await api("comments", "POST", {
                      artwork_id: artId,
                      body: text,
                    });
                    form.reset();
                  }, "Comment posted");
                }}
              >
                <label>
                  Comment
                  <textarea name="body" required maxLength={4000} />
                </label>
                <button disabled={busy || !me}>Post comment</button>
              </form>
            </section>
          )}
          {room && section === "conversation" && (
            <AudioStage
              key={room.id}
              roomId={room.id}
              userId={user}
              owner={!!user && room.owner_id === user}
              enabled={isMember && !room.archived}
            />
          )}
          {room && section === "conversation" && (
            <section>
              <h2>Room conversation</h2>
              {!messages.length && (
                <p>No messages yet. Start the conversation.</p>
              )}
              {messages.map((m) => (
                <p key={m.id}>
                  <strong>{m.creator?.display_name || name(m.user_id)}</strong>{" "}
                  {m.body}{" "}
                  {m.user_id === user && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        void action(
                          () => api("messages", "DELETE", { id: m.id }),
                          "Message deleted",
                        )
                      }
                    >
                      Delete
                    </button>
                  )}
                </p>
              ))}
              <form
                className="studio-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  void action(async () => {
                    await api("messages", "POST", {
                      room_id: room.id,
                      body: new FormData(form).get("body"),
                    });
                    form.reset();
                  }, "Message sent");
                }}
              >
                <label>
                  Message
                  <textarea name="body" required maxLength={4000} />
                </label>
                <button disabled={busy || !isMember || room.archived}>
                  Send message
                </button>
              </form>
            </section>
          )}
          {user && (
            <details>
              <summary>Generation history ({requests.length})</summary>
              {requests.map((g) => (
                <div className="studio-request" key={g.id}>
                  <p>{g.prompt}</p>
                  <p>
                    {g.status === "running" &&
                    Date.now() - Date.parse(g.created_at) > 600000
                      ? "Unconfirmed — contact support"
                      : g.status}{" "}
                    · {new Date(g.created_at).toLocaleString()}
                  </p>
                  {g.error && <p>{g.error}</p>}
                  <small>Request {g.id}</small>
                </div>
              ))}
            </details>
          )}
        </>
      )}
    </main>
  );
}
