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
  const tierName = 'Studio Sovereign';
  const rankSeed = 'Seed #1';
  const eloRating = 2480;
  const winRate = '78%';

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
                  <span className="tier-crest-icon">👑</span>
                  <div className="tier-crest-details">
                    <span className="tier-crest-sub">CURRENT RANK</span>
                    <span className="tier-crest-title">{tierName} #1</span>
                  </div>
                </div>

                <div className="arena-stat-strip">
                  <div className="arena-stat-badge">
                    <span className="stat-badge-num">⚡ {eloRating}</span>
                    <span className="stat-badge-lbl">ELO ({rankSeed})</span>
                  </div>
                  <div className="arena-stat-badge">
                    <span className="stat-badge-num">🔥 {winRate}</span>
                    <span className="stat-badge-lbl">WIN RATE</span>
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

              <Link href={ROUTES.tournamentRanked()} className="mode-enter-btn ranked-enter-btn">
                <span>⚔️</span> Enter Ranked Match (100 Credits) ➔
              </Link>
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
      </div>
    </div>
  );
}
