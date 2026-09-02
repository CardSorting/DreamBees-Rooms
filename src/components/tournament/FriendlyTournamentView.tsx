'use client';

/**
 * DreamBees Rooms - Friendly Head-to-Head Tournament & Sparring Lobby
 * 
 * Flow:
 * 1. Friendly Lobby View (Default):
 *    - Section A: Existing Active Room Challenges (Open challenges & live duels happening in user's rooms)
 *    - Section B: Room Selection Grid (Choose which room to challenge, pick peers to duel or issue open challenge)
 * 2. 1v1 Sparring Duel Stage:
 *    - Side-by-side prompt synthesis showdown
 *    - Aesthetic score evaluation
 *    - Live cheer reaction meter with animated particles
 *    - Seamless "← Back to Room Selection" navigation
 */

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { useAppContext } from '../../context/AppContext';
import { ROUTES } from '../../lib/routes';
import { SoundFx } from '../soundFx';

export interface ActiveRoomChallenge {
  id: string;
  roomId: string;
  roomTitle: string;
  roomEmoji: string;
  challengerName: string;
  challengerAvatar: string;
  challengerColor: string;
  challengerTag: string;
  challengerArtworkImage: string;
  challengerArtworkTitle: string;
  themePrompt: string;
  status: 'open' | 'live';
  statusLabel: string;
  opponentName?: string;
  opponentTag?: string;
  cheersCount?: number;
  timeAgo: string;
}

