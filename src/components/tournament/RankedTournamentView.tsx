'use client';

/**
 * DreamBees Rooms - Ranked Tournament Match Arena View (Paid Credits)
 * Wraps BattleRoyaleManager with traditional game navigation,
 * hierarchical match & room routing, dynamic room ambient synchronization,
 * and seamless deep-links for competitive esports.
 */

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useAppContext } from '../../context/AppContext';
import { ROUTES } from '../../lib/routes';
import { ROOMS } from '../../data/roomsData';
import { SoundFx } from '../soundFx';
import { BattleMatch } from '../battleRoyaleManager';

export interface RankedTournamentViewProps {
  initialTab?: string;
  initialMatchId?: string;
  initialRoomId?: string;
}

export function RankedTournamentView({ initialTab, initialMatchId, initialRoomId }: RankedTournamentViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchParams = useSearchParams();
  const { battleRoyaleManager, walletManager, eventBus } = useAppContext();

  const matchParam = initialMatchId || searchParams.get('match');
  const roomParam = initialRoomId || searchParams.get('room');
  const activeTab = initialTab || searchParams.get('tab') || 'clash';
  const roleParam = searchParams.get('role');

  // Determine if viewing as Audience or Challenger
  const [isAudience] = useState<boolean>(() => {
    if (roleParam === 'challenger') return false;
    if (roleParam === 'audience' || roleParam === 'spectator') return true;
    if (initialTab === 'bracket' || initialTab === 'standings') return true;
    return false; // Default: Challenger mode!
  });

  const [copied, setCopied] = useState(false);
  const [currentTab, setCurrentTab] = useState<string>(activeTab);
  const [, setTick] = useState(0);

  // Sync state if URL tab prop changes
  useEffect(() => {
    setCurrentTab(activeTab);
  }, [activeTab]);

  const lastEmittedRoomRef = useRef<string | null>(null);

  // Resolve initial match and target room upon entering
  useEffect(() => {
    if (!battleRoyaleManager) return;

    if (matchParam) {
      const found = battleRoyaleManager.getMatchByIdOrSlug?.(matchParam);
      if (found) {
        battleRoyaleManager.activeRoundKey = found.roundKey;
        battleRoyaleManager.activeMatchIndex = found.matchIdx;
        const targetRoom = found.match.roomId || roomParam || 'mainstream';
        if (eventBus && lastEmittedRoomRef.current !== targetRoom) {
          lastEmittedRoomRef.current = targetRoom;
          eventBus.emit('switch-room', { roomId: targetRoom });
        }
      }
    } else if (roomParam && eventBus && lastEmittedRoomRef.current !== roomParam) {
      lastEmittedRoomRef.current = roomParam;
      eventBus.emit('switch-room', { roomId: roomParam });
    }
  }, [matchParam, roomParam, battleRoyaleManager, eventBus]);

  // Listen to automated screen transitions from the battleRoyaleManager loop
  useEffect(() => {
    if (!battleRoyaleManager) return;

    const handleTabChange = ({ tab }: { tab: string }) => {
      setTimeout(() => {
        setCurrentTab(tab);
        const curMatch = battleRoyaleManager.getCurrentMatch();
        const targetRoom = curMatch?.roomId || 'mainstream';
        const url = curMatch 
          ? ROUTES.tournamentRankedRoomMatch(targetRoom, curMatch.id, isAudience ? { role: 'audience', tab } : { role: 'challenger', tab })
          : ROUTES.tournamentRanked(tab as any, isAudience ? { role: 'audience' } : { role: 'challenger' });
        if (typeof window !== 'undefined') {
          window.history.replaceState(null, '', url);
        }
        setTick(t => t + 1);
      }, 0);
    };

    const handleMatchStart = ({ match }: { match: BattleMatch }) => {
      setTimeout(() => {
        const targetRoom = match.roomId || 'mainstream';
        if (eventBus && lastEmittedRoomRef.current !== targetRoom) {
          lastEmittedRoomRef.current = targetRoom;
          eventBus.emit('switch-room', { roomId: targetRoom });
        }
        const url = ROUTES.tournamentRankedRoomMatch(targetRoom, match.id, isAudience ? { role: 'audience' } : { role: 'challenger' });
        if (typeof window !== 'undefined') {
          window.history.replaceState(null, '', url);
        }
        setTick(t => t + 1);
      }, 0);
    };

    battleRoyaleManager.eventBus.on('tab-change', handleTabChange);
    battleRoyaleManager.eventBus.on('match-start', handleMatchStart);

    return () => {
      battleRoyaleManager.eventBus.off('tab-change', handleTabChange);
      battleRoyaleManager.eventBus.off('match-start', handleMatchStart);
    };
  }, [battleRoyaleManager, isAudience, eventBus]);

  const handleShareMatch = () => {
    if (typeof window !== 'undefined' && navigator.clipboard) {
      const curMatch = battleRoyaleManager.getCurrentMatch();
      const url = curMatch 
        ? `${window.location.origin}${ROUTES.tournamentRankedMatch(curMatch.id)}`
        : window.location.href;
      navigator.clipboard.writeText(url);
      setCopied(true);
      SoundFx.playSuccess();

      const toast = document.querySelector('#multiplayer-toast-container');
      if (toast) {
        const item = document.createElement('div');
        item.className = 'collab-toast active';
        item.innerHTML = `<span>🔗</span> Match Link Copied to Clipboard!`;
        toast.appendChild(item);
        setTimeout(() => item.remove(), 2500);
      }

      setTimeout(() => setCopied(false), 2000);
    }
  };

  // Isolate tournament cleanup to true component unmount ONLY
  useEffect(() => {
    return () => {
      battleRoyaleManager?.cleanup();
    };
  }, [battleRoyaleManager]);

  // Tab updates without destroying tournament intervals
  useEffect(() => {
    if (!containerRef.current || !battleRoyaleManager) return;

    if (walletManager) {
      battleRoyaleManager.walletManager = walletManager;
    }

    battleRoyaleManager.activeTab = currentTab;
    battleRoyaleManager.isAudience = isAudience;

    battleRoyaleManager.render(containerRef.current);
  }, [battleRoyaleManager, walletManager, currentTab, isAudience]);

  const currentMatch = battleRoyaleManager.getCurrentMatch();
  const currentRoom = ROOMS.find(r => r.id === currentMatch?.roomId) || ROOMS[0];

  return (
    <div className="tournament-arena-viewport" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {/* Clean Tournament Arena Top Bar with Canonical Breadcrumbs & Room Identity */}
      <div style={{
        maxWidth: '1680px',
        margin: '0 auto',
        width: '100%',
        padding: '8px 24px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '10px',
        boxSizing: 'border-box'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <Link
            href={ROUTES.tournament()}
            className="back-to-hub-btn"
            style={{
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              color: 'var(--text-secondary)',
              fontSize: '12px',
              fontWeight: 700
            }}
          >
            <span>✕</span> Exit Tournament
          </Link>

          {/* Canonical Breadcrumbs */}
          <div className="sportsbook-breadcrumbs-bar" style={{ fontSize: '11px' }}>
            <Link href={ROUTES.tournament()} className="sportsbook-breadcrumb-link">
              🏆 Tournaments
            </Link>
            <span>/</span>
            <Link href={ROUTES.tournamentRankedRoom(currentRoom.id)} className="sportsbook-breadcrumb-link">
              {currentRoom.title}
            </Link>
            <span>/</span>
            <span className="sportsbook-breadcrumb-active">
              {currentMatch?.label || 'Duel Clash'} (#{currentMatch?.id.toUpperCase() || 'QF-1'})
            </span>
          </div>

          {/* Unique Match ID Pill */}
          {currentMatch && (
            <span className="sportsbook-match-id-badge" style={{ fontSize: '10px' }}>
              #{currentMatch.id.toUpperCase()}
            </span>
          )}

          {/* Room Badge Pill */}
          <span className="sportsbook-card-room-badge" style={{ cursor: 'default' }}>
            <span>📍</span>
            <span>{currentRoom.title}</span>
          </span>

          {/* Judge Authoritative Shot Clock Pill */}
          <span style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            padding: '3px 9px',
            borderRadius: 'var(--radius-full)',
            background: 'rgba(251, 191, 36, 0.12)',
            border: '1px solid rgba(251, 191, 36, 0.35)',
            color: '#fde68a',
            fontSize: '10.5px',
            fontWeight: 800,
            fontFamily: 'var(--font-mono)'
          }}>
            <span>⚖️</span>
            <span>Max 3m • Judge Controlled</span>
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {/* Quick Share Match Deep-Link */}
          <button
            onClick={handleShareMatch}
            className="cinematic-action-btn secondary"
            style={{ padding: '6px 12px', fontSize: '11px', cursor: 'pointer' }}
            title="Copy direct link to this match"
          >
            <span>{copied ? '✓ Copied!' : '🔗 Share Match'}</span>
          </button>

          {/* Cross-Link to Predictions Market for Audience */}
          {isAudience && currentMatch && (
            <Link
              href={ROUTES.predictionsRoomMatch(currentMatch.roomId || 'mainstream', currentMatch.id)}
              className="cinematic-action-btn primary"
              style={{ padding: '6px 12px', fontSize: '11px', textDecoration: 'none' }}
              title="Open dedicated arena predictions console for this match"
            >
              <span>🔮 Predictions</span>
            </Link>
          )}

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
            <span><strong>{walletManager ? Math.round(walletManager.getWalletState().cashBalanceUsd).toLocaleString() : '2,700'}</strong> CREDITS</span>
          </div>
        </div>
      </div>

      {/* Main Battle Royale Viewport */}
      <div ref={containerRef} style={{ display: 'block', width: '100%' }} />
    </div>
  );
}
