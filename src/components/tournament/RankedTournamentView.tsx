'use client';

/**
 * DreamBees Rooms - Ranked Tournament Match Arena View (Paid Credits)
 * Wraps BattleRoyaleManager with traditional game navigation,
 * "Back to Hub" portal, 100 Credits Paid Entry Status, and active tabs.
 * 
 * Audience vs Challenger visibility:
 * Subtabs ([⚔️ Live Clash], [🛡️ Bracket Tree], [👑 Standings]) are ONLY visible to the audience,
 * while challengers are locked into their match arena.
 */

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { useAppContext } from '../../context/AppContext';
import { ROUTES } from '../../lib/routes';
import { SoundFx } from '../soundFx';

export interface RankedTournamentViewProps {
  initialTab?: string;
}

export function RankedTournamentView({ initialTab }: RankedTournamentViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchParams = useSearchParams();
  const router = useRouter();
  const { battleRoyaleManager, walletManager } = useAppContext();

  const activeTab = initialTab || searchParams.get('tab') || 'clash';
  const speed = searchParams.get('speed') || 'blitz';
  const roleParam = searchParams.get('role');

  // Determine if viewing as Audience or Challenger
  const [isAudience, setIsAudience] = useState<boolean>(() => {
    if (roleParam === 'challenger') return false;
    if (roleParam === 'audience' || roleParam === 'spectator') return true;
    if (initialTab === 'bracket' || initialTab === 'standings') return true;
    return false; // Default: Challenger mode!
  });

  const [copied, setCopied] = useState(false);
  const [currentTab, setCurrentTab] = useState<string>(activeTab);

  // Sync state if URL prop changes
  useEffect(() => {
    setCurrentTab(activeTab);
  }, [activeTab]);

  // Listen to automated screen transitions from the battleRoyaleManager loop!
  useEffect(() => {
    if (!battleRoyaleManager) return;
    const handleTabChange = ({ tab }: { tab: string }) => {
      setCurrentTab(tab);
      window.history.replaceState(null, '', ROUTES.tournamentRanked(tab as any, isAudience ? { role: 'audience' } : { role: 'challenger' }));
    };
    battleRoyaleManager.eventBus.on('tab-change', handleTabChange);
    return () => {
      battleRoyaleManager.eventBus.off('tab-change', handleTabChange);
    };
  }, [battleRoyaleManager, isAudience]);

  const handleSwitchTab = (tab: string, e: React.MouseEvent) => {
    e.preventDefault();
    setCurrentTab(tab);
    if (battleRoyaleManager) {
      battleRoyaleManager.activeTab = tab;
      if (containerRef.current) {
        battleRoyaleManager.render(containerRef.current);
      }
    }
    window.history.replaceState(null, '', ROUTES.tournamentRanked(tab as any, isAudience ? { role: 'audience' } : { role: 'challenger' }));
    SoundFx.playPop();
  };

  const handleShareArena = () => {
    if (typeof window !== 'undefined' && navigator.clipboard) {
      const url = window.location.href;
      navigator.clipboard.writeText(url);
      setCopied(true);
      SoundFx.playSuccess();

      const toast = document.querySelector('#multiplayer-toast-container');
      if (toast) {
        const item = document.createElement('div');
        item.className = 'collab-toast active';
        item.innerHTML = `<span>🔗</span> Arena Link Copied to Clipboard!`;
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

  // Tab and speed updates without destroying tournament intervals
  useEffect(() => {
    if (!containerRef.current || !battleRoyaleManager) return;

    if (walletManager) {
      battleRoyaleManager.walletManager = walletManager;
    }

    battleRoyaleManager.activeTab = currentTab;
    if (speed) {
      battleRoyaleManager.roundSpeed = speed;
    }

    battleRoyaleManager.render(containerRef.current);
  }, [battleRoyaleManager, walletManager, currentTab, speed]);

  return (
    <div className="tournament-arena-viewport" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {/* Ranked Mode Header Strip */}
      <div style={{
        maxWidth: '1680px',
        margin: '0 auto',
        width: '100%',
        padding: '10px 24px 0 24px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '12px',
        boxSizing: 'border-box'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <Link href={ROUTES.tournament()} className="back-to-hub-btn">
            <span>←</span> Back to Tournament Hub
          </Link>
          <span style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '11px',
            fontWeight: 800,
            padding: '4px 10px',
            borderRadius: '6px',
            background: 'rgba(239, 68, 68, 0.18)',
            border: '1px solid rgba(239, 68, 68, 0.4)',
            color: '#f87171',
            textTransform: 'uppercase',
            letterSpacing: '0.06em'
          }}>
            ⚔️ Ranked Pro Match
          </span>

          {/* Subtabs for All Roles: [⚔️ Live Clash], [🛡️ Bracket Tree], [👑 Match Standings], [🏆 Global Ladder], [📊 Career & VODs] */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            background: 'rgba(0, 0, 0, 0.45)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: 'var(--radius-lg)',
            padding: '3px',
            gap: '3px',
            flexWrap: 'wrap'
          }}>
            <Link
              href={ROUTES.tournamentRanked('clash', isAudience ? { role: 'audience' } : { role: 'challenger' })}
              onClick={(e) => handleSwitchTab('clash', e)}
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '12px',
                fontWeight: 700,
                padding: '5px 12px',
                borderRadius: '6px',
                background: currentTab === 'clash' ? 'linear-gradient(135deg, rgba(239, 68, 68, 0.3), rgba(245, 158, 11, 0.3))' : 'transparent',
                border: currentTab === 'clash' ? '1px solid rgba(239, 68, 68, 0.5)' : '1px solid transparent',
                color: currentTab === 'clash' ? '#ffffff' : 'var(--text-secondary)',
                textDecoration: 'none',
                cursor: 'pointer',
                transition: 'all 0.2s ease'
              }}
            >
              ⚔️ Live Clash
            </Link>
            <Link
              href={ROUTES.tournamentRanked('bracket', isAudience ? { role: 'audience' } : { role: 'challenger' })}
              onClick={(e) => handleSwitchTab('bracket', e)}
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '12px',
                fontWeight: 700,
                padding: '5px 12px',
                borderRadius: '6px',
                background: currentTab === 'bracket' ? 'linear-gradient(135deg, rgba(239, 68, 68, 0.3), rgba(245, 158, 11, 0.3))' : 'transparent',
                border: currentTab === 'bracket' ? '1px solid rgba(239, 68, 68, 0.5)' : '1px solid transparent',
                color: currentTab === 'bracket' ? '#ffffff' : 'var(--text-secondary)',
                textDecoration: 'none',
                cursor: 'pointer',
                transition: 'all 0.2s ease'
              }}
            >
              🛡️ Bracket Tree
            </Link>
            <Link
              href={ROUTES.tournamentRanked('standings', isAudience ? { role: 'audience' } : { role: 'challenger' })}
              onClick={(e) => handleSwitchTab('standings', e)}
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '12px',
                fontWeight: 700,
                padding: '5px 12px',
                borderRadius: '6px',
                background: currentTab === 'standings' ? 'linear-gradient(135deg, rgba(239, 68, 68, 0.3), rgba(245, 158, 11, 0.3))' : 'transparent',
                border: currentTab === 'standings' ? '1px solid rgba(239, 68, 68, 0.5)' : '1px solid transparent',
                color: currentTab === 'standings' ? '#ffffff' : 'var(--text-secondary)',
                textDecoration: 'none',
                cursor: 'pointer',
                transition: 'all 0.2s ease'
              }}
            >
              👑 Match Standings
            </Link>
            <Link
              href={ROUTES.tournamentRanked('leaderboard', isAudience ? { role: 'audience' } : { role: 'challenger' })}
              onClick={(e) => handleSwitchTab('leaderboard', e)}
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '12px',
                fontWeight: 700,
                padding: '5px 12px',
                borderRadius: '6px',
                background: currentTab === 'leaderboard' ? 'linear-gradient(135deg, rgba(239, 68, 68, 0.3), rgba(245, 158, 11, 0.3))' : 'transparent',
                border: currentTab === 'leaderboard' ? '1px solid rgba(239, 68, 68, 0.5)' : '1px solid transparent',
                color: currentTab === 'leaderboard' ? '#ffffff' : 'var(--text-secondary)',
                textDecoration: 'none',
                cursor: 'pointer',
                transition: 'all 0.2s ease'
              }}
            >
              🏆 Global Ladder
            </Link>
            <Link
              href={ROUTES.tournamentRanked('career', isAudience ? { role: 'audience' } : { role: 'challenger' })}
              onClick={(e) => handleSwitchTab('career', e)}
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '12px',
                fontWeight: 700,
                padding: '5px 12px',
                borderRadius: '6px',
                background: currentTab === 'career' ? 'linear-gradient(135deg, rgba(239, 68, 68, 0.3), rgba(245, 158, 11, 0.3))' : 'transparent',
                border: currentTab === 'career' ? '1px solid rgba(239, 68, 68, 0.5)' : '1px solid transparent',
                color: currentTab === 'career' ? '#ffffff' : 'var(--text-secondary)',
                textDecoration: 'none',
                cursor: 'pointer',
                transition: 'all 0.2s ease'
              }}
            >
              📊 Career & VODs
            </Link>
          </div>

          {/* Competitor / Spectator Badge & Quick Mode Switcher */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {isAudience ? (
              <span style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '10.5px',
                fontWeight: 800,
                padding: '3px 8px',
                borderRadius: '4px',
                background: 'rgba(56, 189, 248, 0.15)',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                color: '#38bdf8',
                textTransform: 'uppercase'
              }}>
                👁️ Spectator View
              </span>
            ) : (
              <span style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '10.5px',
                fontWeight: 800,
                padding: '3px 8px',
                borderRadius: '4px',
                background: 'rgba(245, 158, 11, 0.15)',
                border: '1px solid rgba(251, 191, 36, 0.4)',
                color: '#fbbf24'
              }}>
                🎮 Competitor: LeadDesigner (#1)
              </span>
            )}

            <button
              type="button"
              onClick={() => {
                const nextAudience = !isAudience;
                setIsAudience(nextAudience);
                router.push(ROUTES.tournamentRanked(activeTab as any, { role: nextAudience ? 'audience' : 'challenger' }));
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '4px 8px',
                borderRadius: '6px',
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                color: 'var(--text-secondary)',
                fontSize: '11px',
                fontWeight: 700,
                cursor: 'pointer'
              }}
              title={isAudience ? "Switch back to Challenger Player Mode" : "Switch to Audience Spectator View"}
            >
              <span>{isAudience ? '⚔️' : '👁️'}</span>
              <span>{isAudience ? 'Play as Challenger' : 'Spectate'}</span>
            </button>
          </div>
        </div>

        {/* Right side controls: Credits Pill, Fast-Forward, Share Arena */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          {/* Live Credits Balance Pill */}
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '5px 12px',
            borderRadius: 'var(--radius-lg)',
            background: 'rgba(251, 191, 36, 0.1)',
            border: '1px solid rgba(251, 191, 36, 0.3)',
            color: '#fbbf24',
            fontFamily: 'var(--font-mono)',
            fontSize: '11.5px',
            fontWeight: 800
          }}>
            <span>🪙</span>
            <span><strong>{walletManager ? Math.round(walletManager.getWalletState().cashBalanceUsd).toLocaleString() : '2,450'}</strong> CREDITS</span>
          </div>

          <button
            type="button"
            onClick={() => battleRoyaleManager?.fastForwardCurrentMatch()}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '6px 12px',
              borderRadius: 'var(--radius-lg)',
              background: 'rgba(245, 158, 11, 0.15)',
              border: '1px solid rgba(245, 158, 11, 0.4)',
              color: '#fbbf24',
              fontFamily: 'var(--font-mono)',
              fontSize: '11px',
              fontWeight: 800,
              cursor: 'pointer',
              transition: 'all 0.2s ease'
            }}
            title="Fast-Forward to Match Result"
          >
            <span>⚡</span>
            <span>Fast-Forward</span>
          </button>

          <button
            type="button"
            onClick={handleShareArena}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '6px 14px',
              borderRadius: 'var(--radius-lg)',
              background: copied ? 'rgba(16, 185, 129, 0.2)' : 'rgba(255, 255, 255, 0.06)',
              border: copied ? '1px solid rgba(16, 185, 129, 0.5)' : '1px solid rgba(255, 255, 255, 0.15)',
              color: copied ? '#34d399' : '#ffffff',
              fontSize: '12px',
              fontWeight: 700,
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              boxShadow: copied ? '0 0 14px rgba(16, 185, 129, 0.3)' : 'none'
            }}
            title="Copy Unique Arena Page Link to Clipboard"
          >
            <span>{copied ? '✓' : '🔗'}</span>
            <span>{copied ? 'Arena Link Copied!' : 'Share Arena'}</span>
          </button>
        </div>
      </div>

      {/* Main Battle Royale Viewport */}
      <div ref={containerRef} style={{ display: 'block', width: '100%' }} />
    </div>
  );
}