export function FriendlyTournamentView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { rooms, currentRoomId } = useAppContext();

  const validRooms = rooms && rooms.length > 0 ? rooms : [
    {
      id: 'mainstream',
      title: 'Global Public Stream',
      iconEmoji: '🌐',
      description: 'Open collaborative studio with creators world-wide.',
      collaborators: [
        { name: 'Elena Vance', role: 'Art Director', avatarEmoji: '⚡', avatarColor: '#a855f7', tag: 'elena' },
        { name: 'Kai Takahashi', role: '3D/VFX Lead', avatarEmoji: '🎨', avatarColor: '#3b82f6', tag: 'kai' },
        { name: 'Mira Sol', role: 'Generative Artist', avatarEmoji: '🌿', avatarColor: '#10b981', tag: 'mira' },
        { name: 'Ren Kuroda', role: 'Concept Lead', avatarEmoji: '🌆', avatarColor: '#ec4899', tag: 'ren' }
      ],
      styleDna: { prefix: 'biomorphic cybernetic synthesis, 8k octane render' }
    }
  ];

  const filterPeers = (collabs?: any[]) => {
    return (collabs || []).filter(c => {
      if (c && typeof c === 'object') {
        if ('isSelf' in c && c.isSelf) return false;
        if ('id' in c && c.id === 'user') return false;
      }
      return true;
    });
  };

  const roomParam = searchParams.get('room');
  const opponentParam = searchParams.get('opponent');

  // View Mode: 'lobby' (Room selection & existing challenges) vs 'duel' (1v1 Match)
  const [viewMode, setViewMode] = useState<'lobby' | 'duel'>(() => {
    return roomParam || opponentParam ? 'duel' : 'lobby';
  });

  const tabParam = searchParams.get('tab');
  const [lobbyTab, setLobbyTab] = useState<'challenges' | 'rooms'>(() => {
    return tabParam === 'rooms' ? 'rooms' : 'challenges';
  });

  const [selectedRoomId, setSelectedRoomId] = useState<string>(() => {
    return roomParam || currentRoomId || (validRooms[0]?.id ?? 'mainstream');
  });

  const activeRoom = validRooms.find(r => r.id === selectedRoomId) || validRooms[0];
  const activeCollabs = filterPeers(activeRoom?.collaborators);
  const roomPeers = activeCollabs.length > 0 ? activeCollabs : [
    { name: 'Kai Takahashi', role: '3D/VFX Lead', avatarEmoji: '🎨', avatarColor: '#3b82f6', tag: 'kai' },
    { name: 'Elena Vance', role: 'Art Director', avatarEmoji: '⚡', avatarColor: '#a855f7', tag: 'elena' },
    { name: 'Mira Sol', role: 'Generative Artist', avatarEmoji: '🌿', avatarColor: '#10b981', tag: 'mira' },
    { name: 'Ren Kuroda', role: 'Concept Lead', avatarEmoji: '🌆', avatarColor: '#ec4899', tag: 'ren' }
  ];

  const [selectedOpponentTag, setSelectedOpponentTag] = useState<string>(() => {
    if (opponentParam) return opponentParam;
    return roomPeers[0]?.tag || roomPeers[0]?.name || 'kai';
  });

  // Keep opponent aligned with active room
  useEffect(() => {
    if (!roomPeers.some(p => (p.tag || p.name) === selectedOpponentTag)) {
      setSelectedOpponentTag(roomPeers[0]?.tag || roomPeers[0]?.name || 'kai');
    }
  }, [selectedRoomId, roomPeers, selectedOpponentTag]);

  const activeOpponent = roomPeers.find(p => (p.tag || p.name) === selectedOpponentTag) || roomPeers[0];

  // Mocked Existing Challenges in User's Rooms
  const existingChallenges: ActiveRoomChallenge[] = [
    {
      id: 'challenge-elena-1',
      roomId: validRooms[1]?.id || 'room-elena',
      roomTitle: validRooms[1]?.title || 'Elena Vance Sandbox',
      roomEmoji: '🔒',
      challengerName: 'Elena Vance',
      challengerAvatar: '⚡',
      challengerColor: '#a855f7',
      challengerTag: 'elena',
      challengerArtworkImage: '/assets/biomorphic_orchid_1788289722363.jpg',
      challengerArtworkTitle: 'Biomorphic Bloom Off',
      themePrompt: 'Bioluminescent cyan vascular orchid petals, liquid chrome pistil, 8k render',
      status: 'open',
      statusLabel: 'Open for Contender',
      timeAgo: '2m ago'
    },
    {
      id: 'challenge-kai-ren',
      roomId: validRooms[2]?.id || 'room-3d',
      roomTitle: validRooms[2]?.title || '3D Worldbuilding Clan',
      roomEmoji: '👥',
      challengerName: 'Kai Takahashi',
      challengerAvatar: '🎨',
      challengerColor: '#3b82f6',
      challengerTag: 'kai',
      challengerArtworkImage: '/assets/biomorphic_lotus_1788289879985.jpg',
      challengerArtworkTitle: 'Cybernetic Lotus Clash',
      themePrompt: 'Cybernetic lotus on mercury pool, golden filaments, cyan bioluminescence',
      status: 'live',
      statusLabel: 'Live Sparring • 38 Cheers',
      opponentName: 'Ren Kuroda',
      opponentTag: 'ren',
      cheersCount: 38,
      timeAgo: 'Live now'
    },
    {
      id: 'challenge-mira-1',
      roomId: validRooms[3]?.id || 'room-cyberpunk',
      roomTitle: validRooms[3]?.title || 'Cyberpunk Vanguard',
      roomEmoji: '👥',
      challengerName: 'Mira Sol',
      challengerAvatar: '🌿',
      challengerColor: '#10b981',
      challengerTag: 'mira',
      challengerArtworkImage: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=600&q=80',
      challengerArtworkTitle: 'Neo-Tokyo Rain Symphony',
      themePrompt: 'Holographic puddles reflecting violet cyber neon, rain streaks, ultra-detailed',
      status: 'open',
      statusLabel: 'Waiting for Rival',
      timeAgo: '8m ago'
    }
  ];

  // Friendly Match Stats & Cheers
  const [cheersA, setCheersA] = useState(14);
  const [cheersB, setCheersB] = useState(12);

  // Match Artworks
  const playerACard = {
    title: 'Your Latent Masterpiece',
    prompt: activeRoom?.styleDna?.prefix 
      ? `${activeRoom.styleDna.prefix}, bioluminescent orchid petals with cyan vascular veins, liquid chrome pistil, 8k render`
      : 'bioluminescent orchid petals with pulsating cyan vascular veins, liquid chrome pistil, 8k render',
    image: '/assets/biomorphic_orchid_1788289722363.jpg',
    aestheticScore: 94
  };

  const playerBCard = {
    title: `${activeOpponent?.name || 'Peer'}'s Synthesis`,
    prompt: activeRoom?.styleDna?.prefix
      ? `${activeRoom.styleDna.prefix}, biomorphic cybernetic lotus floating on mercury pool, golden filaments, cyan bioluminescence`
      : 'biomorphic cybernetic lotus floating on mercury pool, golden filaments, cyan bioluminescence',
    image: '/assets/biomorphic_lotus_1788289879985.jpg',
    aestheticScore: 91
  };

  const totalCheers = cheersA + cheersB;
  const pctA = totalCheers > 0 ? Math.round((cheersA / totalCheers) * 100) : 50;
  const pctB = 100 - pctA;

  const handleCheer = (side: 'A' | 'B', emoji = '🔥') => {
    SoundFx.playPop();
    if (side === 'A') setCheersA(prev => prev + 1);
    else setCheersB(prev => prev + 1);

    if (typeof window !== 'undefined') {
      const particle = document.createElement('div');
      particle.className = 'flying-rep-coin';
      particle.textContent = emoji;
      particle.style.left = `${window.innerWidth / 2 + (side === 'A' ? -120 : 120) + (Math.random() - 0.5) * 60}px`;
      particle.style.top = `${window.innerHeight / 2 + (Math.random() - 0.5) * 40}px`;
      document.body.appendChild(particle);
      setTimeout(() => particle.remove(), 900);
    }
  };

  // Action: Accept an existing challenge from a room
  const handleAcceptChallenge = (challenge: ActiveRoomChallenge) => {
    SoundFx.playSuccess();
    setSelectedRoomId(challenge.roomId);
    setSelectedOpponentTag(challenge.challengerTag);
    setViewMode('duel');
  };

  // Action: Spectate a live room challenge
  const handleSpectateChallenge = (challenge: ActiveRoomChallenge) => {
    SoundFx.playPop();
    setSelectedRoomId(challenge.roomId);
    if (challenge.opponentTag) {
      setSelectedOpponentTag(challenge.opponentTag);
    } else {
      setSelectedOpponentTag(challenge.challengerTag);
    }
    setViewMode('duel');
  };

  // Action: Challenge a specific peer in a room
  const handleChallengePeer = (roomId: string, peerTag: string) => {
    SoundFx.playSuccess();
    setSelectedRoomId(roomId);
    setSelectedOpponentTag(peerTag);
    setViewMode('duel');
  };

  // Action: Issue open challenge in a room
  const handleIssueOpenChallenge = (roomId: string) => {
    SoundFx.playSuccess();
    setSelectedRoomId(roomId);
    const room = validRooms.find(r => r.id === roomId);
    const peers = filterPeers(room?.collaborators);
    if (peers[0]) {
      setSelectedOpponentTag(peers[0].tag || peers[0].name);
    }
    setViewMode('duel');
  };

  return (
    <div className="tournament-arena-viewport friendly-arena-viewport">
      <div className="friendly-arena-wrapper">

        {/* ================================================================= */}
        {/* HEADER BAR */}
        {/* ================================================================= */}
        <div className="friendly-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            {viewMode === 'duel' ? (
              <button
                type="button"
                onClick={() => setViewMode('lobby')}
                className="back-to-hub-btn"
                style={{ cursor: 'pointer', border: '1px solid rgba(6, 182, 212, 0.4)', color: '#38bdf8' }}
              >
                <span>←</span> Back to Room Selection
              </button>
            ) : (
              <Link href={ROUTES.tournament()} className="back-to-hub-btn">
                <span>←</span> Back to Tournament Hub
              </Link>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '11px',
                fontWeight: 800,
                padding: '4px 10px',
                borderRadius: '6px',
                background: 'rgba(6, 182, 212, 0.2)',
                border: '1px solid rgba(6, 182, 212, 0.45)',
                color: '#38bdf8',
                textTransform: 'uppercase',
                letterSpacing: '0.06em'
              }}>
                🤝 {viewMode === 'lobby' ? 'Friendly Sparring Lobby' : 'Friendly Duel Match'}
              </span>
              <span style={{ fontSize: '13px', fontWeight: 700, color: '#ffffff' }}>
                {viewMode === 'lobby' ? 'Room Challenges & Selection' : `Versus ${activeOpponent?.name || 'Peer'}`}
              </span>

              {viewMode === 'lobby' && (
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  background: 'rgba(0, 0, 0, 0.4)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '3px',
                  gap: '3px',
                  marginLeft: '8px'
                }}>
                  <button
                    type="button"
                    onClick={() => { setLobbyTab('challenges'); SoundFx.playPop(); }}
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      padding: '4px 10px',
                      borderRadius: '6px',
                      border: 'none',
                      background: lobbyTab === 'challenges' ? 'rgba(6, 182, 212, 0.25)' : 'transparent',
                      color: lobbyTab === 'challenges' ? '#38bdf8' : 'var(--text-secondary)',
                      cursor: 'pointer'
                    }}
                  >
                    🔥 Challenges ({existingChallenges.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => { setLobbyTab('rooms'); SoundFx.playPop(); }}
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      padding: '4px 10px',
                      borderRadius: '6px',
                      border: 'none',
                      background: lobbyTab === 'rooms' ? 'rgba(6, 182, 212, 0.25)' : 'transparent',
                      color: lobbyTab === 'rooms' ? '#38bdf8' : 'var(--text-secondary)',
                      cursor: 'pointer'
                    }}
                  >
                    🏰 Select Room ({validRooms.length})
                  </button>
                </div>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <span style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '11.5px',
              color: '#34d399',
              background: 'rgba(16, 185, 129, 0.1)',
              border: '1px solid rgba(16, 185, 129, 0.3)',
              padding: '4px 10px',
              borderRadius: 'var(--radius-full)'
            }}>
              🎮 Free Entry • 0 Credits
            </span>
            {viewMode === 'duel' && (
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11.5px', color: '#94a3b8' }}>
                Room: <strong style={{ color: '#ffffff' }}>{activeRoom?.title || (activeRoom as any)?.name}</strong>
              </span>
            )}
          </div>
        </div>

        {/* ================================================================= */}
        {/* VIEW 1: FRIENDLY LOBBY & ROOM SELECTION */}
        {/* ================================================================= */}
        {viewMode === 'lobby' ? (
          <div className="friendly-lobby-container">
            {/* Friendly Lobby Hero Banner */}
            <div className="friendly-lobby-hero">
              <div className="friendly-hero-text">
                <h1>
                  <span>🤝</span> Friendly Head-to-Head Sparring
                </h1>
                <p>
                  Duel collaborators from your rooms with zero credit stakes. Accept an existing challenge from your peers below, or select any room to issue a new friendly match.
                </p>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '12px',
                  color: '#38bdf8',
                  background: 'rgba(6, 182, 212, 0.15)',
                  padding: '6px 14px',
                  borderRadius: 'var(--radius-full)',
                  border: '1px solid rgba(6, 182, 212, 0.3)'
                }}>
                  {validRooms.length} Connected Rooms
                </span>
              </div>
            </div>

            {/* Friendly Lobby Navigation Tabs Switcher */}
            <div className="friendly-lobby-tabs-bar">
              <button
                type="button"
                onClick={() => {
                  setLobbyTab('challenges');
                  SoundFx.playPop();
                }}
                className={`friendly-lobby-tab ${lobbyTab === 'challenges' ? 'active' : ''}`}
              >
                <span>🔥</span>
                <span>Active Room Challenges</span>
                <span className="friendly-tab-badge">{existingChallenges.length} Active</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setLobbyTab('rooms');
                  SoundFx.playPop();
                }}
                className={`friendly-lobby-tab ${lobbyTab === 'rooms' ? 'active' : ''}`}
              >
                <span>🏰</span>
                <span>Select Room to Challenge</span>
                <span className="friendly-tab-badge">{validRooms.length} Rooms</span>
              </button>
            </div>

            {/* ------------------------------------------------------------- */}
            {/* TAB 1: EXISTING ACTIVE ROOM CHALLENGES */}
            {/* ------------------------------------------------------------- */}
            {lobbyTab === 'challenges' && (
              <div className="friendly-section-wrap">
                <div className="friendly-section-heading">
                  <div className="friendly-section-title">
                    <span>🔥</span>
                    <span>Existing Challenges in Your Rooms</span>
                    <span className="friendly-section-count">{existingChallenges.length} Active</span>
                  </div>
                  <span style={{ fontSize: '12px', color: 'var(--text-tertiary)' }}>
                    Jump directly into an open challenge or spectate live duels
                  </span>
                </div>

                <div className="active-challenges-grid">
                  {existingChallenges.map((c) => (
                    <div key={c.id} className="active-challenge-card">
                      <div className="challenge-card-top">
                        <div className="challenge-room-pill">
                          <span>{c.roomEmoji}</span>
                          <span>{c.roomTitle}</span>
                        </div>
                        <span className={`challenge-status-badge ${c.status}`}>
                          <span>{c.status === 'open' ? '🟢' : '⚡'}</span>
                          <span>{c.statusLabel}</span>
                        </span>
                      </div>

                      <div className="challenge-challenger-row">
                        <div className="challenger-avatar-circle" style={{ background: c.challengerColor }}>
                          {c.challengerAvatar}
                        </div>
                        <div>
                          <h4 className="challenge-title-text">{c.challengerArtworkTitle}</h4>
                          <span className="challenge-meta-text">
                            By <strong>{c.challengerName}</strong> • {c.timeAgo}
                          </span>
                        </div>
                      </div>

                      <div className="challenge-preview-box">
                        <img
                          src={c.challengerArtworkImage}
                          alt={c.challengerArtworkTitle}
                          className="challenge-art-thumb"
                        />
                        <span className="challenge-prompt-snippet">
                          &ldquo;{c.themePrompt}&rdquo;
                        </span>
                      </div>

                      {c.status === 'open' ? (
                        <button
                          type="button"
                          onClick={() => handleAcceptChallenge(c)}
                          className="challenge-action-btn enter-btn"
                        >
                          <span>⚔️</span> Accept & Enter Duel ➔
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSpectateChallenge(c)}
                          className="challenge-action-btn spectate-btn"
                        >
                          <span>👁️</span> Spectate & Cheer Duel ➔
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ------------------------------------------------------------- */}
            {/* TAB 2: SELECT WHAT ROOM YOU WANT TO CHALLENGE */}
            {/* ------------------------------------------------------------- */}
            {lobbyTab === 'rooms' && (
              <div className="friendly-section-wrap">
              <div className="friendly-section-heading">
                <div className="friendly-section-title">
                  <span>🏰</span>
                  <span>Select What Room You Want to Challenge</span>
                  <span className="friendly-section-count">{validRooms.length} Rooms</span>
                </div>
                <span style={{ fontSize: '12px', color: 'var(--text-tertiary)' }}>
                  Choose a room to challenge specific collaborators or issue an open duel
                </span>
              </div>

              <div className="room-selection-grid">
                {validRooms.map((room) => {
                  const peers = filterPeers(room.collaborators);
                  const displayPeers = peers.length > 0 ? peers : [
                    { name: 'Elena Vance', avatarEmoji: '⚡', avatarColor: '#a855f7', tag: 'elena' },
                    { name: 'Kai Takahashi', avatarEmoji: '🎨', avatarColor: '#3b82f6', tag: 'kai' },
                    { name: 'Mira Sol', avatarEmoji: '🌿', avatarColor: '#10b981', tag: 'mira' }
                  ];

                  return (
                    <div key={room.id} className="room-challenge-card">
                      <div className="room-card-header-row">
                        <div className="room-card-title-group">
                          <div className="room-card-emoji-box">
                            {room.iconEmoji || '👥'}
                          </div>
                          <div>
                            <h3 className="room-card-title">{room.title || (room as any)?.name}</h3>
                            <div className="room-card-subtitle">
                              {displayPeers.length} active creators in this room
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Peer Quick-Challenge Shelf */}
                      <div className="room-members-shelf">
                        <span className="room-members-label">Challenge Specific Member:</span>
                        <div className="room-peer-chips-list">
                          {peers.map((peer) => (
                            <button
                              key={peer.tag || peer.name}
                              type="button"
                              onClick={() => handleChallengePeer(room.id, peer.tag || peer.name)}
                              className="room-peer-challenge-btn"
                              title={`Challenge ${peer.name} to a 1v1 duel`}
                            >
                              <span style={{
                                width: '16px',
                                height: '16px',
                                borderRadius: '50%',
                                background: peer.avatarColor || '#3b82f6',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: '10px'
                              }}>
                                {peer.avatarEmoji || '🧑'}
                              </span>
                              <span>{peer.name}</span>
                              <span style={{ color: '#38bdf8', fontSize: '10px' }}>⚔️</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Primary Open Challenge CTA */}
                      <button
                        type="button"
                        onClick={() => handleIssueOpenChallenge(room.id)}
                        className="room-open-duel-cta"
                      >
                        <span>⚔️</span> Issue Open Duel in this Room ➔
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
            )}
          </div>
        ) : (
          /* =============================================================== */
          /* VIEW 2: ACTIVE 1V1 FRIENDLY DUEL ARENA */
          /* =============================================================== */
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {/* Room & Opponent Selector Switcher Strip */}
            <div style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '16px',
              padding: '16px 20px',
              background: 'rgba(15, 23, 42, 0.7)',
              borderRadius: 'var(--radius-xl)',
              border: '1px solid rgba(255, 255, 255, 0.08)'
            }}>
              {/* Room Switcher */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: '#38bdf8', fontWeight: 800, textTransform: 'uppercase' }}>
                  Current Room:
                </span>
                <select
                  className="room-select-dropdown"
                  value={selectedRoomId}
                  onChange={(e) => setSelectedRoomId(e.target.value)}
                >
                  {validRooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title || (r as any)?.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Room Opponent Switcher */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-tertiary)', textTransform: 'uppercase' }}>
                  Sparring Opponent:
                </span>
                {roomPeers.map((p) => {
                  const isSelected = (p.tag || p.name) === selectedOpponentTag;
                  return (
                    <button
                      key={p.tag || p.name}
                      type="button"
                      onClick={() => setSelectedOpponentTag(p.tag || p.name)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '5px 12px',
                        borderRadius: 'var(--radius-full)',
                        background: isSelected ? 'rgba(6, 182, 212, 0.25)' : 'rgba(255, 255, 255, 0.05)',
                        border: isSelected ? '1px solid #38bdf8' : '1px solid rgba(255, 255, 255, 0.1)',
                        color: isSelected ? '#ffffff' : '#94a3b8',
                        fontSize: '12px',
                        fontWeight: isSelected ? 700 : 500,
                        cursor: 'pointer',
                        transition: 'all 0.2s'
                      }}
                    >
                      <span style={{
                        width: '16px',
                        height: '16px',
                        borderRadius: '50%',
                        background: p.avatarColor || '#6366f1',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '10px'
                      }}>
                        {p.avatarEmoji || '🧑'}
                      </span>
                      <span>{p.name}</span>
                      {isSelected && <span style={{ color: '#38bdf8' }}>✓</span>}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* The 1v1 Friendly Head-to-Head Duel Stage */}
            <div className="friendly-duel-stage">
              {/* PLAYER A: CHALLENGER (YOU) */}
              <div className={`friendly-card-pod ${pctA >= pctB ? 'is-lead' : ''}`}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <div style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '50%',
                      background: '#06b6d4',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '16px'
                    }}>
                      🧑
                    </div>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: '14px', color: '#ffffff' }}>You (Challenger)</div>
                      <div style={{ fontSize: '11px', color: '#38bdf8', fontFamily: 'var(--font-mono)' }}>👑 Studio Sovereign #1</div>
                    </div>
                  </div>

                  <span style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '13px',
                    fontWeight: 800,
                    color: '#34d399',
                    background: 'rgba(16, 185, 129, 0.1)',
                    padding: '3px 8px',
                    borderRadius: '6px'
                  }}>
                    Aesthetic: {playerACard.aestheticScore}/100
                  </span>
                </div>

                <div style={{ position: 'relative', borderRadius: 'var(--radius-xl)', overflow: 'hidden', aspectRatio: '4/3', border: '1px solid rgba(255, 255, 255, 0.1)' }}>
                  <img
                    src={playerACard.image}
                    alt={playerACard.title}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                  <div style={{
                    position: 'absolute',
                    bottom: 0,
                    left: 0,
                    right: 0,
                    padding: '8px 12px',
                    background: 'linear-gradient(to top, rgba(0,0,0,0.85) 0%, transparent 100%)',
                    fontFamily: 'var(--font-display)',
                    fontSize: '13px',
                    fontWeight: 700,
                    color: '#ffffff'
                  }}>
                    {playerACard.title}
                  </div>
                </div>

                <div style={{
                  padding: '10px',
                  borderRadius: 'var(--radius-lg)',
                  background: 'rgba(0, 0, 0, 0.4)',
                  fontSize: '12px',
                  color: 'var(--text-secondary)',
                  lineHeight: '1.4'
                }}>
                  <strong style={{ color: '#38bdf8', fontFamily: 'var(--font-mono)' }}>Prompt DNA: </strong>
                  &ldquo;{playerACard.prompt}&rdquo;
                </div>

                {/* Live Cheers for Player A */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: '4px' }}>
                  <div className="friendly-cheer-buttons-row">
                    <button className="cheer-btn" onClick={() => handleCheer('A', '🔥')} title="Send Fire Reaction">🔥</button>
                    <button className="cheer-btn" onClick={() => handleCheer('A', '👏')} title="Applause">👏</button>
                    <button className="cheer-btn" onClick={() => handleCheer('A', '🎉')} title="Celebrate">🎉</button>
                    <button className="cheer-btn" onClick={() => handleCheer('A', '🚀')} title="To the Moon">🚀</button>
                  </div>

                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', fontWeight: 800, color: '#ffffff' }}>
                    {cheersA} Cheers ({pctA}%)
                  </span>
                </div>
              </div>

              {/* VS BADGE & CHEER METER CENTER */}
              <div className="friendly-vs-divider">
                <div className="friendly-vs-badge">VS</div>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-tertiary)', textTransform: 'uppercase' }}>
                  Community Cheers
                </span>
                <div style={{
                  width: '120px',
                  height: '8px',
                  borderRadius: '4px',
                  background: 'rgba(255, 255, 255, 0.1)',
                  overflow: 'hidden',
                  display: 'flex'
                }}>
                  <div style={{ width: `${pctA}%`, background: '#06b6d4', transition: 'width 0.3s' }} />
                  <div style={{ width: `${pctB}%`, background: '#a855f7', transition: 'width 0.3s' }} />
                </div>
              </div>

              {/* PLAYER B: ROOM PEER */}
              <div className={`friendly-card-pod ${pctB > pctA ? 'is-lead' : ''}`}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <div style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '50%',
                      background: activeOpponent?.avatarColor || '#a855f7',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '16px'
                    }}>
                      {activeOpponent?.avatarEmoji || '🧑'}
                    </div>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: '14px', color: '#ffffff' }}>{activeOpponent?.name || 'Peer'}</div>
                      <div style={{ fontSize: '11px', color: '#a855f7', fontFamily: 'var(--font-mono)' }}>{activeOpponent?.role || 'Room Creator'}</div>
                    </div>
                  </div>

                  <span style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '13px',
                    fontWeight: 800,
                    color: '#34d399',
                    background: 'rgba(16, 185, 129, 0.1)',
                    padding: '3px 8px',
                    borderRadius: '6px'
                  }}>
                    Aesthetic: {playerBCard.aestheticScore}/100
                  </span>
                </div>

                <div style={{ position: 'relative', borderRadius: 'var(--radius-xl)', overflow: 'hidden', aspectRatio: '4/3', border: '1px solid rgba(255, 255, 255, 0.1)' }}>
                  <img
                    src={playerBCard.image}
                    alt={playerBCard.title}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                  <div style={{
                    position: 'absolute',
                    bottom: 0,
                    left: 0,
                    right: 0,
                    padding: '8px 12px',
                    background: 'linear-gradient(to top, rgba(0,0,0,0.85) 0%, transparent 100%)',
                    fontFamily: 'var(--font-display)',
                    fontSize: '13px',
                    fontWeight: 700,
                    color: '#ffffff'
                  }}>
                    {playerBCard.title}
                  </div>
                </div>

                <div style={{
                  padding: '10px',
                  borderRadius: 'var(--radius-lg)',
                  background: 'rgba(0, 0, 0, 0.4)',
                  fontSize: '12px',
                  color: 'var(--text-secondary)',
                  lineHeight: '1.4'
                }}>
                  <strong style={{ color: '#a855f7', fontFamily: 'var(--font-mono)' }}>Prompt DNA: </strong>
                  &ldquo;{playerBCard.prompt}&rdquo;
                </div>

                {/* Live Cheers for Player B */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: '4px' }}>
                  <div className="friendly-cheer-buttons-row">
                    <button className="cheer-btn" onClick={() => handleCheer('B', '🔥')} title="Send Fire Reaction">🔥</button>
                    <button className="cheer-btn" onClick={() => handleCheer('B', '👏')} title="Applause">👏</button>
                    <button className="cheer-btn" onClick={() => handleCheer('B', '🎉')} title="Celebrate">🎉</button>
                    <button className="cheer-btn" onClick={() => handleCheer('B', '🚀')} title="To the Moon">🚀</button>
                  </div>

                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', fontWeight: 800, color: '#ffffff' }}>
                    {cheersB} Cheers ({pctB}%)
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
