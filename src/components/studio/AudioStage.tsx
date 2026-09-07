"use client";
import { useEffect, useRef, useState } from "react";
type Presence = {
  session_id: string;
  user_id: string;
  role: string;
  raised_hand: boolean;
  creator?: { display_name: string };
};
async function call(resource: string, method = "GET", body?: unknown) {
  const r = await fetch(`/api/studio/${resource}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error);
  return j.data;
}
export function AudioStage({
  roomId,
  userId,
  owner,
  enabled,
}: {
  roomId: string;
  userId: string | null;
  owner: boolean;
  enabled: boolean;
}) {
  const [session, setSession] = useState<string | null>(null),
    [peers, setPeers] = useState<Presence[]>([]),
    [muted, setMuted] = useState(true),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const connections = useRef(new Map<string, RTCPeerConnection>()),
    stream = useRef<MediaStream | null>(null),
    audio = useRef(new Map<string, HTMLAudioElement>()),
    roster = useRef<Presence[]>([]);
  const current = peers.find((p) => p.user_id === userId);
  const stage = async (action: string, target?: string) =>
    call("presence", "POST", {
      room_id: roomId,
      session_id: session,
      action,
      target,
    });
  function silence() {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setMuted(true);
    for (const pc of connections.current.values())
      for (const sender of pc.getSenders()) void sender.replaceTrack(null);
  }
  useEffect(() => {
    if (!session) return;
    let disposed = false,
      polling = false;
    const clients = connections.current,
      players = audio.current;
    async function send(target: string, payload: unknown) {
      await call("signals", "POST", {
        sender_session: session,
        recipient_session: target,
        payload,
      });
    }
    async function connection(peer: string) {
      if (clients.has(peer)) return clients.get(peer)!;
      const config = await fetch("/api/studio/audio-config").then((r) =>
        r.json(),
      );
      if (disposed) throw new Error("Audio session closed");
      const pc = new RTCPeerConnection({ iceServers: config.iceServers || [] });
      clients.set(peer, pc);
      const transceiver = pc.addTransceiver("audio", { direction: "sendrecv" });
      if (stream.current)
        await transceiver.sender.replaceTrack(
          stream.current.getAudioTracks()[0],
        );
      pc.ontrack = (e) => {
        const player = document.createElement("audio");
        player.autoplay = true;
        player.srcObject = new MediaStream([e.track]);
        players.get(peer)?.pause();
        players.set(peer, player);
        document.body.appendChild(player);
        void player
          .play()
          .catch(() =>
            setError(
              "Your browser blocked audio playback. Use Enable playback.",
            ),
          );
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "failed")
          setError(
            "Audio connection failed. Leave and rejoin; a TURN relay may be required on this network.",
          );
      };
      return pc;
    }
    async function description(
      pc: RTCPeerConnection,
      type: "offer" | "answer",
    ) {
      await pc.setLocalDescription(
        type === "offer" ? await pc.createOffer() : await pc.createAnswer(),
      );
      if (pc.iceGatheringState !== "complete")
        await new Promise<void>((resolve) => {
          const timer = setTimeout(done, 4000);
          function done() {
            clearTimeout(timer);
            pc.removeEventListener("icegatheringstatechange", check);
            resolve();
          }
          function check() {
            if (pc.iceGatheringState === "complete") done();
          }
          pc.addEventListener("icegatheringstatechange", check);
        });
      return pc.localDescription!.toJSON();
    }
    async function poll() {
      if (polling || disposed) return;
      polling = true;
      try {
        await call("presence", "POST", {
          room_id: roomId,
          session_id: session,
          action: "heartbeat",
        });
        const rows: Presence[] = await call(`presence?room_id=${roomId}`);
        if (disposed) return;
        roster.current = rows;
        setPeers(rows);
        if (!rows.some((p) => p.session_id === session)) {
          setSession(null);
          return;
        }
        for (const [id, pc] of clients)
          if (!rows.some((p) => p.session_id === id)) {
            pc.close();
            clients.delete(id);
            players.get(id)?.remove();
            players.delete(id);
          }
        for (const [id, player] of players)
          player.muted =
            rows.find((p) => p.session_id === id)?.role === "listener";
        for (const p of rows)
          if (
            p.session_id !== session &&
            (session as string) < p.session_id &&
            !clients.has(p.session_id)
          ) {
            const pc = await connection(p.session_id);
            await send(p.session_id, await description(pc, "offer"));
          }
        const signals = await call(`signals?recipient_session=${session}`);
        for (const signal of signals.reverse()) {
          if (!rows.some((p) => p.session_id === signal.sender_session))
            continue;
          const pc = await connection(signal.sender_session);
          if (
            signal.payload.type === "offer" &&
            pc.signalingState === "stable"
          ) {
            await pc.setRemoteDescription(signal.payload);
            await send(signal.sender_session, await description(pc, "answer"));
          } else if (
            signal.payload.type === "answer" &&
            pc.signalingState === "have-local-offer"
          )
            await pc.setRemoteDescription(signal.payload);
          await call("signals", "DELETE", { id: signal.id });
        }
      } catch (e) {
        if (!disposed) {
          setError(e instanceof Error ? e.message : "Audio connection failed");
          setSession(null);
        }
      } finally {
        polling = false;
      }
    }
    void poll();
    const timer = setInterval(() => void poll(), 3000);
    return () => {
      disposed = true;
      clearInterval(timer);
      stream.current?.getTracks().forEach((t) => t.stop());
      stream.current = null;
      for (const pc of clients.values()) pc.close();
      clients.clear();
      for (const player of players.values()) {
        player.pause();
        player.remove();
      }
      players.clear();
      void call("presence", "POST", {
        room_id: roomId,
        session_id: session,
        action: "leave",
      }).catch(() => {});
    };
  }, [session, roomId]);
  useEffect(() => {
    if (!enabled) setSession(null);
  }, [enabled]);
  useEffect(() => {
    if (current?.role === "listener") silence();
  }, [current?.role]);
  async function join() {
    setBusy(true);
    setError("");
    try {
      const id = crypto.randomUUID();
      await call("presence", "POST", {
        room_id: roomId,
        session_id: id,
        action: "join",
      });
      setSession(id);
      setMuted(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to join");
    } finally {
      setBusy(false);
    }
  }
  async function mic() {
    try {
      if (!muted) {
        silence();
        return;
      }
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = media;
      for (const pc of connections.current.values())
        await pc.getSenders()[0]?.replaceTrack(media.getAudioTracks()[0]);
      setMuted(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Microphone unavailable");
    }
  }
  return (
    <section>
      <h2>Live audio room</h2>
      <p>Up to 8 participants. Microphones start muted.</p>
      {error && (
        <p role="alert" className="studio-error">
          {error}
        </p>
      )}
      {!session ? (
        <button disabled={!enabled || busy} onClick={() => void join()}>
          Join audio
        </button>
      ) : (
        <>
          <div className="studio-actions">
            <button
              onClick={() => {
                silence();
                setSession(null);
                setPeers([]);
              }}
            >
              Leave audio
            </button>
            <button
              disabled={current?.role === "listener"}
              onClick={() => void mic()}
            >
              {muted ? "Enable microphone" : "Mute microphone"}
            </button>
            {current?.role === "listener" && (
              <button
                onClick={() =>
                  void stage("raise").catch((e) => setError(e.message))
                }
              >
                {current.raised_hand ? "Lower hand" : "Request to speak"}
              </button>
            )}
            <button
              onClick={() => {
                for (const p of audio.current.values())
                  void p.play().catch((e) => setError(e.message));
              }}
            >
              Enable playback
            </button>
          </div>
          <ul>
            {peers.map((p) => (
              <li key={p.session_id}>
                {p.creator?.display_name || "Creator"} · {p.role}
                {p.raised_hand ? " · Hand raised" : ""}
                {owner && p.user_id !== userId && (
                  <button
                    onClick={() =>
                      void stage(
                        p.role === "listener" ? "promote" : "demote",
                        p.user_id,
                      ).catch((e) => setError(e.message))
                    }
                  >
                    {p.role === "listener"
                      ? "Allow speaking"
                      : "Move to audience"}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
