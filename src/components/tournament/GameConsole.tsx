'use client';

import React, { useRef } from 'react';
import { BattleMatch } from '../battleRoyaleManager';
import { SoundFx } from '../soundFx';

interface GameConsoleProps {
  match: BattleMatch | null;
  roundLabel: string;
  matchIndex: number;
  totalMatches: number;
  pctA: number;
  pctB: number;
  comboCount: number;
  hasWinner: boolean;
  onVote: (side: 'A' | 'B') => void;
  onNitroStart: (side: 'A' | 'B') => void;
  onNitroEnd: () => void;
  onPrevMatch: () => void;
  onNextMatch: () => void;
  onViewBracket: () => void;
}

export function GameConsole({
  match,
  roundLabel,
  matchIndex,
  totalMatches,
  pctA,
  pctB,
  comboCount,
  hasWinner,
  onVote,
  onNitroStart,
  onNitroEnd,
  onPrevMatch,
  onNextMatch,
  onViewBracket,
}: GameConsoleProps) {
  const playerA = match?.playerA;
  const playerB = match?.playerB;

  const oddsA = (100 / Math.max(1, pctA)).toFixed(1);
  const oddsB = (100 / Math.max(1, pctB)).toFixed(1);

  // Simulated Chess.com style Move Notation Log
  const moveLog = [
    { num: 1, white: `${playerA?.name?.split(' ')[0] || 'A'} +8 Nitro`, black: `${playerB?.name?.split(' ')[0] || 'B'} +5 Synergize` },
    { num: 2, white: '💎 Prompt Brilliance', black: '⚡ APM Spike 420' },
    { num: 3, white: `${playerA?.name?.split(' ')[0] || 'A'} +12 CRIT`, black: `${playerB?.name?.split(' ')[0] || 'B'} +8 Counter` },
    { num: 4, white: '🔥 Ultra Combo x4', black: '🟢 Great Style Match' },
  ];

  return (
    <div className="chess-game-console">
      {/* 1. Console Top Bar */}
      <div className="chess-console-header">
        <div className="console-match-title">
          <span className="match-round-tag">{roundLabel}</span>
          <span className="match-index-tag">Match {matchIndex + 1} of {totalMatches}</span>
        </div>
        {hasWinner && match?.winner && (
          <div className="console-winner-pill">
            <span>🏆 Winner: {match.winner.name}</span>
          </div>
        )}
      </div>

      {/* 2. Chess-style Action & Move Notation Log */}
      <div className="chess-action-log-wrapper">
        <div className="action-log-header">
          <span>#</span>
          <span>{playerA?.name?.split(' ')[0] || 'White'}</span>
          <span>{playerB?.name?.split(' ')[0] || 'Black'}</span>
        </div>

        <div className="action-log-body">
          {moveLog.map(m => (
            <div key={m.num} className="action-log-row">
              <span className="log-move-num">{m.num}.</span>
              <span className="log-action-cell white-cell">{m.white}</span>
              <span className="log-action-cell black-cell">{m.black}</span>
            </div>
          ))}
          {comboCount >= 2 && (
            <div className="action-log-highlight">
              <span>🔥 ACTIVE STREAK: COMBO x{comboCount} (+{comboCount * 5} Bonus REP)</span>
            </div>
          )}
        </div>
      </div>

      {/* 3. Interactive Dual Vote Action Pods */}
      <div className="chess-vote-console-section">
        <div className="vote-console-odds-row">
          <span className="odds-badge side-a">{pctA}% • {oddsA}x Payout</span>
          <span className="odds-divider">VS</span>
          <span className="odds-badge side-b">{pctB}% • {oddsB}x Payout</span>
        </div>

        <div className="vote-console-buttons-grid">
          {/* Player A Vote Button */}
          <button
            className="chess-vote-btn btn-side-a"
            disabled={hasWinner}
            onClick={() => onVote('A')}
            onMouseDown={() => onNitroStart('A')}
            onMouseUp={onNitroEnd}
            onTouchStart={() => onNitroStart('A')}
            onTouchEnd={onNitroEnd}
            title={`Vote for ${playerA?.name || 'Challenger A'} (Tap to mash, hold for Nitro)`}
          >
            <span className="btn-icon">⚡</span>
            <div className="btn-text">
              <span className="btn-primary">VOTE {playerA?.name?.split(' ')[0]?.toUpperCase() || 'A'}</span>
              <span className="btn-secondary">Mash • Hold Nitro</span>
            </div>
          </button>

          {/* Player B Vote Button */}
          <button
            className="chess-vote-btn btn-side-b"
            disabled={hasWinner}
            onClick={() => onVote('B')}
            onMouseDown={() => onNitroStart('B')}
            onMouseUp={onNitroEnd}
            onTouchStart={() => onNitroStart('B')}
            onTouchEnd={onNitroEnd}
            title={`Vote for ${playerB?.name || 'Challenger B'} (Tap to mash, hold for Nitro)`}
          >
            <span className="btn-icon">🔥</span>
            <div className="btn-text">
              <span className="btn-primary">VOTE {playerB?.name?.split(' ')[0]?.toUpperCase() || 'B'}</span>
              <span className="btn-secondary">Mash • Hold Nitro</span>
            </div>
          </button>
        </div>
      </div>

      {/* 4. Match Navigation Controls */}
      <div className="chess-match-nav-controls">
        <button
          className="chess-nav-arrow-btn"
          onClick={onPrevMatch}
          title="Previous Match in Round"
        >
          <span>◀ Prev</span>
        </button>

        <button
          className="chess-bracket-jump-btn"
          onClick={onViewBracket}
          title="Jump to Full Tournament Bracket Tree"
        >
          <span>🏆 Bracket Tree</span>
        </button>

        <button
          className="chess-nav-arrow-btn"
          onClick={onNextMatch}
          title="Next Match in Round"
        >
          <span>Next ▶</span>
        </button>
      </div>
    </div>
  );
}
