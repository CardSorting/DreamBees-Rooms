'use client';

/**
 * DreamBees Rooms - Tournament Hub
 * Consolidated Esports Coliseum Architecture:
 * 1. Unified Cinematic Challenger Arena Hero & Valkyrie Herald Command Bridge
 * 2. Active Season 1 Theme Spotlight (Biomorphic Cybernetic Flora)
 * 3. Two Core Battle Arenas:
 *    - Competitive Ranked Arena with explicit pathways:
 *      * 🎨 Prompt / Theme Challenge (/tournament/ranked/theme)
 *      * 🖼️ Freestyle Vault Selection (/tournament/ranked/freestyle)
 *      * ⚡ Instant Match & 👁️ Spectate Pro Bracket
 *    - Friendly Head-to-Head Sparring (/tournament/friendly) with room peer quick-challenge
 * 4. Consolidated ELO Ladder, Challenger Career & Sportsbook Quick Launch
 */

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAppContext } from '../../context/AppContext';
import { ROUTES } from '../../lib/routes';
import { SoundFx } from '../soundFx';
import { Artwork } from '../../types/index';

const SEASON_THEME = {
  title: 'Biomorphic Cybernetic Flora',
  seasonTag: 'SEASON 1 PRO CIRCUIT OFFICIAL THEME',
  prizePool: '1,500 REP',
  entryCost: '100 Credits',
  quickTokens: ['Liquid Chrome', 'Vascular Veins', 'Bioluminescent Bloom', 'Octane 8K']
};

