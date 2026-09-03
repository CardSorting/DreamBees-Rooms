'use client';

/**
 * DreamBees Rooms - Dedicated Live Esports Sportsbook & Current Match Wagering Hub
 * 
 * Industry Standard Hierarchical Routing Architecture:
 * - /sportsbook (Global Market Hub)
 * - /sportsbook/match/[matchId] (Canonical Direct Match Deep-Link)
 * - /sportsbook/room/[roomId] (Room-Scoped Sportsbook Lobby)
 * - /sportsbook/room/[roomId]/match/[matchId] (Full Hierarchical Route)
 */

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { useAppContext } from '../../context/AppContext';
import { ROUTES } from '../../lib/routes';
import { ROOMS } from '../../data/roomsData';
import { SoundFx } from '../soundFx';
import { BattleMatch } from '../battleRoyaleManager';

export interface SportsbookViewProps {
  initialMatchId?: string;
  initialRoomId?: string;
}

export function SportsbookView({ initialMatchId, initialRoomId }: SportsbookViewProps) {
  const { battleRoyaleManager, walletManager, eventBus } = useAppContext();
  const searchParams = useSearchParams();
  const router = useRouter();
  const arenaContainerRef = useRef<HTMLDivElement | null>(null);

  const [tick, setTick] = useState(0);
  const [stageFilter, setStageFilter] = useState<'all' | 'live' | 'quarterFinals' | 'semiFinals' | 'grandFinal'>('all');
  const [roomFilter, setRoomFilter] = useState<string>(initialRoomId || searchParams.get('room') || 'all');
  const [copiedLink, setCopiedLink] = useState(false);

  // Selected Match State: null = Screen 1 (Lobby Board), object = Screen 2 (Battle Arena)
  const [selectedMatch, setSelectedMatch] = useState<{
    roundKey: 'quarterFinals' | 'semiFinals' | 'grandFinal';
    matchIdx: number;
    matchId: string;
    roomId: string;
  } | null>(() => {
    const targetId = initialMatchId || searchParams.get('match');
    if (targetId && targetId !== 'all') {
      const found = battleRoyaleManager.getMatchByIdOrSlug?.(targetId);
      if (found) {
        return {
          roundKey: found.roundKey,
          matchIdx: found.matchIdx,
          matchId: found.match.id,
          roomId: found.match.roomId || initialRoomId || 'mainstream'
        };
      }
    }
    return null;
  });

  // 250ms high-frequency tick for live countdowns, tug-of-war, and reactor updates
  useEffect(() => {
    const interval = setInterval(() => {
      setTick(t => t + 1);
    }, 250);
    return () => clearInterval(interval);
  }, []);

  const lastEmittedRoomRef = useRef<string | null>(null);
  const mountedMatchKeyRef = useRef<string | null>(null);

  // Sync if initialMatchId or initialRoomId prop changes dynamically
  useEffect(() => {
    if (initialMatchId) {
      const found = battleRoyaleManager.getMatchByIdOrSlug?.(initialMatchId);
      if (found) {
        const targetRoom = found.match.roomId || initialRoomId || 'mainstream';
        setSelectedMatch(prev => {
          if (prev && prev.matchId === found.match.id && prev.roomId === targetRoom) {
            return prev;
          }
          return {
            roundKey: found.roundKey,
            matchIdx: found.matchIdx,
            matchId: found.match.id,
            roomId: targetRoom
          };
        });
      }
    } else {
      // If no initialMatchId (e.g. navigated back to /sportsbook or /sportsbook/room/[roomId]), return to lobby
      setSelectedMatch(null);
      mountedMatchKeyRef.current = null;
    }
  }, [initialMatchId, initialRoomId, battleRoyaleManager]);

  // Handle Browser Native Back / Forward Button Navigation (popstate)
  useEffect(() => {
    const handlePopState = () => {
      if (typeof window === 'undefined') return;
      const path = window.location.pathname;
      const matchRegex = /\/match\/([^\/]+)/;
      const roomRegex = /\/room\/([^\/]+)/;

      const mMatch = path.match(matchRegex);
      const rMatch = path.match(roomRegex);

      if (mMatch && mMatch[1]) {
        const found = battleRoyaleManager.getMatchByIdOrSlug?.(mMatch[1]);
        if (found) {
          const targetRoom = found.match.roomId || (rMatch ? rMatch[1] : 'mainstream');
          setSelectedMatch({
            roundKey: found.roundKey,
            matchIdx: found.matchIdx,
            matchId: found.match.id,
            roomId: targetRoom
          });
          return;
        }
      }

      // If URL has no match, return to lobby board
      mountedMatchKeyRef.current = null;
      setSelectedMatch(null);
      if (rMatch && rMatch[1]) {
        setRoomFilter(rMatch[1]);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [battleRoyaleManager]);

  // Synchronize automated match progressions and tab changes from battleRoyaleManager
  useEffect(() => {
    if (!battleRoyaleManager) return;

    const handleMatchStart = ({ match, roundKey, matchIdx }: { match: BattleMatch; roundKey: any; matchIdx: number }) => {
      // Defer state and history update outside of render phase to prevent router warning
      setTimeout(() => {
        setSelectedMatch(prev => {
          if (!prev) return null; // Don't auto-open match if user is browsing the lobby board
          const targetRoom = match.roomId || 'mainstream';
          return {
            roundKey,
            matchIdx,
            matchId: match.id,
            roomId: targetRoom
          };
        });

        if (typeof window !== 'undefined') {
          const targetRoom = match.roomId || 'mainstream';
          const canonicalUrl = ROUTES.sportsbookRoomMatch(targetRoom, match.id);
          window.history.replaceState(null, '', canonicalUrl);
        }
        setTick(t => t + 1);
      }, 0);
    };

    const handleTabChange = () => {
      setTimeout(() => setTick(t => t + 1), 0);
    };

    battleRoyaleManager.eventBus.on('match-start', handleMatchStart);
    battleRoyaleManager.eventBus.on('tab-change', handleTabChange);

    return () => {
      battleRoyaleManager.eventBus.off('match-start', handleMatchStart);
      battleRoyaleManager.eventBus.off('tab-change', handleTabChange);
    };
  }, [battleRoyaleManager]);

  // When a match is selected, render the Battle Arena in its entirety ONCE and synchronize room context
  useEffect(() => {
    if (!selectedMatch || !arenaContainerRef.current || !battleRoyaleManager) return;

    if (walletManager) {
      battleRoyaleManager.walletManager = walletManager;
    }

    battleRoyaleManager.activeRoundKey = selectedMatch.roundKey;
    battleRoyaleManager.activeMatchIndex = selectedMatch.matchIdx;
    battleRoyaleManager.isAudience = true;
    battleRoyaleManager.activeTab = 'clash';

    // Synchronize style room context & ambient lighting ONLY once when room changes
    if (eventBus && selectedMatch.roomId && lastEmittedRoomRef.current !== selectedMatch.roomId) {
      lastEmittedRoomRef.current = selectedMatch.roomId;
      eventBus.emit('switch-room', { roomId: selectedMatch.roomId });
    }

    // Only re-mount the arena DOM if the match key changed, preventing infinite re-render flashing
    const currentKey = `${selectedMatch.roundKey}-${selectedMatch.matchIdx}-${selectedMatch.matchId}`;
    if (mountedMatchKeyRef.current !== currentKey) {
      mountedMatchKeyRef.current = currentKey;
      battleRoyaleManager.render(arenaContainerRef.current);
    }
  }, [selectedMatch, battleRoyaleManager, walletManager, eventBus]);

  const handleSelectMatch = (roundKey: 'quarterFinals' | 'semiFinals' | 'grandFinal', matchIdx: number, match: BattleMatch) => {
    SoundFx.playPop();
    const targetRoom = match.roomId || 'mainstream';
    mountedMatchKeyRef.current = null; // force render for new match
    setSelectedMatch({
      roundKey,
      matchIdx,
      matchId: match.id,
      roomId: targetRoom
    });

    // Update URL canonically without full page reload
    if (typeof window !== 'undefined') {
      const canonicalUrl = ROUTES.sportsbookRoomMatch(targetRoom, match.id);
      window.history.pushState(null, '', canonicalUrl);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleBackToLobby = () => {
    SoundFx.playPop();
    mountedMatchKeyRef.current = null;
    setSelectedMatch(null);

    // Revert URL to room-specific lobby or general sportsbook
    if (typeof window !== 'undefined') {
      const fallbackUrl = roomFilter !== 'all' 
        ? ROUTES.sportsbookRoom(roomFilter) 
        : ROUTES.sportsbook();
      window.history.pushState(null, '', fallbackUrl);
    }
  };

  const handleCopyMatchLink = (matchId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (typeof window !== 'undefined' && navigator.clipboard) {
      const url = `${window.location.origin}${ROUTES.sportsbookMatch(matchId)}`;
      navigator.clipboard.writeText(url);
      setCopiedLink(true);
      SoundFx.playSuccess();
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const handleDeposit = () => {
    if (walletManager?.deposit) {
      walletManager.deposit(100);
      SoundFx.playSuccess();
    }
  };

  const cashBalance = walletManager?.cashBalanceUsd ?? 2700;

  // Build flattened list of matches across all bracket rounds
  const rounds: Array<'quarterFinals' | 'semiFinals' | 'grandFinal'> = ['quarterFinals', 'semiFinals', 'grandFinal'];
  const allMatchesList: Array<{
    match: BattleMatch;
    roundKey: 'quarterFinals' | 'semiFinals' | 'grandFinal';
    matchIdx: number;
    isCurrentActive: boolean;
    estimatedSecondsLeft: number;
  }> = [];

  let matchSequenceOrder = 0;
  rounds.forEach(rKey => {
    const roundMatches = battleRoyaleManager.bracket[rKey] || [];
    roundMatches.forEach((m, idx) => {
      const isCurrentActive = battleRoyaleManager.activeRoundKey === rKey && battleRoyaleManager.activeMatchIndex === idx;
      const isPast = m.status === 'completed' || m.winner !== null;
      let estimatedSecondsLeft = 0;

      if (isCurrentActive) {
        estimatedSecondsLeft = battleRoyaleManager.timeLeft;
      } else if (!isPast) {
        matchSequenceOrder++;
        estimatedSecondsLeft = battleRoyaleManager.timeLeft + (matchSequenceOrder * 8);
      }

      allMatchesList.push({
        match: m,
        roundKey: rKey,
        matchIdx: idx,
        isCurrentActive,
        estimatedSecondsLeft
      });
    });
  });

  // Filter matches based on stage and room filters
  const filteredMatches = allMatchesList.filter(item => {
    // Stage Filter
    if (stageFilter === 'live' && !(item.isCurrentActive || item.match.status === 'live')) return false;
    if (stageFilter !== 'all' && stageFilter !== 'live' && item.roundKey !== stageFilter) return false;

    // Room Filter
    if (roomFilter !== 'all' && item.match.roomId !== roomFilter) return false;

    return true;
  });

  const activeLiveCount = allMatchesList.filter(m => m.isCurrentActive || m.match.status === 'live').length;

  // Resolve room titles for clean UI labels
  const getRoomTitle = (roomId?: string) => {
    const r = ROOMS.find(room => room.id === roomId);
    return r ? r.title : '🌐 Mainstream';
  };

  // =========================================================================
  // SCREEN 2: BATTLE ARENA VIEWPORT (Mirrors Battle Arena in its entirety)
  // =========================================================================
  if (selectedMatch) {
    const activeMatch = battleRoyaleManager.bracket[selectedMatch.roundKey]?.[selectedMatch.matchIdx];
    const currentRoomTitle = getRoomTitle(selectedMatch.roomId);

    return (
      <div className="sportsbook-viewport tournament-arena-viewport" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {/* Arena Top Navigation Bar with Hierarchical Breadcrumbs */}
        <div className="sportsbook-arena-nav-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
            <button onClick={handleBackToLobby} className="sportsbook-back-lobby-btn">
              <span>←</span>
              <span>Back to Active Matches</span>
            </button>

            {/* Hierarchical Breadcrumbs */}
            <div className="sportsbook-breadcrumbs-bar">
              <span className="sportsbook-breadcrumb-link" onClick={handleBackToLobby}>
                🎰 Sportsbook
              </span>
              <span>/</span>
              <span className="sportsbook-breadcrumb-link" onClick={() => { setRoomFilter(selectedMatch.roomId); handleBackToLobby(); }}>
                {currentRoomTitle}
              </span>
              <span>/</span>
              <span className="sportsbook-breadcrumb-active">
                {activeMatch?.label || 'Match'} (#{selectedMatch.matchId.toUpperCase()})
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            {/* Direct Deep-Link Copy */}
            <button
              onClick={(e) => handleCopyMatchLink(selectedMatch.matchId, e)}
              className="cinematic-action-btn secondary"
              style={{ padding: '5px 10px', fontSize: '11px', cursor: 'pointer' }}
              title="Copy canonical deep-link to this live match"
            >
              <span>{copiedLink ? '✓ Copied!' : '🔗 Share Match'}</span>
            </button>

            {/* Live Blitz Timer Badge */}
            <span style={{
              background: 'rgba(6, 182, 212, 0.15)',
              border: '1px solid rgba(6, 182, 212, 0.35)',
              color: '#06b6d4',
              fontFamily: 'var(--font-mono)',
              fontSize: '11px',
              fontWeight: 800,
              padding: '4px 8px',
              borderRadius: 'var(--radius-sm)'
            }}>
              ⏱️ 00:0{battleRoyaleManager.timeLeft}s
            </span>

            {/* Live Credits Balance */}
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '4px 10px',
              borderRadius: 'var(--radius-md)',
              background: 'rgba(251, 191, 36, 0.1)',
              border: '1px solid rgba(251, 191, 36, 0.25)',
              color: '#fbbf24',
              fontFamily: 'var(--font-mono)',
              fontSize: '11px',
              fontWeight: 800
            }}>
              <span>🪙</span>
              <span><strong>{Math.round(cashBalance).toLocaleString()}</strong> CREDITS</span>
            </div>
          </div>
        </div>

        {/* The Battle Arena in its entirety */}
        <div ref={arenaContainerRef} style={{ display: 'block', width: '100%' }} />
      </div>
    );
  }

  // =========================================================================
  // SCREEN 1: ACTIVE MATCHES BOARD (Default Sportsbook Lobby)
  // =========================================================================
  return (
    <div className="sportsbook-viewport tournament-arena-viewport">
      <div className="sportsbook-lobby-wrapper">
        {/* 1. Header Banner */}
        <div className="sportsbook-lobby-header">
          <div className="sportsbook-lobby-top-row">
            <div className="sportsbook-lobby-title-wrap">
              <h1 className="sportsbook-lobby-title">
                <span>🎰</span>
                <span>LIVE MATCHES SPORTSBOOK</span>
                <span className="sportsbook-live-counter-pill">
                  <span className="sportsbook-pulsing-dot"></span>
                  <span>{activeLiveCount} LIVE NOW</span>
                </span>
              </h1>
              <p className="sportsbook-lobby-subtitle">
                Select an active tournament clash to join the battle arena, cast quadratic-weighted votes, and place parimutuel wagers across Style Room Universes.
              </p>
            </div>

            {/* Live Credits & Quick Deposit */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '6px 12px',
                borderRadius: 'var(--radius-md, 8px)',
                background: 'rgba(251, 191, 36, 0.12)',
                border: '1px solid rgba(251, 191, 36, 0.3)',
                color: '#fbbf24',
                fontFamily: 'var(--font-mono)',
                fontSize: '12px',
                fontWeight: 800
              }}>
                <span>🪙</span>
                <span><strong>{Math.round(cashBalance).toLocaleString()}</strong> CREDITS</span>
              </div>

              <button
                onClick={handleDeposit}
                className="cinematic-action-btn secondary"
                style={{ padding: '7px 12px', fontSize: '11.5px', cursor: 'pointer' }}
                title="Deposit +100 Credits"
              >
                <span>+100 🪙</span>
              </button>
            </div>
          </div>

          {/* Stage Filter Tabs */}
          <div className="sportsbook-filter-tabs">
            <button
              className={`sportsbook-filter-btn ${stageFilter === 'all' ? 'is-active' : ''}`}
              onClick={() => { setStageFilter('all'); SoundFx.playPop(); }}
            >
              ● All Stages ({allMatchesList.length})
            </button>
            <button
              className={`sportsbook-filter-btn ${stageFilter === 'live' ? 'is-active' : ''}`}
              onClick={() => { setStageFilter('live'); SoundFx.playPop(); }}
            >
              🔥 Live Clashes ({activeLiveCount})
            </button>
            <button
              className={`sportsbook-filter-btn ${stageFilter === 'quarterFinals' ? 'is-active' : ''}`}
              onClick={() => { setStageFilter('quarterFinals'); SoundFx.playPop(); }}
            >
              🛡️ Quarterfinals (4)
            </button>
            <button
              className={`sportsbook-filter-btn ${stageFilter === 'semiFinals' ? 'is-active' : ''}`}
              onClick={() => { setStageFilter('semiFinals'); SoundFx.playPop(); }}
            >
              ⚡ Semifinals (2)
            </button>
            <button
              className={`sportsbook-filter-btn ${stageFilter === 'grandFinal' ? 'is-active' : ''}`}
              onClick={() => { setStageFilter('grandFinal'); SoundFx.playPop(); }}
            >
              👑 Grand Final (1)
            </button>
          </div>

          {/* Style Room Universe Filter Row */}
          <div className="sportsbook-room-filter-row">
            <span className="sportsbook-room-filter-label">📍 Arena Room:</span>
            <button
              className={`sportsbook-room-filter-chip ${roomFilter === 'all' ? 'is-active' : ''}`}
              onClick={() => { setRoomFilter('all'); SoundFx.playPop(); }}
            >
              All Rooms
            </button>
            {ROOMS.map(room => (
              <button
                key={room.id}
                className={`sportsbook-room-filter-chip ${roomFilter === room.id ? 'is-active' : ''}`}
                onClick={() => { setRoomFilter(room.id); SoundFx.playPop(); }}
              >
                <span>{room.icon || '📍'}</span>
                <span>{room.title.replace(/^[^\w\s]+/, '').trim()}</span>
              </button>
            ))}
          </div>
        </div>

        {/* 2. The Array of Active & Upcoming Matches */}
        <div className="sportsbook-matches-grid">
          {filteredMatches.length === 0 ? (
            <div style={{
              gridColumn: '1 / -1',
              padding: '40px',
              textAlign: 'center',
              background: 'rgba(18, 20, 26, 0.8)',
              borderRadius: 'var(--radius-xl)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              color: 'var(--text-dimmed)',
              fontFamily: 'var(--font-mono)'
            }}>
              <span>🔍 No active matches found matching the selected stage and room filters.</span>
              <div style={{ marginTop: '12px' }}>
                <button
                  onClick={() => { setStageFilter('all'); setRoomFilter('all'); }}
                  className="sportsbook-filter-btn is-active"
                >
                  Reset All Filters
                </button>
              </div>
            </div>
          ) : (
            filteredMatches.map(({ match: m, roundKey, matchIdx, isCurrentActive, estimatedSecondsLeft }) => {
              const isCompleted = m.status === 'completed' || m.winner !== null;
              const pA = m.playerA;
              const pB = m.playerB;
              const matchRoomTitle = getRoomTitle(m.roomId);

              // Parimutuel odds calculation
              const oddsA = m.oddsA || (isCurrentActive ? (battleRoyaleManager.getParimutuelOdds ? battleRoyaleManager.getParimutuelOdds('A') : 1.85) : 1.85);
              const oddsB = m.oddsB || (isCurrentActive ? (battleRoyaleManager.getParimutuelOdds ? battleRoyaleManager.getParimutuelOdds('B') : 2.25) : 2.25);
              const totalPool = (m.poolA || 1200) + (m.poolB || 950);

              return (
                <div
                  key={m.id || `${roundKey}-${matchIdx}`}
                  className={`sportsbook-match-card ${isCurrentActive ? 'is-live' : ''}`}
                >
                  {/* Card Header: Stage Pill, Match ID & Time Left */}
                  <div className="match-card-top-bar">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span className="sportsbook-match-id-badge">
                        #{m.id.toUpperCase()}
                      </span>
                      <span className="match-card-label">
                        <span>{isCurrentActive ? '⚔️' : (isCompleted ? '👑' : '🛡️')}</span>
                        <span>{m.label}</span>
                      </span>
                    </div>

                    {/* Real-time Time Left Badge */}
                    {isCurrentActive ? (
                      <span className="match-timer-badge live">
                        <span className="sportsbook-pulsing-dot" style={{ width: '6px', height: '6px' }}></span>
                        <span>● LIVE • 00:0{estimatedSecondsLeft}s LEFT</span>
                      </span>
                    ) : (isCompleted ? (
                      <span className="match-timer-badge completed">
                        <span>✓ COMPLETED</span>
                      </span>
                    ) : (
                      <span className="match-timer-badge upcoming">
                        <span>⏳ Starts in 00:{estimatedSecondsLeft < 10 ? `0${estimatedSecondsLeft}` : estimatedSecondsLeft}s</span>
                      </span>
                    ))}
                  </div>

                  {/* Room Universe Identifier Badge */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span 
                      className="sportsbook-card-room-badge"
                      onClick={() => { setRoomFilter(m.roomId || 'mainstream'); SoundFx.playPop(); }}
                      title={`Filter by ${matchRoomTitle}`}
                    >
                      <span>📍</span>
                      <span>Room: {matchRoomTitle}</span>
                    </span>

                    <button
                      onClick={(e) => handleCopyMatchLink(m.id, e)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--text-dimmed)',
                        fontSize: '11px',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                      title="Copy direct match URL"
                    >
                      <span>🔗</span>
                      <span>Link</span>
                    </button>
                  </div>

                  {/* Contenders Row */}
                  {pA && pB ? (
                    <div className="match-contenders-row">
                      {/* Player A */}
                      <div className="match-contender-box side-a">
                        <div className="match-contender-thumb">
                          <img src={pA.card.image} alt={pA.name} />
                        </div>
                        <div className="match-contender-details">
                          <span className="match-contender-name">{pA.name}</span>
                          <span className="match-contender-meta">{pA.role}</span>
                          <span className="match-odds-pill side-a">🎯 {oddsA}x</span>
                        </div>
                      </div>

                      {/* VS */}
                      <div className="match-vs-divider">
                        <div className="match-vs-circle">VS</div>
                      </div>

                      {/* Player B */}
                      <div className="match-contender-box side-b">
                        <div className="match-contender-thumb">
                          <img src={pB.card.image} alt={pB.name} />
                        </div>
                        <div className="match-contender-details">
                          <span className="match-contender-name">{pB.name}</span>
                          <span className="match-contender-meta">{pB.role}</span>
                          <span className="match-odds-pill side-b">🎯 {oddsB}x</span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div style={{ padding: '20px', textAlign: 'center', color: 'var(--text-dimmed)', fontSize: '11.5px', fontFamily: 'var(--font-mono)' }}>
                      ⏳ Awaiting qualifiers from previous round...
                    </div>
                  )}

                  {/* Pool Volume & Anti-Whale Safeguard Info */}
                  <div className="match-card-footer">
                    <span className="match-pool-stat">
                      <span>🪙</span>
                      <span>{(totalPool * 6).toLocaleString()} Credits Pool</span>
                    </span>
                    <span className="match-shield-indicator">
                      🛡️ Anti-Whale Quadratic (3×√W)
                    </span>
                  </div>

                  {/* Join / Bet Button with Canonical ID */}
                  <button
                    onClick={() => handleSelectMatch(roundKey, matchIdx, m)}
                    className={`join-match-bet-btn ${isCompleted ? 'completed' : ''}`}
                  >
                    {isCompleted ? (
                      <>
                        <span>👁️</span>
                        <span>VIEW RECAP (#{m.id.toUpperCase()}) ➔</span>
                      </>
                    ) : (
                      <>
                        <span>🎯</span>
                        <span>{isCurrentActive ? `JOIN LIVE CLASH (MATCH #${m.id.toUpperCase()}) ➔` : `BET ON CLASH (MATCH #${m.id.toUpperCase()}) ➔`}</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
