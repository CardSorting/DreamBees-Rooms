'use client';

/**
 * DreamBees Rooms - Tournament Hub
 * Streamlined Game Design:
 * 1. Welcome Challenger [username]! with Rank & Stats
 * 2. Character Herald invitation
 * 3. Two Concrete, Fluid Game Actions:
 *    - Enter Ranked Tournament Match (Paid Credits)
 *    - Enter Friendly Head-to-Head (Free Room Sparring)
 */

import React from 'react';
import Link from 'next/link';
import { useAppContext } from '../../context/AppContext';
import { ROUTES } from '../../lib/routes';

export function TournamentHubView() {
  const { prestigeManager, walletManager } = useAppContext();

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

  return (
    <div className="tournament-arena-viewport tournament-hub-viewport">
      <div className="tournament-hub-wrapper">
        {/* Unified Cinematic Challenger Arena Hero */}
        <div className="unified-arena-hero">
          {/* Top Stage HUD */}
          <div className="arena-hero-top-strip">
            <div className="arena-hero-brand">
              <span className="arena-hero-sword">⚔️</span>
              <span className="arena-hero-brand-name">ESPORTS BATTLE ROYALE</span>
              <span className="arena-hero-season-tag">SEASON 1</span>
            </div>
            <div className="arena-hero-wallet-pill">
              <span>🪙</span>
              <span><strong>{creditsBalance.toLocaleString()}</strong> CREDITS</span>
            </div>
          </div>

          {/* Hero Showcase Split */}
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

            {/* Right: Challenger Identity & Rank Display */}
            <div className="arena-hero-info">
              <div className="arena-challenger-eyebrow">
                <span className="eyebrow-dot"></span>
                <span>OFFICIAL CHALLENGER</span>
              </div>

              <h1 className="arena-challenger-name">
                Welcome Challenger <span className="challenger-name-glow">{displayUsername}</span>!
              </h1>

              {/* Rank Crest & Core Telemetry */}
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
        </div>

        {/* 3. The Two Concrete Game Mode Doors */}
        <div className="game-mode-selection-section">
          <div className="mode-cards-grid">
            {/* MODE 1: RANKED TOURNAMENT MATCH (PAID CREDITS) */}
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
                  Stake 100 Credits to enter an 8-player single elimination bracket for the 1,500 REP prize pool.
                </p>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <Link href={ROUTES.tournamentRanked()} className="mode-enter-btn ranked-enter-btn">
                  <span>⚔️</span> Enter Ranked Match (100 Credits) ➔
                </Link>
                <Link
                  href={ROUTES.tournamentRanked('bracket', { role: 'audience' })}
                  style={{
                    textAlign: 'center',
                    fontSize: '12px',
                    fontFamily: 'var(--font-mono)',
                    fontWeight: 700,
                    color: '#67e8f9',
                    textDecoration: 'none',
                    padding: '4px 0',
                    transition: 'all 0.2s ease',
                    opacity: 0.85
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.opacity = '1')}
                  onMouseLeave={(e) => (e.currentTarget.style.opacity = '0.85')}
                >
                  👁️ Spectate Live Pro Bracket ➔
                </Link>
              </div>
            </div>

            {/* MODE 2: FRIENDLY HEAD-TO-HEAD (ROOM RIVALS) */}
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
                  Duel users and creators from your rooms with zero credit risk and infinite rematches.
                </p>
              </div>

              <Link href={ROUTES.tournamentFriendly()} className="mode-enter-btn friendly-enter-btn">
                <span>🤝</span> Enter Friendly Match (Free) ➔
              </Link>
            </div>
          </div>
        </div>

        {/* 4. Ranked Ladder & Career Quick Navigation Strip */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
          gap: '12px',
          width: '100%'
        }}>
          <Link
            href={ROUTES.tournamentLeaderboard()}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '14px 18px',
              borderRadius: 'var(--radius-xl)',
              background: 'linear-gradient(135deg, rgba(30, 41, 59, 0.7) 0%, rgba(15, 23, 42, 0.85) 100%)',
              border: '1px solid rgba(251, 191, 36, 0.35)',
              textDecoration: 'none',
              boxShadow: '0 4px 16px rgba(0, 0, 0, 0.4)',
              transition: 'all 0.2s ease'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <span style={{ fontSize: '24px' }}>🏆</span>
              <div>
                <span style={{ fontFamily: 'var(--font-display)', fontSize: '13px', fontWeight: 800, color: '#ffffff', display: 'block' }}>
                  Global ELO Ladder & Rankings
                </span>
                <span style={{ fontSize: '11px', color: 'var(--text-dimmed)' }}>
                  View All 7 Divisions & Apex Standings
                </span>
              </div>
            </div>
            <span style={{ color: '#fbbf24', fontSize: '14px', fontWeight: 800 }}>➔</span>
          </Link>

          <Link
            href={ROUTES.tournamentCareer()}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '14px 18px',
              borderRadius: 'var(--radius-xl)',
              background: 'linear-gradient(135deg, rgba(30, 41, 59, 0.7) 0%, rgba(15, 23, 42, 0.85) 100%)',
              border: '1px solid rgba(56, 189, 248, 0.35)',
              textDecoration: 'none',
              boxShadow: '0 4px 16px rgba(0, 0, 0, 0.4)',
              transition: 'all 0.2s ease'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <span style={{ fontSize: '24px' }}>📊</span>
              <div>
                <span style={{ fontFamily: 'var(--font-display)', fontSize: '13px', fontWeight: 800, color: '#ffffff', display: 'block' }}>
                  Challenger Career & Match History VODs
                </span>
                <span style={{ fontSize: '11px', color: 'var(--text-dimmed)' }}>
                  Track Rating Velocity & Match Replays
                </span>
              </div>
            </div>
            <span style={{ color: '#38bdf8', fontSize: '14px', fontWeight: 800 }}>➔</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
