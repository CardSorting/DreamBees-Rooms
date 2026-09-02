'use client';

/**
 * DreamBees Rooms - Friendly Head-to-Head Tournament View
 * Features:
 * 1. Room Switcher: Choose from any of the user's active style rooms
 * 2. Opponent Selector: Select any creator/collaborator belonging to that room
 * 3. 1v1 Friendly Duel Stage: Challenger vs Selected Room Peer
 * 4. Free Reaction Cheering (🎉, 🔥, 👏, 🚀) with live cheer meter
 * 5. Prompt DNA Comparison & Room Spectator Banter
 */

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useAppContext } from '../../context/AppContext';
import { ROUTES } from '../../lib/routes';
import { SoundFx } from '../soundFx';

export function FriendlyTournamentView() {
  const searchParams = useSearchParams();
  const { rooms, currentRoomId } = useAppContext();

  const validRooms = rooms && rooms.length > 0 ? rooms : [];
  const roomParam = searchParams.get('room');
  const opponentParam = searchParams.get('opponent');

  const [selectedRoomId, setSelectedRoomId] = useState<string>(() => {
    return roomParam || currentRoomId || (validRooms[0]?.id ?? 'mainstream');
  });

  const activeRoom = validRooms.find(r => r.id === selectedRoomId) || validRooms[0];
  const roomPeers = activeRoom?.collaborators?.filter(c => !c.isSelf && c.id !== 'user') || [
    { name: 'Kai Takahashi', role: '3D/VFX Lead', avatarEmoji: '🎨', avatarColor: '#3b82f6', tag: 'kai' },
    { name: 'Elena Vance', role: 'Art Director', avatarEmoji: '⚡', avatarColor: '#a855f7', tag: 'elena' },
    { name: 'Mira Sol', role: 'Generative Artist', avatarEmoji: '🌿', avatarColor: '#10b981', tag: 'mira' },
    { name: 'Ren Kuroda', role: 'Concept Lead', avatarEmoji: '🌆', avatarColor: '#ec4899', tag: 'ren' }
  ];

  const [selectedOpponentTag, setSelectedOpponentTag] = useState<string>(() => {
    if (opponentParam) return opponentParam;
    return roomPeers[0]?.tag || roomPeers[0]?.name || 'kai';
  });

  // Ensure selected opponent matches current room peers
  useEffect(() => {
    if (!roomPeers.some(p => (p.tag || p.name) === selectedOpponentTag)) {
      setSelectedOpponentTag(roomPeers[0]?.tag || roomPeers[0]?.name || 'kai');
    }
  }, [selectedRoomId, roomPeers, selectedOpponentTag]);

  const activeOpponent = roomPeers.find(p => (p.tag || p.name) === selectedOpponentTag) || roomPeers[0];

  // Friendly Match Stats & Cheers
  const [cheersA, setCheersA] = useState(14);
  const [cheersB, setCheersB] = useState(12);
  const [lastCheeredSide, setLastCheeredSide] = useState<'A' | 'B' | null>(null);

  // Match Artworks
  const playerACard = {
    title: 'Bioluminescent Orchid Petals',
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
    setLastCheeredSide(side);
    if (side === 'A') setCheersA(prev => prev + 1);
    else setCheersB(prev => prev + 1);

    // Floating reaction emoji particle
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

  return (
    <div className="tournament-arena-viewport friendly-arena-viewport">
      <div className="friendly-arena-wrapper">
      {/* 1. Top Navigation Bar */}
      <div className="friendly-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <Link href={ROUTES.tournament()} className="back-to-hub-btn">
            <span>←</span> Back to Tournament Hub
          </Link>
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
              🤝 Friendly Head-to-Head
            </span>
            <span style={{ fontSize: '13px', fontWeight: 700, color: '#ffffff' }}>
              Casual Sparring Stage
            </span>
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
            🎮 Free Match • 0 Credits
          </span>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11.5px', color: '#94a3b8' }}>
            Room: <strong style={{ color: '#ffffff' }}>{activeRoom?.title || activeRoom?.name}</strong>
          </span>
        </div>
      </div>

      {/* 2. Room & Opponent Selection Strip */}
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
            Active Room:
          </span>
          <select
            className="room-select-dropdown"
            value={selectedRoomId}
            onChange={(e) => setSelectedRoomId(e.target.value)}
          >
            {validRooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title || r.name}
              </option>
            ))}
          </select>
        </div>

        {/* Room Opponent Quick Switcher */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-tertiary)', textTransform: 'uppercase' }}>
            Choose Room Opponent:
          </span>
          {roomPeers.map((p) => {
            const isSelected = (p.tag || p.name) === selectedOpponentTag;
            return (
              <button
                key={p.tag || p.name}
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

      {/* 3. The 1v1 Friendly Head-to-Head Duel Stage */}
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
              color: '#38bdf8',
              background: 'rgba(6, 182, 212, 0.15)',
              padding: '4px 10px',
              borderRadius: '6px'
            }}>
              {cheersA} Cheers ({pctA}%)
            </span>
          </div>

          <div style={{
            width: '100%',
            aspectRatio: '16 / 10',
            borderRadius: 'var(--radius-lg)',
            overflow: 'hidden',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            background: '#000000',
            position: 'relative'
          }}>
            <img
              src={playerACard.image}
              alt="Player A Creation"
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
            <div style={{
              position: 'absolute',
              bottom: '8px',
              right: '8px',
              padding: '4px 8px',
              borderRadius: '6px',
              background: 'rgba(0, 0, 0, 0.75)',
              fontFamily: 'var(--font-mono)',
              fontSize: '11px',
              color: '#fbbf24',
              border: '1px solid rgba(251, 191, 36, 0.3)'
            }}>
              Score: {playerACard.aestheticScore}/100
            </div>
          </div>

          {/* Prompt Box */}
          <div style={{
            background: 'rgba(0, 0, 0, 0.35)',
            padding: '10px 14px',
            borderRadius: '8px',
            border: '1px solid rgba(255, 255, 255, 0.06)',
            fontSize: '12px',
            color: '#cbd5e1',
            lineHeight: '1.4'
          }}>
            <strong style={{ color: '#38bdf8', display: 'block', fontSize: '10.5px', textTransform: 'uppercase', marginBottom: '2px' }}>
              Your Latent Prompt DNA:
            </strong>
            {playerACard.prompt}
          </div>

          {/* Cheer Buttons */}
          <div className="friendly-cheer-buttons-row">
            <button className="cheer-btn" onClick={() => handleCheer('A', '🔥')}>🔥 Hype You</button>
            <button className="cheer-btn" onClick={() => handleCheer('A', '🎉')}>🎉 Cheer</button>
            <button className="cheer-btn" onClick={() => handleCheer('A', '👏')}>👏 Applaud</button>
          </div>
        </div>

        {/* CENTER VS EMBLEM & TUG METER */}
        <div className="friendly-vs-divider">
          <div className="friendly-vs-badge">VS</div>
          <div style={{
            width: '180px',
            height: '8px',
            borderRadius: '4px',
            background: 'rgba(255, 255, 255, 0.1)',
            overflow: 'hidden',
            display: 'flex'
          }}>
            <div style={{ width: `${pctA}%`, background: '#06b6d4', transition: 'width 0.3s ease' }} />
            <div style={{ width: `${pctB}%`, background: activeOpponent?.avatarColor || '#ec4899', transition: 'width 0.3s ease' }} />
          </div>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-tertiary)' }}>
            Total Cheers: {totalCheers}
          </span>
        </div>

        {/* PLAYER B: SELECTED ROOM OPPONENT */}
        <div className={`friendly-card-pod ${pctB >= pctA ? 'is-lead' : ''}`}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div style={{
                width: '32px',
                height: '32px',
                borderRadius: '50%',
                background: activeOpponent?.avatarColor || '#3b82f6',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '16px'
              }}>
                {activeOpponent?.avatarEmoji || '🎨'}
              </div>
              <div>
                <div style={{ fontWeight: 800, fontSize: '14px', color: '#ffffff' }}>
                  {activeOpponent?.name || 'Room Peer'}
                </div>
                <div style={{ fontSize: '11px', color: '#a855f7', fontFamily: 'var(--font-mono)' }}>
                  {activeOpponent?.role || 'Creator'}
                </div>
              </div>
            </div>

            <span style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '13px',
              fontWeight: 800,
              color: '#a855f7',
              background: 'rgba(168, 85, 247, 0.15)',
              padding: '4px 10px',
              borderRadius: '6px'
            }}>
              {cheersB} Cheers ({pctB}%)
            </span>
          </div>

          <div style={{
            width: '100%',
            aspectRatio: '16 / 10',
            borderRadius: 'var(--radius-lg)',
            overflow: 'hidden',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            background: '#000000',
            position: 'relative'
          }}>
            <img
              src={playerBCard.image}
              alt="Player B Creation"
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
            <div style={{
              position: 'absolute',
              bottom: '8px',
              right: '8px',
              padding: '4px 8px',
              borderRadius: '6px',
              background: 'rgba(0, 0, 0, 0.75)',
              fontFamily: 'var(--font-mono)',
              fontSize: '11px',
              color: '#fbbf24',
              border: '1px solid rgba(251, 191, 36, 0.3)'
            }}>
              Score: {playerBCard.aestheticScore}/100
            </div>
          </div>

          {/* Prompt Box */}
          <div style={{
            background: 'rgba(0, 0, 0, 0.35)',
            padding: '10px 14px',
            borderRadius: '8px',
            border: '1px solid rgba(255, 255, 255, 0.06)',
            fontSize: '12px',
            color: '#cbd5e1',
            lineHeight: '1.4'
          }}>
            <strong style={{ color: '#a855f7', display: 'block', fontSize: '10.5px', textTransform: 'uppercase', marginBottom: '2px' }}>
              {activeOpponent?.name}&apos;s Prompt DNA:
            </strong>
            {playerBCard.prompt}
          </div>

          {/* Cheer Buttons */}
          <div className="friendly-cheer-buttons-row">
            <button className="cheer-btn" onClick={() => handleCheer('B', '🔥')}>🔥 Hype {activeOpponent?.name?.split(' ')[0]}</button>
            <button className="cheer-btn" onClick={() => handleCheer('B', '🎉')}>🎉 Cheer</button>
            <button className="cheer-btn" onClick={() => handleCheer('B', '👏')}>👏 Applaud</button>
          </div>
        </div>
      </div>

      {/* 4. Room Peer Spectator Banter & Feed */}
      <div style={{
        background: 'rgba(15, 23, 42, 0.7)',
        borderRadius: 'var(--radius-xl)',
        padding: '16px 20px',
        border: '1px solid rgba(255, 255, 255, 0.08)',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: '#38bdf8', fontWeight: 800, textTransform: 'uppercase' }}>
            💬 Room Spectator Banter ({activeRoom?.title || activeRoom?.name})
          </span>
          <span style={{ fontSize: '11px', color: 'var(--text-tertiary)' }}>Live Peer Reactions</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ fontSize: '12.5px', color: '#e2e8f0', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ color: '#a855f7', fontWeight: 700 }}>Elena Vance:</span>
            <span>The liquid chrome reflection on Challenger&apos;s orchid is absurdly crisp!</span>
          </div>
          <div style={{ fontSize: '12.5px', color: '#e2e8f0', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ color: '#10b981', fontWeight: 700 }}>Mira Sol:</span>
            <span>{activeOpponent?.name}&apos;s biomorphic cyber lotus has that perfect bioluminescent bloom though!</span>
          </div>
        </div>
      </div>
    </div>
  </div>
);
}
