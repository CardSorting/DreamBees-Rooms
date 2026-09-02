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
  const { battleRoyaleManager } = useAppContext();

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

  useEffect(() => {
    if (!containerRef.current || !battleRoyaleManager) return;

    battleRoyaleManager.activeTab = activeTab;
    if (speed) {
      battleRoyaleManager.roundSpeed = speed;
    }

    battleRoyaleManager.render(containerRef.current);
  }, [battleRoyaleManager, activeTab, speed]);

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

          {/* AUDIENCE ONLY: Subtabs ([⚔️ Live Clash], [🛡️ Bracket Tree], [👑 Standings]) */}
          {isAudience ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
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
                👁️ Audience View
              </span>

              <div style={{
                display: 'flex',
                alignItems: 'center',
                background: 'rgba(0, 0, 0, 0.45)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: 'var(--radius-lg)',
                padding: '3px',
                gap: '3px'
              }}>
                <Link
                  href={ROUTES.tournamentRanked('clash', { role: 'audience' })}
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: '12px',
                    fontWeight: 700,
                    padding: '5px 12px',
                    borderRadius: '6px',
                    background: activeTab === 'clash' ? 'linear-gradient(135deg, rgba(239, 68, 68, 0.3), rgba(245, 158, 11, 0.3))' : 'transparent',
                    border: activeTab === 'clash' ? '1px solid rgba(239, 68, 68, 0.5)' : '1px solid transparent',
                    color: activeTab === 'clash' ? '#ffffff' : 'var(--text-secondary)',
                    textDecoration: 'none'
                  }}
                >
                  ⚔️ Live Clash
                </Link>
                <Link
                  href={ROUTES.tournamentRanked('bracket', { role: 'audience' })}
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: '12px',
                    fontWeight: 700,
                    padding: '5px 12px',
                    borderRadius: '6px',
                    background: activeTab === 'bracket' ? 'linear-gradient(135deg, rgba(239, 68, 68, 0.3), rgba(245, 158, 11, 0.3))' : 'transparent',
                    border: activeTab === 'bracket' ? '1px solid rgba(239, 68, 68, 0.5)' : '1px solid transparent',
                    color: activeTab === 'bracket' ? '#ffffff' : 'var(--text-secondary)',
                    textDecoration: 'none'
                  }}
                >
                  🛡️ Bracket Tree
                </Link>
                <Link
                  href={ROUTES.tournamentRanked('standings', { role: 'audience' })}
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: '12px',
                    fontWeight: 700,
                    padding: '5px 12px',
                    borderRadius: '6px',
                    background: activeTab === 'standings' ? 'linear-gradient(135deg, rgba(239, 68, 68, 0.3), rgba(245, 158, 11, 0.3))' : 'transparent',
                    border: activeTab === 'standings' ? '1px solid rgba(239, 68, 68, 0.5)' : '1px solid transparent',
                    color: activeTab === 'standings' ? '#ffffff' : 'var(--text-secondary)',
                    textDecoration: 'none'
                  }}
                >
                  👑 Standings
                </Link>
              </div>

              <button
                type="button"
                onClick={() => {
                  setIsAudience(false);
                  router.push(ROUTES.tournamentRanked('clash', { role: 'challenger' }));
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '4px 8px',
                  borderRadius: '6px',
                  background: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  color: 'var(--text-tertiary)',
                  fontSize: '11px',
                  cursor: 'pointer'
                }}
                title="Switch back to Challenger Player Mode"
              >
                <span>⚔️</span> Challenger Mode
              </button>
            </div>
          ) : (
            /* CHALLENGER VIEW: No tabs visible */
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '11px',
                fontWeight: 800,
                padding: '4px 10px',
                borderRadius: '6px',
                background: 'rgba(245, 158, 11, 0.15)',
                border: '1px solid rgba(251, 191, 36, 0.4)',
                color: '#fbbf24'
              }}>
                🎮 Competitor: Challenger #1
              </span>

              <button
                type="button"
                onClick={() => {
                  setIsAudience(true);
                  router.push(ROUTES.tournamentRanked('bracket', { role: 'audience' }));
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '4px 10px',
                  borderRadius: '6px',
                  background: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  color: 'var(--text-secondary)',
                  fontSize: '11px',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
                title="Switch to Spectator Audience View to see Bracket & Standings"
              >
                <span>👁️</span> Spectate as Audience
              </button>
            </div>
          )}
        </div>

        {/* Share Unique Arena Link */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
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
