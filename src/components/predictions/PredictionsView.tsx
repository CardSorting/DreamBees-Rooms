'use client';

/**
 * DreamBees Rooms - Arena Predictions Market View (Compliant Prediction Market Model)
 * Real-time audience predictions on live competitive prompt battle clashes.
 * 
 * Screen 1: Array of active & upcoming tournament clashes with countdown timers,
 * parimutuel odds, and quadratic crowd influence safeguards.
 * 
 * Screen 2: Dedicated Clash Arena in its entirety with compressed cards,
 * dynamic room ambient lighting, prediction slip, and real-time chat.
 */

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { useAppContext } from '../../context/AppContext';
import { ROUTES } from '../../lib/routes';
import { ROOMS } from '../../data/roomsData';
import { SoundFx } from '../soundFx';
import { BattleMatch } from '../battleRoyaleManager';

export interface PredictionsViewProps {
  initialMatchId?: string;
  initialRoomId?: string;
}

export function PredictionsView({ initialMatchId, initialRoomId }: PredictionsViewProps) {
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
      // If no initialMatchId (e.g. navigated back to /predictions or /predictions/room/[roomId]), return to lobby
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
          const canonicalUrl = ROUTES.predictionsRoomMatch(targetRoom, match.id);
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
      const canonicalUrl = ROUTES.predictionsRoomMatch(targetRoom, match.id);
      window.history.pushState(null, '', canonicalUrl);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleBackToLobby = () => {
    SoundFx.playPop();
    mountedMatchKeyRef.current = null;
    setSelectedMatch(null);

    // Revert URL to room-specific lobby or general predictions
    if (typeof window !== 'undefined') {
      const fallbackUrl = roomFilter !== 'all' 
        ? ROUTES.predictionsRoom(roomFilter) 
        : ROUTES.predictions();
      window.history.pushState(null, '', fallbackUrl);
    }
  };

  const handleCopyMatchLink = (matchId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (typeof window !== 'undefined' && navigator.clipboard) {
      const url = `${window.location.origin}${ROUTES.predictionsMatch(matchId)}`;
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

  const formatClock = (seconds: number): string => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // Build flattened list of matches across all bracket rounds
  const rounds: Array<'quarterFinals' | 'semiFinals' | 'grandFinal'> = ['quarterFinals', 'semiFinals', 'grandFinal'];
  const allMatchesList: Array<{
    match: BattleMatch;
    roundKey: 'quarterFinals' | 'semiFinals' | 'grandFinal';
    matchIdx: number;
    isCurrentActive: boolean;
    estimatedSecondsLeft: number;
  }> = [];

  rounds.forEach(rk => {
    const list = battleRoyaleManager.bracket[rk] || [];
    list.forEach((m, idx) => {
      const isCurrentActive = battleRoyaleManager.activeRoundKey === rk &&
        battleRoyaleManager.activeMatchIndex === idx &&
        !battleRoyaleManager.bracket.champion;

      let estTime = 0;
      if (isCurrentActive) {
        estTime = battleRoyaleManager.timeLeft;
      } else if (m.status === 'completed' || m.winner) {
        estTime = 0;
      } else {
        estTime = rk === 'quarterFinals' ? (idx * 60 + 30) : (rk === 'semiFinals' ? 120 + idx * 45 : 180);
      }

      allMatchesList.push({
        match: m,
        roundKey: rk,
        matchIdx: idx,
        isCurrentActive,
        estimatedSecondsLeft: estTime
      });
    });
  });

  // Filter by stage
  const filteredMatches = allMatchesList.filter(item => {
    if (stageFilter === 'live' && !item.isCurrentActive) return false;
    if (stageFilter !== 'all' && stageFilter !== 'live' && item.roundKey !== stageFilter) return false;
    if (roomFilter !== 'all' && item.match.roomId !== roomFilter) return false;
    return true;
  });

  const liveMatchesCount = allMatchesList.filter(m => m.isCurrentActive).length;

  const getRoomTitle = (roomId?: string): string => {
    const found = ROOMS.find(r => r.id === roomId);
    return found ? found.title : 'Global Arena';
  };

  // --------------------------------------------------------------------------
  // SCREEN 2: BATTLE ARENA (Active Clash / Live Quadratic Predictions)
  // --------------------------------------------------------------------------
  if (selectedMatch) {
    const activeMatch = battleRoyaleManager.bracket[selectedMatch.roundKey]?.[selectedMatch.matchIdx];
    const currentRoomTitle = getRoomTitle(selectedMatch.roomId);

    return (
      <div className="sportsbook-viewport predictions-viewport tournament-arena-viewport" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {/* Arena Top Bar with Canonical Breadcrumbs & Room Identity */}
        <div className="sportsbook-arena-nav-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
            <button onClick={handleBackToLobby} className="sportsbook-back-lobby-btn">
              <span>←</span>
              <span>Back to Active Matches</span>
            </button>

            {/* Hierarchical Breadcrumbs */}
            <div className="sportsbook-breadcrumbs-bar">
              <span className="sportsbook-breadcrumb-link" onClick={handleBackToLobby}>
                🔮 Predictions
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

            {/* Live Shot Clock Badge (Judge Controlled) */}
            <span style={{
              background: 'rgba(251, 191, 36, 0.12)',
              border: '1px solid rgba(251, 191, 36, 0.35)',
              color: '#fde68a',
              fontFamily: 'var(--font-mono)',
              fontSize: '11px',
              fontWeight: 800,
              padding: '4px 10px',
              borderRadius: 'var(--radius-md)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px'
            }}>
              <span>⚖️</span>
              <span>{battleRoyaleManager?.formatTimer ? battleRoyaleManager.formatTimer(battleRoyaleManager.timeLeft) : `${battleRoyaleManager.timeLeft}s`} (Max 3m)</span>
            </span>

            {/* Style Room Universe Tag */}
            <span className="sportsbook-card-room-badge" style={{ cursor: 'default' }}>
              <span>📍</span>
              <span>{currentRoomTitle}</span>
            </span>

            {/* Available Credits */}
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

            {/* Available SOL */}
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '4px 10px',
              borderRadius: 'var(--radius-md)',
              background: 'rgba(153, 69, 255, 0.12)',
              border: '1px solid rgba(153, 69, 255, 0.3)',
              color: '#c084fc',
              fontFamily: 'var(--font-mono)',
              fontSize: '11px',
              fontWeight: 800
            }}>
              <span>🟣</span>
              <span><strong>{walletManager ? walletManager.getSolBalance() : 14.85}</strong> SOL</span>
            </div>
          </div>
        </div>

        {/* Main Mounted Battle Royale Arena Container */}
        <div ref={arenaContainerRef} style={{ display: 'block', width: '100%' }} />
      </div>
    );
  }

  // --------------------------------------------------------------------------
  // SCREEN 1: LOBBY BOARD (The Array of Active Matches & Time Left)
  // --------------------------------------------------------------------------
  return (
    <div className="sportsbook-viewport predictions-viewport tournament-arena-viewport">
      <div className="sportsbook-lobby-wrapper">
        {/* 1. Header Banner with Live Stats & Liquidity */}
        <div className="sportsbook-lobby-header">
          <div className="sportsbook-lobby-top-row">
            <div className="sportsbook-lobby-title-wrap">
              <h1 className="sportsbook-lobby-title">
                <span>🔮</span>
                <span>Arena Predictions Market</span>
              </h1>
              <p className="sportsbook-lobby-subtitle">
                Real-Time Quadratic Predictions • Parimutuel Odds • Live Clash Outcome Pools
              </p>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              {/* Active Clash Pill */}
              <div className="sportsbook-live-counter-pill">
                <span className="sportsbook-pulsing-dot" />
                <span>{liveMatchesCount} MATCH LIVE NOW</span>
              </div>

              {/* Wallet Credits Balance */}
              <div className="sportsbook-wallet-balance-box">
                <span>🪙</span>
                <span>{Math.round(cashBalance).toLocaleString()} CREDITS</span>
                <button
                  onClick={handleDeposit}
                  className="cinematic-action-btn primary"
                  style={{ padding: '4px 8px', fontSize: '10px' }}
                  title="Claim free test credits"
                >
                  +100
                </button>
              </div>

              {/* Solana SOL Devnet Balance */}
              <div className="sportsbook-wallet-balance-box" style={{ borderColor: 'rgba(153, 69, 255, 0.3)', background: 'rgba(153, 69, 255, 0.08)' }}>
                <span>🟣</span>
                <span style={{ color: '#c084fc' }}>{walletManager ? walletManager.getSolBalance() : 14.85} SOL</span>
              </div>
            </div>
          </div>

          {/* Filter Stage Tabs (All, Live, Quarters, Semis, Grand Final) */}
          <div className="sportsbook-filter-tabs">
            <button
              className={`sportsbook-filter-btn ${stageFilter === 'all' ? 'is-active' : ''}`}
              onClick={() => { setStageFilter('all'); SoundFx.playPop(); }}
            >
              All Matches ({allMatchesList.length})
            </button>
            <button
              className={`sportsbook-filter-btn ${stageFilter === 'live' ? 'is-active' : ''}`}
              onClick={() => { setStageFilter('live'); SoundFx.playPop(); }}
            >
              ● Live Now ({liveMatchesCount})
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
              const totalPool = (m.poolA + m.poolB) || 400;
              const oddsA = m.poolA > 0 ? (totalPool / m.poolA).toFixed(2) : '1.85';
              const oddsB = m.poolB > 0 ? (totalPool / m.poolB).toFixed(2) : '2.10';

              return (
                <div
                  key={m.id}
                  className={`sportsbook-match-card ${isCurrentActive ? 'is-live' : ''} ${isCompleted ? 'is-completed' : ''}`}
                  onClick={() => handleSelectMatch(roundKey, matchIdx, m)}
                >
                  {/* Card Header with Unique Match ID & Host Style Room */}
                  <div className="match-card-top">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span className="sportsbook-match-id-badge">
                        #{m.id.toUpperCase()}
                      </span>
                      <span className="match-card-label">{m.label}</span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {/* Style Room Badge */}
                      <span className="sportsbook-card-room-badge" title={`Hosted in ${matchRoomTitle}`}>
                        <span>📍</span>
                        <span>{matchRoomTitle}</span>
                      </span>

                      {/* Time Left Badge */}
                      {isCompleted ? (
                        <span className="match-card-time-chip completed">✓ RESOLVED • VERIFIED MANIFEST</span>
                      ) : isCurrentActive ? (
                        <span className="match-card-time-chip live">
                          <span className="pulsing-live-dot">●</span>
                          <span>LIVE • {formatClock(estimatedSecondsLeft)} (Max 3m)</span>
                        </span>
                      ) : (
                        <span className="match-card-time-chip upcoming">
                          <span>⏳ IN ~{formatClock(estimatedSecondsLeft)}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Contenders Face-Off Display */}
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
                      <span>{(totalPool * 6).toLocaleString()} Credits</span>
                      <span style={{ color: '#c084fc', marginLeft: '6px' }}>• 🟣 {(totalPool / 25).toFixed(1)} SOL</span>
                    </span>
                    <span className="match-shield-indicator">
                      🛡️ Anti-Whale Quadratic (3×√W)
                    </span>
                  </div>

                  {/* Join / Predict Button with Canonical ID */}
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
                        <span>{isCurrentActive ? `JOIN LIVE CLASH (MATCH #${m.id.toUpperCase()}) ➔` : `PREDICT CLASH (MATCH #${m.id.toUpperCase()}) ➔`}</span>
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

// Backwards compatibility alias export
export { PredictionsView as SportsbookView };
