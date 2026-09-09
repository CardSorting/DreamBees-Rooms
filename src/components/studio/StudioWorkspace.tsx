"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import "./studio.css";
import "./living-room.css";
import { AudioStage } from "./AudioStage";
import { studioApi as api, safeReturn, type Row } from './client';
import { usePlayer } from './PlayerContext';
import { ArtworkImage, CreatorIdentity, EmptyArtwork, GameIcon, GenerationPanel, ParticipationGate } from './PlayUI';
import { useDraft } from './useDraft';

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
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const player = usePlayer();
  const user = player.user?.id || null;
  const requests = player.jobs;
  const draft = useDraft(slug, user, player.status === 'ready');
  const prompt = draft.prompt, parent = draft.parent;
  const setPrompt = (prompt: string) => draft.update({ prompt });
  const setParent = (parent: string | null) => draft.update({ parent });
  const actionLock = useRef(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [reviewedAttempt, setReviewedAttempt] = useState(false);
  const returnTo = safeReturn(searchParams.get('returnTo'));
  const currentUrl = pathname + (searchParams.size ? `?${searchParams}` : '');
  const updateQuery = (values: Record<string, string | null>, replace = false) => {
    const params = new URLSearchParams(searchParams);
    Object.entries(values).forEach(([key, value]) => value ? params.set(key, value) : params.delete(key));
    router[replace ? 'replace' : 'push'](`${pathname}${params.size ? `?${params}` : ''}`, { scroll: false });
  };
  const sectionHref = (conversation: boolean) => {
    const params = new URLSearchParams(searchParams);
    if (conversation) params.set('section', 'conversation'); else params.delete('section');
    return `${pathname}${params.size ? `?${params}` : ''}`;
  };
  const loadRevision = useRef(0);
  const section =
    searchParams.get("section") === "conversation" ? "conversation" : "gallery";
  const [rooms, setRooms] = useState<Row[]>([]),
    [arts, setArts] = useState<Row[]>([]),
    [profiles, setProfiles] = useState<Row[]>([]);
  const [dataUser, setDataUser] = useState<string | null | undefined>(undefined);
  const [messages, setMessages] = useState<Row[]>([]),
    [comments, setComments] = useState<Row[]>([]),
    [roomBookmarks, setRoomBookmarks] = useState<Row[]>([]),
    [members, setMembers] = useState<Row[]>([]),
    [follows, setFollows] = useState<Row[]>([]),
    [invites, setInvites] = useState<Row[]>([]);
  const [error, setError] = useState(""),
    [actionError, setActionError] = useState(''),
    [artError, setArtError] = useState(''),
    [conversationError, setConversationError] = useState(''),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [search, setSearch] = useState(searchParams.get("q") || "");
  const searchQuery = searchParams.get('q') || '';
  const offsetValue = Number(searchParams.get('offset'));
  const offset = Number.isSafeInteger(offsetValue) && offsetValue >= 0 && offsetValue <= 100000 ? offsetValue : 0;
  const setOffset = (value: number) => updateQuery({ offset: value ? String(value) : null });
  useEffect(() => { setSearch(searchQuery); }, [searchQuery]);
  useEffect(() => {
    if (search === searchQuery) return;
    const timer = setTimeout(() => {
      updateQuery({ q: search || null, offset: null }, true);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, searchQuery]);
  const [presets, setPresets] = useState<Row[]>([]);
  const feed = searchParams.get('feed') === 'published' ? 'published' : 'room';
  const loadScope = `${slug || ''}|${artId || ''}|${handle || ''}|${saved}|${user}|${offset}|${feed}|${searchQuery}`;
  const currentScope = useRef(loadScope); currentScope.current = loadScope;
  const setFeed = (value: string) => updateQuery({ feed: value === 'published' ? value : null, offset: null });
  const room = dataUser === user ? rooms.find((r) => r.slug === slug) : undefined,
    profile =
      handle === "me"
        ? profiles.find((p) => p.id === user)
        : profiles.find(
            (p) => p.handle.toLowerCase() === handle?.toLowerCase(),
          );
  const me = player.creator,
    name = (id: string) =>
      profiles.find((p) => p.id === id)?.display_name || "Creator";
  const load = useCallback(async () => {
    if (currentScope.current !== loadScope) return;
    const revision = ++loadRevision.current;
    let artworkFailure = '', messageFailure = '';
    try {
      const uid = user;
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
        invitations,
        ownMembership,
      ] = await Promise.all([
        (saved && !uid) || (slug && !current)
          ? []
          : api(
              `artworks?${saved ? "saved=1" : feed === "published" ? "" : query}&offset=${offset}&q=${encodeURIComponent(searchQuery)}${feed === "published" ? "&published=1" : ""}`,
            ).catch(e => { artworkFailure = e.message; return []; }),
        uid
          ? api(
              `room_bookmarks?user_id=${uid}${current ? `&room_id=${current.id}` : ""}`,
            )
          : [],
        uid && target
          ? api(`follows?user_id=${uid}&followed_id=${target.id}`)
          : [],
        current ? api(`messages?room_id=${current.id}`).catch(e => { messageFailure = e.message; return []; }) : [],
        current ? api(`members?room_id=${current.id}`) : [],
        current ? api(`presets?room_id=${current.id}`) : [],
        artId ? api(`comments?artwork_id=${encodeURIComponent(artId)}`) : [],
        uid ? api(`invitations?invited_user_id=${uid}`) : [],
        uid && current
          ? api(`members?room_id=${current.id}&user_id=${uid}`)
          : [],
      ]);
      if (artId && as[0] && !rs.some((r: Row) => r.id === as[0].room_id)) rs.push(...await api(`rooms?id=${as[0].room_id}`));
      if (saved) {
        const missing = rbs.filter((b: Row) => !rs.some((r: Row) => r.id === b.room_id));
        const resolved = await Promise.all(missing.map((b: Row) => api(`rooms?id=${b.room_id}`)));
        rs.push(...resolved.flat());
      }
      // Commit only a complete response for the current route and identity.
      if (revision !== loadRevision.current || currentScope.current !== loadScope) return;
      setRooms(rs);
      setDataUser(uid);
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
      setInvites(invitations);
      setArtError(artworkFailure); setConversationError(messageFailure);
      setError("");
    } catch (e) {
      if (revision === loadRevision.current && currentScope.current === loadScope)
        setError(e instanceof Error ? e.message : "Unable to load studio.");
    } finally {
      if (revision === loadRevision.current && currentScope.current === loadScope) setLoading(false);
    }
  }, [slug, artId, handle, saved, offset, feed, searchQuery, user, loadScope]);
  useEffect(() => {
    const remix = searchParams.get("remix");
    if (!slug || !remix || player.status !== 'ready') return;
    if (draft.parent === remix) return;
    let active = true;
    void api(`artworks?id=${encodeURIComponent(remix)}`)
      .then((rows) => {
        if (active && rows[0]) {
          draft.update({ prompt: rows[0].prompt, parent: rows[0].id });
        }
      })
      .catch((e) => setError(e.message));
    return () => {
      active = false;
    };
  }, [slug, searchParams.get('remix'), player.status]);
  useEffect(() => {
    void load();
    const timer = setInterval(() => {
      if (!document.hidden && !actionLock.current) void load();
    }, 10000);
    return () => {
      clearInterval(timer);
      loadRevision.current++;
    };
  }, [load]);
  useEffect(() => { void load(); }, [player.revision, load]);
  useEffect(() => {
    setArts([]); setRooms([]); setProfiles([]); setMembers([]); setRoomBookmarks([]);
    setMessages([]); setComments([]); setInvites([]); setLoading(true);
    setActionError(''); setNotice('');
  }, [user]);
  async function action(task: () => Promise<unknown>, message = "Saved") {
    if (actionLock.current) return;
    const scope = currentScope.current;
    actionLock.current = true;
    setBusy(true);
    setActionError("");
    try {
      await task();
      if (currentScope.current !== scope) return;
      setNotice(message);
      await load();
    } catch (e) {
      if (currentScope.current === scope) setActionError(e instanceof Error ? e.message : "Action failed");
    } finally {
      actionLock.current = false;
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
      resource === 'members' ? selected ? 'You left the room.' : 'You joined the room. You can now create and participate.' : selected ? "Removed" : "Saved",
    );
  }
  const isMember =
    !!user &&
    !!room &&
    ((!!user && room.owner_id === user) ||
      members.some((m) => m.user_id === user));
  const visible = arts;
  const roomJobs = requests.filter(g => !room || g.room_id === room.id);
  const latestJob = roomJobs[0];
  const hasRunningJob = requests.some(g => g.status === 'running' && Date.now() - Date.parse(g.created_at) < 600000);
  const title =
    room?.title ||
    (saved
      ? "Saved artwork and rooms"
      : handle
        ? handle === 'me' ? 'My studio' : profile?.display_name || "Creator studio"
        : artId
          ? "Artwork"
          : "Rooms");
  return (
    <main className={`studio-workspace${room ? ' room-workspace' : ''}`}>
      <header className="studio-heading">
        <div className="destination-heading">
          <span className="destination-mark"><GameIcon name={slug ? 'rooms' : saved ? 'saved' : artId ? 'image' : 'studio'} size={28}/></span><div>
          <h1>{room?.slug === 'mainstream' ? <>{title.split(' ').slice(0,-1).join(' ')} <em>{title.split(' ').at(-1)}</em></> : title}</h1>
          <p>
            {room?.description ||
              (saved
                ? "Your bookmarks, synced to your account."
                : profile?.bio ||
                  "Create together. Keep every idea connected.")}
          </p></div>
        </div>
        <div className="heading-actions">{room && <Link className="play-button create-in-room" href={`${sectionHref(false)}#studio-prompt`}>Create in this room <GameIcon name="arrow"/></Link>}<button className="quiet-button" onClick={() => { void load(); void player.refresh(); }} disabled={busy}>
          <GameIcon name="refresh" size={16}/> Refresh
        </button></div>
      </header>
      {error && (
        <p className="studio-error" role="alert">
          {error} <button onClick={() => void load()}>Try again</button>
        </p>
      )}
      {notice && <p className="studio-notice" role="status"><GameIcon name="check"/>{notice}</p>}
      {actionError && <div className="studio-error" role="alert"><p>{actionError}</p><p>Your changes were not confirmed. Your draft has been kept.</p><button onClick={() => { setActionError(''); void load(); }}>Refresh state</button></div>}
      <div className={room ? 'room-layout' : ''}><div className="room-flow">
      {loading || (dataUser !== user && !error) ? (
        <p role="status">Loading studio…</p>
      ) : error && !rooms.length ? null : (
        <>
          {!(handle === 'me' && user && !me && !player.creatorError) && <ParticipationGate room={room} member={isMember} returnTo={currentUrl}/>}
          {handle === 'me' && me && <div className="studio-home-identity"><CreatorIdentity creator={me}/><div className="studio-actions"><Link className="play-button" href={returnTo}>Create in a room <GameIcon name="arrow"/></Link><Link href="/dream-hive/collection">My HoneyCombs</Link><button onClick={() => setEditingProfile(v => !v)}>{editingProfile ? 'Close profile editor' : 'Edit creator profile'}</button></div></div>}
          {handle === 'me' && player.attempt && !requests.some(g => g.id === player.attempt?.id) && <div className="generation-panel" role="status"><GameIcon name="image"/><div><strong>{player.submitting ? 'Submitting request' : 'Request not confirmed'}</strong><p>{player.attempt.prompt}</p><p>{player.generationError || 'The image service has not confirmed a result. Your request ID is saved; no new request is started when you return.'}</p><small>Request {player.attempt.id}</small><p><Link href={`/rooms/${rooms.find(r => r.id === player.attempt?.room_id)?.slug || 'mainstream'}`}>Review in the originating room</Link></p></div></div>}
          {handle === 'me' && user && searchParams.has('returnTo') && <p className="return-link"><Link href={returnTo}>Return to {returnTo.startsWith('/rooms/') ? 'your room' : 'your activity'} <GameIcon name="arrow" size={16}/></Link> Your room draft stays on this device.</p>}
          {handle === "me" && user && !player.creatorError && (!me || editingProfile) && (
            <form
              className="studio-form creator-setup"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void action(
                  async () => {
                    await api("profiles", "POST", Object.fromEntries(f));
                    await player.refresh();
                    setEditingProfile(false);
                    if (!me) router.push(returnTo);
                  },
                  "Profile saved",
                );
              }}
            >
              <h2>{me ? 'Edit your creator profile' : 'Make a name for yourself'}</h2>
              {!me && <p>Set up your creator profile before creating or joining rooms. This is the name people see alongside your images and messages.</p>}
              <label>
                Handle
                <input
                  name="handle"
                  required
                  pattern="[a-zA-Z0-9_]{3,32}"
                  maxLength={32}
                  defaultValue={me?.handle || ""}
                />
                <small>3–32 letters, numbers or underscores. This becomes your studio link.</small>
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
              {me && <label>
                Bio (optional)
                <textarea
                  name="bio"
                  maxLength={2000}
                  defaultValue={me?.bio || ""}
                />
              </label>}
              <button className="primary-button" disabled={busy}>{busy ? 'Saving profile…' : me ? 'Save profile' : 'Save profile and continue'}</button>
            </form>
          )}
          {profile && (handle !== 'me' || profile.followers > 0 || profile.following > 0) && (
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
          {!artId && !handle && !saved && rooms.length > 1 && (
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
          {saved && user && <p className="collection-crosslink">Your Hive visits live in <Link href="/dream-hive/collection">My HoneyCombs <GameIcon name="arrow" size={16}/></Link>.</p>}{saved && user && <section className="saved-rooms"><h2>Saved rooms</h2>{!roomBookmarks.length && <p>No saved rooms yet. Save a room to keep a shortcut here.</p>}{roomBookmarks.map(bookmark => {
            const savedRoom = rooms.find(r => r.id === bookmark.room_id);
            return <div className="saved-room-row" key={bookmark.room_id}><GameIcon name="rooms"/><div>{savedRoom ? <><Link href={`/rooms/${savedRoom.slug}`}>{savedRoom.title}</Link><small>{savedRoom.visibility === 'private' ? 'Private room' : 'Public room'}{savedRoom.archived ? ' · Archived' : ''}</small></> : <><strong>Room unavailable</strong><small>This saved room was removed or is no longer accessible.</small></>}</div><button disabled={busy} onClick={() => toggle('room_bookmarks', 'room_id', bookmark.room_id, true)}>Unsave room</button></div>;
          })}</section>}
          {slug && !room && (
            <p>This room does not exist or you do not have access.</p>
          )}
          {room && (
            <>
              <div className="room-toolbar"><nav className="studio-tabs" aria-label="Room sections">
                <Link
                  href={sectionHref(false)}
                  scroll={false}
                  aria-current={section === "gallery" ? "page" : undefined}
                >
                  Gallery
                </Link>
                <Link
                  href={sectionHref(true)}
                  scroll={false}
                  aria-current={section === "conversation" ? "page" : undefined}
                >
                  Conversation
                </Link>
              </nav>
              <div className="studio-actions room-membership">
                <span className="room-visibility">{room.visibility === 'private' ? 'Private room' : 'Public room'}</span>
                <span>{room.member_count} members</span>
                <span className={isMember ? 'membership-confirmed' : 'membership-browsing'}>{room.owner_id === user && user ? 'Room owner' : isMember ? 'Joined' : 'Browsing'}</span>
                {user && me && (
                  <>
                    <button
                      disabled={
                        busy ||
                        room.archived ||
                        (!!user && room.owner_id === user) || (!isMember && room.visibility === 'private')
                      }
                      onClick={() =>
                        (!isMember || window.confirm(`Leave ${room.title}? You will need to join again before creating or sending messages.`)) && toggle("members", "room_id", room.id, isMember)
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
              </div></div>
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
              <div className="room-creation-zone" hidden={section !== "gallery"}>
                {presets.length > 0 && (
                  <div className="studio-actions" aria-label="Prompt presets">
                    {presets.map((p) => (
                      <span key={p.id}>
                        <button
                          onClick={() => {
                            setPrompt(p.prompt);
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
                  id="room-composer"
                  className="studio-form studio-composer"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!isMember || !me || room.archived) return;
                    void player.generate(room.id, prompt, parent).then(complete => { if (complete && currentScope.current === loadScope) { setNotice('Your image is ready. Inspect it below.'); void load(); } });
                  }}
                >
                  <div className="composer-heading"><h2>What will you make?</h2><span>No app credits spent</span></div>
                  <label htmlFor="studio-prompt">Describe your image</label>
                  <textarea
                    id="studio-prompt"
                    value={prompt}
                    onChange={(e) => {
                      setPrompt(e.target.value);
                    }}
                    maxLength={12000}
                    required
                    placeholder="An impossible garden. A city inside a seashell. Take an idea somewhere new…"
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
                  {room.style_prompt && <p className="composer-style"><strong>Room style</strong> {room.style_prompt}</p>}
                  <div className="composer-footer"><p>One PNG image per request · Dimensions may vary<br/><small>Up to 20 requests per hour. One image at a time.</small></p><button className="primary-button" disabled={busy || !isMember || room.archived || !me || player.submitting || !!player.attempt || hasRunningJob || !!player.jobsError}>
                    <GameIcon name="image"/>{player.submitting ? "Creating image…" : hasRunningJob ? 'Generation in progress' : 'Generate image'}
                  </button></div>
                </form>
                {player.attempt && player.attempt.room_id === room.id && !roomJobs.some(g => g.id === player.attempt?.id) && <div className="generation-panel" role="status"><GameIcon name="image"/><div><strong>{player.submitting ? 'Submitting request' : 'Request not confirmed'}</strong><p>{player.attempt.prompt}</p><p>{player.submitting ? 'Waiting for the image service. Your draft and request ID are saved.' : 'Check the existing request before starting another. No image has been confirmed.'}</p><small>Request {player.attempt.id}</small></div></div>}
                {latestJob && <GenerationPanel job={latestJob} room={room}/>}
                {player.generationError && <div className="studio-error" role="alert"><p>{player.generationError}</p><button onClick={() => void player.refreshJobs()}>Check generation status</button></div>}
                {player.jobsError && <p className="studio-error" role="alert">{player.jobsError} <button onClick={() => void player.refreshJobs()}>Check status</button></p>}
                {player.attempt && !player.submitting && !hasRunningJob && <details className="generation-recovery"><summary>Review before creating again</summary><p>The previous request may have reached the image provider. Starting another request may incur a second provider charge. App credits are not used for room generation. For an unconfirmed outcome, contact support with your request ID first.</p><label><input type="checkbox" checked={reviewedAttempt} onChange={e => setReviewedAttempt(e.target.checked)}/> I have checked the previous request and understand a new request is separate.</label><button disabled={!reviewedAttempt} onClick={() => { player.acknowledgeAttempt(); setReviewedAttempt(false); }}>Allow a new request</button></details>}
              </div>
            </>
          )}
          <section className="artwork-section" hidden={!!slug && !room || !!room && section !== "gallery" || !!handle && handle === 'me' && !me}>
            {room?.slug === "mainstream" && (
              <div className="studio-actions">
                <button
                  aria-pressed={feed === 'room'}
                  onClick={() => {
                    setFeed("room");
                  }}
                >
                  Room creations
                </button>
                <button
                  aria-pressed={feed === 'published'}
                  onClick={() => {
                    setFeed("published");
                  }}
                >
                  Published community artwork
                </button>
              </div>
            )}
            <div className="studio-section-heading">
              <h2>{artId ? "Image and lineage" : saved ? 'Saved artwork' : handle ? 'Creations' : feed === 'published' ? 'Published community artwork' : 'Room creations'}</h2>
              {!artId && <label className="prompt-search">
                Search prompts
                <input
                  type="search"
                  maxLength={200}
                  placeholder="Find an idea…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>}
            </div>
            {artError && <div className="studio-error" role="alert"><p>Artwork could not load. {artError}</p><button onClick={() => void load()}>Reload artwork</button></div>}
            {!visible.length && !artError && (
              artId ? <div className="artwork-empty"><h3>Artwork unavailable</h3><p>This image was removed or you no longer have access to its room.</p><Link href="/watchlist">Return to Saved</Link></div> : <EmptyArtwork room={room} search={searchQuery} studio={!!handle} saved={saved}/>
            )}
            {saved && <p className="saved-access-note">Only artwork you can still access appears here. Removed artwork and artwork in rooms you can no longer access may be hidden.</p>}
            <div className={`studio-gallery${artId ? ' artwork-detail' : ''}`}>
              {visible.map((a, index) => (
                <article className="artwork-card" key={a.id}>
                  <Link className="artwork-image" href={`/art/${a.id}`} aria-label={`Open image: ${a.prompt}`}>
                    <ArtworkImage src={a.image_url} prompt={a.prompt} eager={index === 0}/>
                  </Link>
                  <div className="artwork-caption"><p className={artId ? 'full-prompt' : 'prompt-excerpt'}>{a.prompt}</p>
                  {a.favor && <p>Curator pick</p>}
                  {a.publication && (
                    <p>
                      Published · {a.publication.category}
                      {a.publication.note ? ` — ${a.publication.note}` : ""}
                    </p>
                  )}
                  <p className="artwork-byline">
                    <Link href={`/u/${a.creator?.handle || a.user_id}`}>
                      {a.creator?.display_name || name(a.user_id)}
                    </Link>{" "}
                    <time dateTime={a.created_at}>{new Date(a.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</time>
                  </p>
                  {artId && <p className="artwork-visibility">{a.publication ? 'Published to the community' : 'Not published to the community'}{a.room_visibility ? ` · ${a.room_visibility} room` : ''}</p>}
                  {artId && <p>{rooms.find(r => r.id === a.room_id) ? <Link href={`/rooms/${rooms.find(r => r.id === a.room_id)?.slug}`}>Open originating room <GameIcon name="arrow" size={16}/></Link> : 'The originating room is not accessible.'}</p>}
                  {a.parent_id && (
                    <p>
                      Remixed prompt from{" "}
                      <Link href={`/art/${a.parent_id}`}>source artwork</Link>
                    </p>
                  )}
                  <div className="studio-actions">
                    {artId && a.room_owner === user && a.user_id !== user && (
                      <button
                        disabled={busy}
                        onClick={() =>
                          toggle("favors", "artwork_id", a.id, !!a.favor)
                        }
                      >
                        {a.favor ? "Remove curator pick" : "Curator pick"}
                      </button>
                    )}
                    {artId && a.user_id === user && a.publication && (
                      <button
                        disabled={busy}
                        onClick={() =>
                          window.confirm(`Unpublish “${a.prompt.slice(0, 100)}”? It will remain visible according to its room access.`) && toggle("publications", "artwork_id", a.id, true)
                        }
                      >
                        Unpublish
                      </button>
                    )}
                    <button className="artwork-save"
                      disabled={busy || !me}
                      onClick={() =>
                        toggle("likes", "artwork_id", a.id, a.liked)
                      }
                    >
                      {a.liked ? "Unlike" : "Like"} ({a.like_count})
                    </button>
                    <button className="artwork-save"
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
                    {!artId && <Link className="inspect-link" href={`/art/${a.id}`}>Inspect <GameIcon name="arrow" size={16}/></Link>}
                    {artId && <button
                      disabled={busy}
                      onClick={() => {
                        const r = rooms.find((r) => r.id === a.room_id);
                        if (room) {
                          draft.update({ prompt: a.prompt, parent: a.id });
                          document.getElementById("studio-prompt")?.focus();
                        } else router.push(`/rooms/${r?.slug || 'mainstream'}?remix=${a.id}`);
                      }}
                    >
                      Remix prompt
                    </button>}
                    {artId && <button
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
                    </button>}
                  </div>
                  {artId && a.user_id === user && !a.publication && (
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
                  </div></article>
              ))}
            </div>
            {!artId && (offset > 0 || arts.length >= 50) && (
              <div className="studio-actions artwork-pagination" aria-label="Artwork pages">
                <button
                  disabled={offset === 0}
                  onClick={() => setOffset(Math.max(0, offset - 50))}
                >
                  Previous
                </button>
                <span>Page {Math.floor(offset / 50) + 1}</span>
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
                <div className="conversation-message" key={c.id}>
                  <strong>{c.creator?.display_name || name(c.user_id)}</strong>{" "}
                  {c.created_at && <time dateTime={c.created_at}>{new Date(c.created_at).toLocaleString()}</time>}<p>{c.body}</p>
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
                </div>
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
            <section className="conversation-section">
              <h2>Room conversation</h2>
              <p>Share an idea, talk about a creation, or see where someone else takes it.</p>
              {conversationError && <div className="studio-error" role="alert"><p>Conversation is unavailable. {conversationError}</p><button onClick={() => void load()}>Reload conversation</button></div>}
              {!messages.length && !conversationError && (
                <p>No messages yet. Start the conversation.</p>
              )}
              {messages.map((m) => (
                <div className="conversation-message" key={m.id}>
                  <strong>{m.creator?.display_name || name(m.user_id)}</strong>{" "}
                  <time dateTime={m.created_at}>{m.created_at ? new Date(m.created_at).toLocaleString() : ''}</time><p>{m.body}</p>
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
                </div>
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
                    draft.update({ message: '' });
                  }, "Message sent");
                }}
              >
                <label htmlFor="room-message">Message</label>
                <textarea id="room-message" name="body" required maxLength={4000} value={draft.message} onChange={e => draft.update({ message: e.target.value })} placeholder="Bring an idea to the conversation…" />
                <button disabled={busy || !isMember || room.archived || !!conversationError}>
                  {busy ? 'Sending…' : 'Send message'}
                </button>
              </form>
            </section>
          )}
          {room && section === "conversation" && (
            <details className="room-audio" open><summary>Room audio</summary><AudioStage
              key={room.id}
              roomId={room.id}
              userId={user}
              owner={!!user && room.owner_id === user}
              enabled={isMember && !room.archived}
            /></details>
          )}
          {slug && me && (
            <details className="room-tools">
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
          {user && (handle === 'me' || room) && <details className="generation-history" open={handle === 'me'}><summary>Generation history ({roomJobs.length}{requests.length === 50 ? '+' : ''})</summary><p>Your recent personal requests. This history is separate from room artwork and community publication.</p>{player.jobsError && <p className="studio-error" role="alert">{player.jobsError}</p>}{!roomJobs.length && !player.jobsError && <p>No generation requests yet. Your first image starts in a room.</p>}{roomJobs.map(g => <GenerationPanel key={g.id} job={g} room={rooms.find(r => r.id === g.room_id)} compact/>)}</details>}
        </>
      )}
      </div>{room && <aside className="room-context">{section === 'gallery' && <div className="room-conversation-preview"><div className="studio-section-heading"><h2>Conversation</h2><GameIcon name="chat"/></div>{conversationError ? <p>Conversation is unavailable. <button onClick={() => void load()}>Try again</button></p> : messages.length ? messages.slice(-3).map(m => <div className="conversation-message" key={m.id}><strong>{m.creator?.display_name || name(m.user_id)}</strong><p>{m.body}</p></div>) : <p>The room is listening. Bring the first idea.</p>}<Link href={sectionHref(true)}>Join the conversation <GameIcon name="arrow" size={16}/></Link></div>}<div><h3>Room direction</h3><p>{room.style_prompt || 'Open to every direction. Bring your own style and imagination.'}</p><small>{room.style_prompt ? 'This direction is included in every generation.' : 'No shared style is applied to your prompt.'}</small></div><div><h3>Where your image goes</h3><p>{room.visibility === 'private' ? 'Images stay accessible to this private room. Publishing is a separate choice that makes the image and prompt public.' : 'Room creations are visible to anyone who can browse this public room. Publishing to the community is a separate action.'}</p><Link href="/u/me">Find your work in My studio <GameIcon name="arrow" size={16}/></Link></div><div className="room-battle-link"><GameIcon name="battle" size={28}/><h3>In the mood to compete?</h3><p>Explore account-funded battles and review the entry details.</p><Link href="/tournament">Explore battles <GameIcon name="arrow" size={16}/></Link></div>{section === 'conversation' && latestJob && <GenerationPanel job={latestJob} room={room} compact/>}</aside>}</div>
    </main>
  );
}
