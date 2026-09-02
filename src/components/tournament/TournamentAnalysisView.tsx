'use client';

import React, { useState } from 'react';
import { BattleMatch } from '../battleRoyaleManager';

interface TournamentAnalysisViewProps {
  match: BattleMatch | null;
}

export function TournamentAnalysisView({ match }: TournamentAnalysisViewProps) {
  const [selectedMoveIndex, setSelectedMoveIndex] = useState(0);

  const playerA = match?.playerA;
  const playerB = match?.playerB;

  // Chess.com Game Review Accuracy & Move Classifications
  const reviewA = {
    accuracy: 94.6,
    brilliant: 2,
    great: 4,
    best: 7,
    book: 5,
    inaccuracy: 1,
    blunder: 0,
  };

  const reviewB = {
    accuracy: 89.1,
    brilliant: 1,
    great: 3,
    best: 6,
    book: 6,
    inaccuracy: 2,
    blunder: 0,
  };

  // Turn-by-Turn Replay Sequence with Accuracy Classification
  const reviewMoves = [
    {
      turn: 1,
      speaker: playerA?.name || 'Elena Vance',
      action: 'Latent Seed Initialization',
      token: 'Vascular Veins',
      classification: 'Brilliant',
      badge: '💎',
      color: '#06b6d4',
      evalDelta: '+1.8',
      explanation: 'Groundbreaking biomorphic prompt syntax establishing dominant cyan vascular contrast.',
    },
    {
      turn: 2,
      speaker: playerB?.name || 'Kai Takahashi',
      action: 'Volumetric Mist Counter',
      token: 'Mercury Pool',
      classification: 'Great Move',
      badge: '🟢',
      color: '#10b981',
      evalDelta: '-0.6',
      explanation: 'Sharp counter-composition utilizing liquid metallic specular reflection.',
    },
    {
      turn: 3,
      speaker: playerA?.name || 'Elena Vance',
      action: 'Specular Polish Surge',
      token: 'Liquid Chrome',
      classification: 'Best Move',
      badge: '⭐️',
      color: '#fbbf24',
      evalDelta: '+2.4',
      explanation: 'Mathematically optimal depth weighting with octanex engine acceleration.',
    },
    {
      turn: 4,
      speaker: playerB?.name || 'Kai Takahashi',
      action: 'Filament Dispersion',
      token: 'Golden Filaments',
      classification: 'Book Move',
      badge: '📖',
      color: '#a855f7',
      evalDelta: '+0.2',
      explanation: 'Solid aesthetic continuation, maintaining steady vote volume on the bonding curve.',
    },
  ];

  const currentMove = reviewMoves[selectedMoveIndex] || reviewMoves[0];

  return (
    <div className="chess-analysis-section">
      {/* 1. Header Card */}
      <div className="chess-analysis-header-card">
        <div className="analysis-title-block">
          <span className="analysis-icon">🔍</span>
          <div>
            <h2 className="analysis-title">Game Review & Prompt Accuracy Breakdown</h2>
            <p className="analysis-subtitle">
              Chess.com-style engine analysis evaluating aesthetic precision, latent synergy, and critical prompt moves.
            </p>
          </div>
        </div>

        <div className="analysis-match-label">
          <span>{match?.label || 'Quarter-Final Match Analysis'}</span>
        </div>
      </div>

      {/* 2. Top Accuracy Duel Comparison Gauge */}
      <div className="chess-accuracy-duel-card">
        {/* Player A Accuracy Box */}
        <div className="accuracy-player-box side-a">
          <div className="player-meta-row">
            <div className="player-avatar-small" style={{ background: playerA?.avatarColor || '#06b6d4' }}>
              {playerA?.avatarEmoji || '🧑'}
            </div>
            <div>
              <strong className="name">{playerA?.name || 'Challenger A'}</strong>
              <span className="role">{playerA?.role || 'Lead Designer'}</span>
            </div>
          </div>

          <div className="accuracy-score-display">
            <span className="score-val">{reviewA.accuracy}%</span>
            <span className="score-lbl">Prompt Accuracy</span>
          </div>

          <div className="move-badges-summary">
            <span className="badge-item 💎" title="Brilliant Prompt Concepts">💎 {reviewA.brilliant} Brilliant</span>
            <span className="badge-item 🟢" title="Great Moves">🟢 {reviewA.great} Great</span>
            <span className="badge-item ⭐️" title="Best Engine Moves">⭐️ {reviewA.best} Best</span>
          </div>
        </div>

        {/* Center Versus Accuracy Bar */}
        <div className="accuracy-divider-block">
          <div className="accuracy-ratio-bar">
            <div className="bar-fill-a" style={{ width: `${reviewA.accuracy / (reviewA.accuracy + reviewB.accuracy) * 100}%` }} />
            <div className="bar-fill-b" style={{ width: `${reviewB.accuracy / (reviewA.accuracy + reviewB.accuracy) * 100}%` }} />
          </div>
          <span className="accuracy-verdict-badge">💎 Brilliant Prompt Duel</span>
        </div>

        {/* Player B Accuracy Box */}
        <div className="accuracy-player-box side-b">
          <div className="player-meta-row">
            <div className="player-avatar-small" style={{ background: playerB?.avatarColor || '#3b82f6' }}>
              {playerB?.avatarEmoji || '🎨'}
            </div>
            <div>
              <strong className="name">{playerB?.name || 'Challenger B'}</strong>
              <span className="role">{playerB?.role || '3D Lead'}</span>
            </div>
          </div>

          <div className="accuracy-score-display">
            <span className="score-val">{reviewB.accuracy}%</span>
            <span className="score-lbl">Prompt Accuracy</span>
          </div>

          <div className="move-badges-summary">
            <span className="badge-item 💎" title="Brilliant Prompt Concepts">💎 {reviewB.brilliant} Brilliant</span>
            <span className="badge-item 🟢" title="Great Moves">🟢 {reviewB.great} Great</span>
            <span className="badge-item ⭐️" title="Best Engine Moves">⭐️ {reviewB.best} Best</span>
          </div>
        </div>
      </div>

      {/* 3. Interactive Move Step-by-Step Analysis */}
      <div className="chess-move-review-grid">
        {/* Left Column: Interactive Move Timeline */}
        <div className="move-timeline-card">
          <h3 className="card-section-title">Key Prompt Decisions & Clashes</h3>
          <div className="move-steps-list">
            {reviewMoves.map((m, idx) => {
              const isSelected = selectedMoveIndex === idx;
              return (
                <div
                  key={m.turn}
                  className={`move-step-row ${isSelected ? 'is-selected' : ''}`}
                  onClick={() => setSelectedMoveIndex(idx)}
                >
                  <span className="step-num">Turn {m.turn}</span>
                  <span className="step-badge">{m.badge}</span>
                  <div className="step-text-col">
                    <strong className="step-speaker">{m.speaker}</strong>
                    <span className="step-token">Token: "{m.token}"</span>
                  </div>
                  <span className={`eval-swing-tag ${m.evalDelta.startsWith('+') ? 'pos' : 'neg'}`}>
                    {m.evalDelta}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Column: Deep Engine Explanation */}
        <div className="move-explanation-card">
          <div className="explanation-header">
            <span className="badge-large">{currentMove.badge}</span>
            <div>
              <span className="classification-title" style={{ color: currentMove.color }}>
                {currentMove.classification}
              </span>
              <h4 className="move-title">{currentMove.action}</h4>
            </div>
          </div>

          <p className="explanation-body-text">
            {currentMove.explanation}
          </p>

          <div className="dna-token-inspector-box">
            <span className="dna-box-title">Key Latent Vector Analyzed:</span>
            <div className="dna-pill-highlight">
              <span>🧬 {currentMove.token}</span>
              <span className="weight-score">Weight: 1.45</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
