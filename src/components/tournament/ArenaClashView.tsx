'use client';

import React from 'react';
import { BattleMatch, BattleBracket } from '../battleRoyaleManager';
import { EvalBar } from './EvalBar';
import { MatchClock } from './MatchClock';
import { GameConsole } from './GameConsole';

interface ArenaClashViewProps {
  match: BattleMatch | null;
  bracket: BattleBracket;
  timeLeft: number;
  comboCount: number;
  activeRoundKey: 'quarterFinals' | 'semiFinals' | 'grandFinal';
  activeMatchIndex: number;
  userVotedSide: 'A' | 'B' | null;
  onVote: (side: 'A' | 'B') => void;
  onNitroStart: (side: 'A' | 'B') => void;
  onNitroEnd: () => void;
  onSelectMatch: (roundKey: 'quarterFinals' | 'semiFinals' | 'grandFinal', index: number) => void;
  onViewBracket: () => void;
}

export function ArenaClashView({
  match,
  bracket,
  timeLeft,
  comboCount,
  activeRoundKey,
  activeMatchIndex,
  userVotedSide,
  onVote,
  onNitroStart,
  onNitroEnd,
  onSelectMatch,
  onViewBracket,
}: ArenaClashViewProps) {
  const playerA = match?.playerA;
  const playerB = match?.playerB;

  const totalVotes = match ? match.votesA + match.votesB : 0;
  const pctA = totalVotes > 0 && match ? Math.round((match.votesA / totalVotes) * 100) : 50;
  const pctB = 100 - pctA;
  const hasWinner = !!match?.winner;

  const roundMatches = bracket[activeRoundKey] || [];
  const totalMatches = roundMatches.length || 4;

  const roundLabels: Record<string, string> = {
    quarterFinals: 'Quarter-Finals',
    semiFinals: 'Semi-Finals',
    grandFinal: 'Championship Finals',
  };

  const handlePrevMatch = () => {
    const newIdx = activeMatchIndex > 0 ? activeMatchIndex - 1 : totalMatches - 1;
    onSelectMatch(activeRoundKey, newIdx);
  };

  const handleNextMatch = () => {
    const newIdx = activeMatchIndex < totalMatches - 1 ? activeMatchIndex + 1 : 0;
    onSelectMatch(activeRoundKey, newIdx);
  };

  return (
    <div className="chess-arena-stage-layout">
      {/* 1. Left Vertical Advantage Evaluation Bar */}
      <EvalBar
        pctA={pctA}
        votesA={match?.votesA || 0}
        votesB={match?.votesB || 0}
        playerAName={playerA?.name || 'Challenger A'}
        playerBName={playerB?.name || 'Challenger B'}
      />

      {/* 2. Center Live Clash Board */}
      <main className="chess-board-column">
        {/* Top Player (Player A) Clock HUD */}
        <MatchClock
          playerName={playerA?.name || 'Challenger A'}
          role={playerA?.role}
          elo={playerA?.id === 'user' ? 2450 : 2380}
          title="GM"
          avatarEmoji={playerA?.avatarEmoji || '🧑'}
          avatarColor={playerA?.avatarColor || '#06b6d4'}
          timeRemaining={timeLeft}
          isActive={true}
          isLeading={pctA >= 50}
          score={match?.votesA || 0}
        />

        {/* Duel Stage (A/B Interactive Cards) */}
        <div className="chess-versus-stage">
          {/* Card A Frame */}
          <div
            className={`chess-card-pod side-a ${(match?.votesA || 0) >= (match?.votesB || 0) ? 'leading-aura' : ''} ${userVotedSide === 'A' ? 'user-selected' : ''}`}
            onClick={() => onVote('A')}
            title={`Vote for ${playerA?.name}`}
          >
            <div className="card-image-wrap">
              <img
                src={playerA?.card?.image || '/assets/biomorphic_orchid_1788289722363.jpg'}
                alt={playerA?.name || 'Card A'}
                className="chess-card-image"
              />
              <div className="card-seed-tag">{playerA?.proSeed || 'SEED #1'}</div>
            </div>
            <div className="card-prompt-banner">
              <span>"{playerA?.card?.prompt}"</span>
            </div>
          </div>

          {/* Center VS Clash Divider */}
          <div className="chess-vs-divider">
            <div className="vs-circle">VS</div>
            <span className="vs-clash-spark">⚡</span>
          </div>

          {/* Card B Frame */}
          <div
            className={`chess-card-pod side-b ${(match?.votesB || 0) > (match?.votesA || 0) ? 'leading-aura' : ''} ${userVotedSide === 'B' ? 'user-selected' : ''}`}
            onClick={() => onVote('B')}
            title={`Vote for ${playerB?.name}`}
          >
            <div className="card-image-wrap">
              <img
                src={playerB?.card?.image || '/assets/biomorphic_lotus_1788289879985.jpg'}
                alt={playerB?.name || 'Card B'}
                className="chess-card-image"
              />
              <div className="card-seed-tag">{playerB?.proSeed || 'SEED #2'}</div>
            </div>
            <div className="card-prompt-banner">
              <span>"{playerB?.card?.prompt}"</span>
            </div>
          </div>
        </div>

        {/* Bottom Player (Player B) Clock HUD */}
        <MatchClock
          playerName={playerB?.name || 'Challenger B'}
          role={playerB?.role}
          elo={playerB?.id === 'c1' ? 2510 : 2340}
          title="IM"
          avatarEmoji={playerB?.avatarEmoji || '🎨'}
          avatarColor={playerB?.avatarColor || '#3b82f6'}
          timeRemaining={timeLeft}
          isActive={true}
          isLeading={pctB > 50}
          score={match?.votesB || 0}
        />
      </main>

      {/* 3. Right Chess-style Game Console */}
      <GameConsole
        match={match}
        roundLabel={roundLabels[activeRoundKey] || 'Quarter-Finals'}
        matchIndex={activeMatchIndex}
        totalMatches={totalMatches}
        pctA={pctA}
        pctB={pctB}
        comboCount={comboCount}
        hasWinner={hasWinner}
        onVote={onVote}
        onNitroStart={onNitroStart}
        onNitroEnd={onNitroEnd}
        onPrevMatch={handlePrevMatch}
        onNextMatch={handleNextMatch}
        onViewBracket={onViewBracket}
      />
    </div>
  );
}