export function TournamentHubView() {
  const router = useRouter();
  const { prestigeManager, walletManager, battleRoyaleManager, eventBus, rooms } = useAppContext();
  const [isLaunchingFreestyle, setIsLaunchingFreestyle] = useState(false);

  // Active challenger profile
  const user = prestigeManager ? prestigeManager.getUser('user') : null;
  const displayUsername = user?.name && user.name !== 'You' ? user.name : 'LeadDesigner';
  const tierProgress = prestigeManager && user ? prestigeManager.getTierProgress(user.rep) : null;
  const currentTier = tierProgress?.currentTier;
  const tierName = currentTier?.name || 'Gold Visualist';
  const tierIcon = currentTier?.icon || '🥇';
  const divisionNum = currentTier?.division || 3;
  const subdivision = user?.career?.tierSubdivision || 'II';
  const eloRating = user?.career?.elo || 1560;
  const lp = user?.career?.lp !== undefined ? user.career.lp : 60;
  const rankSeed = 'Seed #1';
  const repRating = user?.rep || 890;
  const winRate = `${user?.career?.winRate || 78}%`;
  const streak = user?.career?.championshipStreak || 1;

  // Web3 Credits Balance
  const walletState = walletManager ? walletManager.getWalletState() : null;
  const creditsBalance = walletState ? Math.round(walletState.cashBalanceUsd) : 2450;

  // Freestyle: Draw a random artwork from player collection and launch into arena
  const handleFreestyleRandomLaunch = () => {
    if (isLaunchingFreestyle) return;
    setIsLaunchingFreestyle(true);
    SoundFx.playPop();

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

    const randomArt = allArtworks.length > 0
      ? allArtworks[Math.floor(Math.random() * allArtworks.length)]
      : {
          id: '101',
          title: 'Bioluminescent Orchid',
          prompt: 'biomorphic cybernetic orchid with liquid chrome pistil, 8k render',
          image: '/assets/biomorphic_orchid_1788289722363.jpg',
          likes: 24,
          timestamp: 'Just now',
          author: { id: 'user', name: 'You', tag: 'you', role: 'Lead Designer' }
        };

    if (battleRoyaleManager && battleRoyaleManager.bracket?.quarterFinals[0]?.playerA) {
      battleRoyaleManager.bracket.quarterFinals[0].playerA.card = {
        id: randomArt.id,
        prompt: randomArt.prompt,
        image: randomArt.image
      };
      battleRoyaleManager.bracket.quarterFinals[0].playerA.aestheticScore = `${Math.floor(92 + Math.random() * 8)}/100`;

      if (walletManager) {
        walletManager.cashBalanceUsd = Math.max(0, walletManager.cashBalanceUsd - 100);
        walletManager.transactions.unshift({
          id: `tx-freestyle-${Date.now()}`,
          type: 'gas',
          typeLabel: 'Tournament Entry',
          description: `Ranked Entry: Random Freestyle Draw (${randomArt.title || 'Studio Art'})`,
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

  // Extract room peers for friendly sparring quick preview
  const peersPreview = [
    { name: 'Elena Vance', role: 'Art Director', emoji: '⚡', color: '#a855f7' },
    { name: 'Kai Takahashi', role: '3D/VFX Lead', emoji: '🎨', color: '#3b82f6' },
    { name: 'Mira Sol', role: 'Generative Artist', emoji: '🌿', color: '#10b981' },
    { name: 'Ren Kuroda', role: 'Concept Lead', emoji: '🌆', color: '#ec4899' }
  ];

  return (
    <div className="tournament-arena-viewport tournament-hub-viewport">
      <div className="tournament-hub-wrapper">
        {/* 1. Unified Cinematic Challenger Arena Hero & Command Bridge */}
        <div className="unified-arena-hero">
          {/* Top Stage HUD Strip */}
          <div className="arena-hero-top-strip">
            <div className="arena-hero-brand">
              <span className="arena-hero-sword">⚔️</span>
              <span className="arena-hero-brand-name">ESPORTS BATTLE ROYALE</span>
              <span className="arena-hero-season-tag">SEASON 1</span>
              <span style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '11px',
                fontFamily: 'var(--font-mono)',
                color: '#10b981',
                marginLeft: '6px'
              }}>
                <span style={{
                  width: '7px',
                  height: '7px',
                  borderRadius: '50%',
                  background: '#10b981',
                  boxShadow: '0 0 8px #10b981'
                }} />
                8-PLAYER BRACKETS LIVE
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div className="arena-hero-wallet-pill">
                <span>🪙</span>
                <span><strong>{creditsBalance.toLocaleString()}</strong> CREDITS</span>
              </div>
              <Link
                href={ROUTES.tournamentLeaderboard()}
                className="mode-sub-action-link"
                style={{ padding: '5px 12px', fontSize: '11px', color: '#fbbf24' }}
              >
                🏆 Ladder
              </Link>
              <Link
                href={ROUTES.tournamentCareer()}
                className="mode-sub-action-link"
                style={{ padding: '5px 12px', fontSize: '11px', color: '#38bdf8' }}
              >
                📊 Career
              </Link>
            </div>
          </div>

          {/* Hero Showcase Main Grid */}
          <div className="arena-hero-main">
            {/* Left: Herald Character Portrait */}
            <div className="arena-hero-portrait-wrap">
              <div className="arena-hero-portrait-frame">
                <img
                  src="/assets/tournament_herald.jpg"
                  alt="Tournament Herald"
                  className="arena-hero-portrait-img"
                />
                <div className="arena-hero-portrait-tag">
                  <span>🛡️ VALKYRIE HERALD</span>
                </div>
              </div>
            </div>

            {/* Right: Challenger Identity, Rank Telemetry & Herald Dialogue */}
            <div className="arena-hero-info">
              <div className="arena-challenger-eyebrow">
                <span className="eyebrow-dot"></span>
                <span>OFFICIAL CHALLENGER</span>
              </div>

              <h1 className="arena-challenger-name">
                Welcome Challenger <span className="challenger-name-glow">{displayUsername}</span>!
              </h1>

              {/* Rank Crest & Core Telemetry Matrix */}
              <div className="arena-rank-crest-row">
                <div className="arena-tier-crest">
                  <span className="tier-crest-icon">{tierIcon}</span>
                  <div className="tier-crest-details">
                    <span className="tier-crest-sub">DIVISION {divisionNum} • {subdivision}</span>
                    <span className="tier-crest-title">{tierName} ({lp} LP)</span>
                  </div>
                </div>

                <div className="arena-stat-strip">
                  <div className="arena-stat-badge">
                    <span className="stat-badge-num">⚡ {eloRating}</span>
                    <span className="stat-badge-lbl">ELO ({rankSeed})</span>
                  </div>
                  <div className="arena-stat-badge">
                    <span className="stat-badge-num">🔥 {winRate}</span>
                    <span className="stat-badge-lbl">{streak}x STREAK</span>
                  </div>
                  <div className="arena-stat-badge">
                    <span className="stat-badge-num">🏅 {repRating}</span>
                    <span className="stat-badge-lbl">ARENA REP</span>
                  </div>
                </div>
              </div>

              {/* Herald Dialogue Invitation */}
              <div className="arena-herald-callout">
                <span className="herald-callout-icon">💬</span>
                <span className="herald-callout-text">
                  &ldquo;Ready to battle for glory? Enter the Ranked ladder or spar in your rooms.&rdquo;
                </span>
              </div>
            </div>
          </div>

          {/* Active Season Theme Spotlight Banner */}
          <div className="arena-theme-spotlight-box">
            <div className="theme-spotlight-info">
              <div className="theme-spotlight-eyebrow">
                <span>🎨</span>
                <span>{SEASON_THEME.seasonTag}</span>
              </div>
              <div className="theme-spotlight-title">
                {SEASON_THEME.title}
              </div>
              <div className="theme-spotlight-meta">
                <span>🏆 Prize Pool: <strong style={{ color: '#fbbf24' }}>{SEASON_THEME.prizePool}</strong></span>
                <span>•</span>
                <span>💰 Entry: <strong style={{ color: '#ffffff' }}>{SEASON_THEME.entryCost}</strong></span>
                <span>•</span>
                <span>⚡ Format: Single Elimination (8 Players)</span>
              </div>
            </div>
            <Link href={ROUTES.tournamentRankedTheme()} className="theme-spotlight-link">
              <span>🎨 Enter Prompt/Theme Studio</span>
              <span>➔</span>
            </Link>
          </div>
        </div>

        {/* 2. Consolidated Game Mode Arenas (Ranked vs Friendly) */}
        <div className="game-mode-selection-section">
          <div className="mode-cards-grid">
            {/* ------------------------------------------------------------- */}
            {/* MODE 1: COMPETITIVE RANKED TOURNAMENT (100 CREDITS ENTRY)     */}
            {/* ------------------------------------------------------------- */}
            <div className="game-mode-card ranked-mode-card">
              <div className="mode-card-badge-row">
                <span className="mode-type-tag ranked-tag">
                  <span>⚔️</span> Competitive Ranked
                </span>
                <span className="mode-cost-pill ranked-cost-pill">
                  💰 100 CREDITS ENTRY
                </span>
              </div>

              <div className="mode-card-header">
                <h3 className="mode-card-title">
                  <span>⚔️</span> Ranked Tournament Match
                </h3>
                <p className="mode-card-desc">
                  Stake 100 Credits to enter an 8-player single elimination bracket for the 1,500 REP prize pool. Choose your challenge entry format below:
                </p>
              </div>

              {/* Explicit Ranked Challenge Pathways */}
              <div className="ranked-pathways-container">
                {/* Pathway A: Prompt / Theme Challenge (Featured Primary) */}
                <div className="ranked-pathway-card theme-challenge">
                  <div className="pathway-badge-row">
                    <span className="pathway-category-tag featured">
                      <span>🎨</span> Prompt / Theme Challenge
                    </span>
                    <span className="pathway-cost-badge">100 CREDITS</span>
                  </div>

                  <div className="pathway-header-info">
                    <h4 className="pathway-title">
                      <span>🌿</span> Season 1 Themed Challenge
                    </h4>
                    <p className="pathway-desc">
                      Synthesize bespoke AI latent artwork on the official theme (<em>{SEASON_THEME.title}</em>), preview live AI aesthetic scores, and stake into the bracket.
                    </p>
                  </div>

                  <div className="pathway-prompt-chip">
                    <span>💬</span>
                    <span>bioluminescent cybernetic orchid with pulsating cyan veins, liquid chrome pistil</span>
                  </div>

                  <div className="pathway-tokens-row">
                    {SEASON_THEME.quickTokens.map((token, idx) => (
                      <span key={idx} className="pathway-token-pill">
                        +{token}
                      </span>
                    ))}
                  </div>

                  <Link href={ROUTES.tournamentRankedTheme()} className="pathway-action-btn theme-btn">
                    <span>🎨 Enter Theme Challenge (100 Credits)</span>
                    <span>➔</span>
                  </Link>
                </div>

                {/* Pathway B: Freestyle Random Draw Challenge */}
                <div className="ranked-pathway-card freestyle-challenge">
                  <div className="pathway-badge-row">
                    <span className="pathway-category-tag vault">
                      <span>🎲</span> Freestyle Random Draw
                    </span>
                    <span className="pathway-cost-badge">100 CREDITS</span>
                  </div>

                  <div className="pathway-header-info">
                    <h4 className="pathway-title">
                      <span>🎲</span> Random Collection Draw
                    </h4>
                    <p className="pathway-desc">
                      Users don&apos;t pick. Automatically draws a random artwork from your collection and immediately launches you straight into the 8-player arena bracket.
                    </p>
                  </div>

                  <button
                    onClick={handleFreestyleRandomLaunch}
                    disabled={isLaunchingFreestyle}
                    className="pathway-action-btn vault-btn"
                    style={{ border: 'none', cursor: isLaunchingFreestyle ? 'wait' : 'pointer', width: '100%' }}
                  >
                    <span>{isLaunchingFreestyle ? '🎲 Drawing Random Artwork & Launching...' : '🎲 Draw Random & Enter Arena (100 Credits)'}</span>
                    <span>➔</span>
                  </button>
                </div>
              </div>

              {/* Secondary Instant Match & Pro Spectate Strip */}
              <div className="mode-sub-actions-strip">
                <Link
                  href={ROUTES.tournamentRanked()}
                  className="mode-sub-action-link"
                  title="Direct instant queue into active bracket"
                >
                  <span>⚡ Quick Match (Instant Queue)</span>
                </Link>
                <Link
                  href={ROUTES.tournamentRanked('bracket', { role: 'audience' })}
                  className="mode-sub-action-link spectate"
                  title="Spectate live single elimination bracket matches"
                >
                  <span>👁️ Spectate Pro Bracket</span>
                </Link>
              </div>
            </div>

            {/* ------------------------------------------------------------- */}
            {/* MODE 2: FRIENDLY HEAD-TO-HEAD (ROOM RIVALS • 0 CREDITS)       */}
            {/* ------------------------------------------------------------- */}
            <div className="game-mode-card friendly-mode-card">
              <div className="mode-card-badge-row">
                <span className="mode-type-tag friendly-tag">
                  <span>🤝</span> Friendly Sparring
                </span>
                <span className="mode-cost-pill friendly-cost-pill">
                  🎮 FREE ENTRY • 0 CREDITS
                </span>
              </div>

              <div className="mode-card-header">
                <h3 className="mode-card-title">
                  <span>🤝</span> Friendly Head-to-Head
                </h3>
                <p className="mode-card-desc">
                  Duel users and creators from your rooms with zero credit risk, infinite rematches, and live room cheering meters.
                </p>
              </div>

              {/* Friendly Sparring Feature Highlights */}
              <div className="mode-feature-list">
                <div className="mode-feature-item">
                  <span className="mode-feature-icon">✨</span>
                  <span><strong>Zero Credit Risk:</strong> Free unranked sparring with infinite instant rematches</span>
                </div>
                <div className="mode-feature-item">
                  <span className="mode-feature-icon">👥</span>
                  <span><strong>Room Peers & Collaborators:</strong> Duel active creators directly from your style rooms</span>
                </div>
                <div className="mode-feature-item">
                  <span className="mode-feature-icon">📣</span>
                  <span><strong>Live Crowd Cheer Meter:</strong> Spectators cheer with animated reactions & applause</span>
                </div>
              </div>

              {/* Quick Room Peers Chip Strip */}
              <div className="friendly-room-selector-box">
                <div className="friendly-selector-header">
                  <span className="friendly-selector-label">Active Room Rivals Ready To Duel</span>
                  <span style={{ fontSize: '11px', color: '#10b981', fontFamily: 'var(--font-mono)' }}>● 4 Online</span>
                </div>
                <div className="room-peers-chips-row">
                  {peersPreview.map((peer, idx) => (
                    <Link
                      key={idx}
                      href={ROUTES.tournamentFriendly({ opponent: peer.name.toLowerCase().replace(' ', '-') })}
                      className="room-peer-duel-chip"
                      title={`Spar 1v1 with ${peer.name} (${peer.role})`}
                    >
                      <span className="peer-avatar" style={{ background: peer.color }}>
                        {peer.emoji}
                      </span>
                      <span>{peer.name}</span>
                      <span style={{ fontSize: '10px', opacity: 0.7 }}>➔</span>
                    </Link>
                  ))}
                </div>
              </div>

              {/* Primary Friendly Actions */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: 'auto' }}>
                <Link href={ROUTES.tournamentFriendly()} className="mode-enter-btn friendly-enter-btn">
                  <span>🤝</span> Enter Friendly Match (Free) ➔
                </Link>
                <div className="mode-sub-actions-strip">
                  <Link
                    href={ROUTES.tournamentFriendly({ tab: 'active' })}
                    className="mode-sub-action-link"
                  >
                    <span>⚔️ Active Room Challenges</span>
                  </Link>
                  <Link
                    href={ROUTES.tournamentFriendly({ tab: 'rooms' })}
                    className="mode-sub-action-link"
                  >
                    <span>🌐 Browse Style Rooms</span>
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}

