'use client';

/**
 * DreamBees Rooms - Ranked Freestyle Challenge (Random Collection Draw)
 * Users do not pick manually: a random artwork is automatically drawn
 * from their collection and instantly launches them into the 8-player arena.
 */

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAppContext } from '../../context/AppContext';
import { ROUTES } from '../../lib/routes';
import { Artwork } from '../../types/index';
import { SoundFx } from '../soundFx';

export function RankedFreestyleView() {
  const router = useRouter();
  const { battleRoyaleManager, walletManager, rooms, eventBus } = useAppContext();

  // Aggregate all unique artworks across rooms/collection
  const allArtworks: Artwork[] = [];
  rooms.forEach((r) => {
    if (r.artworks) {
      r.artworks.forEach((a) => {
        if (!allArtworks.some((existing) => existing.id === a.id)) {
          allArtworks.push(a);
        }
      });
    }
  });

  const [randomArt, setRandomArt] = useState<Artwork>(() => {
    const list: Artwork[] = allArtworks.length > 0 ? allArtworks : [
      {
        id: '101',
        title: 'Bioluminescent Orchid',
        prompt: 'biomorphic cybernetic orchid with liquid chrome pistil, 8k render',
        image: '/assets/biomorphic_orchid_1788289722363.jpg',
        likes: 24,
        timestamp: 'Just now',
        author: { id: 'user', name: 'You', tag: 'you', role: 'Lead Designer' }
      }
    ];
    return list[Math.floor(Math.random() * list.length)];
  });

  const [countdown, setCountdown] = useState<number>(2);
  const [isEntering, setIsEntering] = useState(false);
  const hasEnteredRef = useRef(false);

  const walletState = walletManager ? walletManager.getWalletState() : null;
  const creditsBalance = walletState ? Math.round(walletState.cashBalanceUsd) : 2450;

  const handleExecuteArenaEntry = (artToLock: Artwork) => {
    if (hasEnteredRef.current) return;
    hasEnteredRef.current = true;
    setIsEntering(true);

    if (battleRoyaleManager && battleRoyaleManager.bracket?.quarterFinals[0]?.playerA) {
      battleRoyaleManager.bracket.quarterFinals[0].playerA.card = {
        id: artToLock.id,
        prompt: artToLock.prompt,
        image: artToLock.image
      };
      battleRoyaleManager.bracket.quarterFinals[0].playerA.aestheticScore = `${Math.floor(92 + Math.random() * 8)}/100`;

      if (walletManager) {
        walletManager.cashBalanceUsd = Math.max(0, walletManager.cashBalanceUsd - 100);
        walletManager.transactions.unshift({
          id: `tx-freestyle-${Date.now()}`,
          type: 'gas',
          typeLabel: 'Tournament Entry',
          description: `Ranked Challenge Entry: Random Freestyle Draw (${artToLock.title || 'Studio Art'})`,
          amountUsd: 100,
          isPositive: false,
          status: 'confirmed',
          timestamp: 'Just now',
          txHash: `0x${Math.random().toString(16).substring(2, 10)}`
        });
      }

      SoundFx.playSuccess();
      eventBus?.emit('trigger-firework', { emoji: '🏆' });
    }

    router.push(ROUTES.tournamentRanked('clash'));
  };

  // Automatic roll and launch timer on mount
  useEffect(() => {
    SoundFx.playPop();

    const interval = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          handleExecuteArenaEntry(randomArt);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [randomArt]);

  return (
    <div className="tournament-arena-viewport tournament-hub-viewport">
      <div className="tournament-hub-wrapper">
        {/* 1. Top Navigation Bar */}
        <div className="tournament-hub-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <Link href={ROUTES.tournament()} className="back-to-hub-btn">
              <span>←</span> Back to Tournament Hub
            </Link>

            {/* Mode Switcher */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Link
                href={ROUTES.tournamentRankedTheme()}
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: '12px',
                  fontWeight: 700,
                  padding: '6px 14px',
                  borderRadius: '8px',
                  background: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  color: 'var(--text-secondary)',
                  textDecoration: 'none'
                }}
              >
                🎨 1. Themed Challenge
              </Link>
              <span style={{
                fontFamily: 'var(--font-display)',
                fontSize: '12px',
                fontWeight: 800,
                padding: '6px 14px',
                borderRadius: '8px',
                background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.3), rgba(239, 68, 68, 0.3))',
                border: '1px solid rgba(251, 191, 36, 0.6)',
                color: '#ffffff',
                boxShadow: '0 2px 10px rgba(245, 158, 11, 0.3)'
              }}>
                🎲 2. Freestyle Random Draw (Active)
              </span>
              <Link
                href={ROUTES.tournamentRanked('clash')}
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: '12px',
                  fontWeight: 700,
                  padding: '6px 14px',
                  borderRadius: '8px',
                  background: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  color: 'var(--text-secondary)',
                  textDecoration: 'none'
                }}
              >
                ⚔️ 3. Live Match Arena
              </Link>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div className="quick-stat-pill credits-pill">
              <span>🪙</span>
              <span>Available: <strong>{creditsBalance.toLocaleString()} Credits</strong></span>
            </div>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontFamily: 'var(--font-mono)',
              fontSize: '11.5px',
              fontWeight: 800,
              color: '#fbbf24',
              background: 'rgba(251, 191, 36, 0.12)',
              border: '1px solid rgba(251, 191, 36, 0.35)',
              padding: '6px 14px',
              borderRadius: 'var(--radius-full)'
            }}>
              <span>💰</span> 100 CREDITS ENTRY FEE
            </div>
          </div>
        </div>

        {/* 2. Automated Random Draw Battlestation */}
        <div style={{
          background: 'linear-gradient(135deg, rgba(15, 23, 42, 0.95) 0%, rgba(13, 17, 28, 0.98) 60%, rgba(26, 21, 53, 0.95) 100%)',
          border: '2px solid rgba(251, 191, 36, 0.4)',
          borderRadius: 'var(--radius-2xl)',
          padding: '36px 40px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          gap: '24px',
          boxShadow: '0 16px 48px rgba(0, 0, 0, 0.6), inset 0 1px 0 rgba(255, 255, 255, 0.1)',
          maxWidth: '820px',
          margin: '0 auto',
          width: '100%',
          boxSizing: 'border-box'
        }}>
          {/* Eyebrow & Status */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '11px',
              fontWeight: 900,
              color: '#fbbf24',
              letterSpacing: '0.12em',
              background: 'rgba(251, 191, 36, 0.2)',
              padding: '4px 14px',
              borderRadius: 'var(--radius-full)',
              border: '1px solid rgba(251, 191, 36, 0.5)'
            }}>
              🎲 FREESTYLE RANDOM DRAW
            </span>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: '#34d399', fontWeight: 800 }}>
              ● LAUNCHING DIRECTLY INTO ARENA
            </span>
          </div>

          <h1 style={{
            fontFamily: 'var(--font-display)',
            fontSize: '32px',
            fontWeight: 900,
            color: '#ffffff',
            margin: 0,
            letterSpacing: '-0.02em'
          }}>
            Random Artwork Drawn From Your Collection
          </h1>

          <p style={{
            fontSize: '14px',
            color: 'var(--text-secondary)',
            maxWidth: '600px',
            lineHeight: 1.5,
            margin: 0
          }}>
            No manual selection required. A random champion artwork has been automatically drawn from your style rooms to battle in the 8-player single elimination bracket.
          </p>

          {/* Random Artwork Showcase Card */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '24px',
            background: 'rgba(0, 0, 0, 0.45)',
            border: '2px solid rgba(251, 191, 36, 0.5)',
            borderRadius: 'var(--radius-xl)',
            padding: '16px 20px',
            width: '100%',
            maxWidth: '640px',
            boxSizing: 'border-box',
            textAlign: 'left',
            boxShadow: '0 8px 30px rgba(0, 0, 0, 0.5), 0 0 20px rgba(251, 191, 36, 0.2)'
          }}>
            <div style={{
              width: '120px',
              height: '120px',
              borderRadius: 'var(--radius-lg)',
              overflow: 'hidden',
              flexShrink: 0,
              border: '1.5px solid rgba(255, 255, 255, 0.2)'
            }}>
              <img
                src={randomArt.image}
                alt={randomArt.title || 'Drawn Art'}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', overflow: 'hidden' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '10px',
                  fontWeight: 800,
                  color: '#34d399',
                  background: 'rgba(16, 185, 129, 0.2)',
                  padding: '2px 8px',
                  borderRadius: '4px'
                }}>
                  ✓ DRAWN CHAMPION
                </span>
                <span style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '11px',
                  color: '#fbbf24',
                  fontWeight: 800
                }}>
                  SCORE: 96/100
                </span>
              </div>

              <span style={{
                fontFamily: 'var(--font-display)',
                fontSize: '18px',
                fontWeight: 900,
                color: '#ffffff'
              }}>
                {randomArt.title || 'Studio Vault Creation'}
              </span>

              <p style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '11px',
                color: '#94a3b8',
                margin: 0,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                maxWidth: '440px'
              }}>
                &ldquo;{randomArt.prompt}&rdquo;
              </p>
            </div>
          </div>

          {/* Launch Controls & Countdown */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', width: '100%' }}>
            <button
              onClick={() => handleExecuteArenaEntry(randomArt)}
              disabled={isEntering}
              style={{
                padding: '16px 36px',
                borderRadius: 'var(--radius-xl)',
                background: 'linear-gradient(135deg, #f59e0b 0%, #ef4444 100%)',
                border: 'none',
                color: '#ffffff',
                fontFamily: 'var(--font-display)',
                fontSize: '16px',
                fontWeight: 900,
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                cursor: isEntering ? 'wait' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '10px',
                boxShadow: '0 6px 24px rgba(245, 158, 11, 0.5)',
                transition: 'all 0.2s ease'
              }}
            >
              <span>🚀</span>
              <span>{isEntering ? 'Entering Arena...' : `Launch Into Arena Now (${countdown > 0 ? `${countdown}s` : 'Go!'}) ➔`}</span>
            </button>

            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11.5px', color: '#94a3b8' }}>
              Entry: <strong>100 Credits</strong> • Prize Pool: <strong>1,500 REP</strong> • 8-Player Bracket
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
