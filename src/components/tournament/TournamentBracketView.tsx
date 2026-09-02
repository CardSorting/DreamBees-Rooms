'use client';

import React from 'react';
import { BattleBracket } from '../battleRoyaleManager';
import { SoundFx } from '../soundFx';

interface TournamentBracketViewProps {
  bracket: BattleBracket;
  activeRoundKey: 'quarterFinals' | 'semiFinals' | 'grandFinal';
  activeMatchIndex: number;
  onSelectMatch: (roundKey: 'quarterFinals' | 'semiFinals' | 'grandFinal', index: number) => void;
}

export function TournamentBracketView({
  bracket,
  activeRoundKey,
  activeMatchIndex,
  onSelectMatch,
}: TournamentBracketViewProps) {
  const handleMatchClick = (roundKey: 'quarterFinals' | 'semiFinals' | 'grandFinal', idx: number) => {
    SoundFx.playPop();
    onSelectMatch(roundKey, idx);
  };

  return (
    <div className="chess-bracket-section">
      {/* 1. Bracket Status Banner */}
      <div className="bracket-top-summary-card">
        <div className="bracket-summary-left">
          <span className="bracket-shield-icon">🛡️</span>
          <div>
            <h2 className="bracket-summary-title">Single Elimination Championship Tree</h2>
            <p className="bracket-summary-sub">
              Click any duel node to jump directly into the live clash board and vote.
            </p>
          </div>
        </div>

        <div className="bracket-summary-right">
          {bracket.champion ? (
            <div className="champion-badge-pill">
              <span>👑 Champion:</span>
              <strong>{bracket.champion.name}</strong>
            </div>
          ) : (
            <div className="active-tournament-pill">
              <span className="pulse-dot"></span>
              <span>Single Elimination Active</span>
            </div>
          )}
        </div>
      </div>

      {/* 2. Interactive 3-Round Bracket Columns */}
      <div className="chess-bracket-columns-grid">
        {/* Col 1: Quarter-Finals (Round of 8) */}
        <div className="chess-bracket-col">
          <div className="bracket-col-header">
            <span className="round-badge">Round 1</span>
            <h3 className="round-title">Quarter-Finals</h3>
          </div>

          <div className="bracket-matches-stack">
            {bracket.quarterFinals.map((m, idx) => {
              const isActive = activeRoundKey === 'quarterFinals' && activeMatchIndex === idx;
              return (
                <div
                  key={m.id || idx}
                  className={`chess-bracket-card ${isActive ? 'active-selection' : ''}`}
                  onClick={() => handleMatchClick('quarterFinals', idx)}
                  title={`Click to spectate ${m.label}`}
                >
                  <div className="bracket-card-top-bar">
                    <span className="card-match-label">{m.label}</span>
                    {isActive && <span className="live-pill">● LIVE</span>}
                  </div>

                  {/* Player A Slot */}
                  <div className={`bracket-player-row ${m.winner?.id === m.playerA?.id ? 'is-winner' : (m.loser?.id === m.playerA?.id ? 'is-eliminated' : '')}`}>
                    <div className="player-info-cell">
                      <img src={m.playerA?.card?.image || '/assets/biomorphic_orchid_1788289722363.jpg'} alt="" className="bracket-thumb" />
                      <span className="player-name">{m.playerA?.name || 'Player A'}</span>
                    </div>
                    <span className="vote-score-cell">{m.votesA}</span>
                  </div>

                  {/* Player B Slot */}
                  <div className={`bracket-player-row ${m.winner?.id === m.playerB?.id ? 'is-winner' : (m.loser?.id === m.playerB?.id ? 'is-eliminated' : '')}`}>
                    <div className="player-info-cell">
                      <img src={m.playerB?.card?.image || '/assets/biomorphic_lotus_1788289879985.jpg'} alt="" className="bracket-thumb" />
                      <span className="player-name">{m.playerB?.name || 'Player B'}</span>
                    </div>
                    <span className="vote-score-cell">{m.votesB}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Col 2: Semi-Finals (Round of 4) */}
        <div className="chess-bracket-col">
          <div className="bracket-col-header">
            <span className="round-badge">Round 2</span>
            <h3 className="round-title">Semi-Finals</h3>
          </div>

          <div className="bracket-matches-stack">
            {bracket.semiFinals.map((m, idx) => {
              const isActive = activeRoundKey === 'semiFinals' && activeMatchIndex === idx;
              return (
                <div
                  key={m.id || idx}
                  className={`chess-bracket-card ${isActive ? 'active-selection' : ''}`}
                  onClick={() => handleMatchClick('semiFinals', idx)}
                  title={`Click to spectate ${m.label}`}
                >
                  <div className="bracket-card-top-bar">
                    <span className="card-match-label">{m.label}</span>
                    {isActive && <span className="live-pill">● LIVE</span>}
                  </div>

                  {/* Player A Slot */}
                  <div className={`bracket-player-row ${m.playerA && m.winner?.id === m.playerA.id ? 'is-winner' : (m.playerA && m.loser?.id === m.playerA.id ? 'is-eliminated' : '')}`}>
                    <div className="player-info-cell">
                      {m.playerA ? (
                        <>
                          <img src={m.playerA.card.image} alt="" className="bracket-thumb" />
                          <span className="player-name">{m.playerA.name}</span>
                        </>
                      ) : (
                        <span className="awaiting-text">Waiting QF #1</span>
                      )}
                    </div>
                    <span className="vote-score-cell">{m.playerA ? m.votesA : '-'}</span>
                  </div>

                  {/* Player B Slot */}
                  <div className={`bracket-player-row ${m.playerB && m.winner?.id === m.playerB.id ? 'is-winner' : (m.playerB && m.loser?.id === m.playerB.id ? 'is-eliminated' : '')}`}>
                    <div className="player-info-cell">
                      {m.playerB ? (
                        <>
                          <img src={m.playerB.card.image} alt="" className="bracket-thumb" />
                          <span className="player-name">{m.playerB.name}</span>
                        </>
                      ) : (
                        <span className="awaiting-text">Waiting QF #2</span>
                      )}
                    </div>
                    <span className="vote-score-cell">{m.playerB ? m.votesB : '-'}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Col 3: Championship Finals & Champion Podium */}
        <div className="chess-bracket-col finals-column">
          <div className="bracket-col-header">
            <span className="round-badge gold">Grand Finals</span>
            <h3 className="round-title">Championship</h3>
          </div>

          <div className="bracket-matches-stack">
            {bracket.grandFinal.map((m, idx) => {
              const isActive = activeRoundKey === 'grandFinal' && activeMatchIndex === idx;
              return (
                <div
                  key={m.id || idx}
                  className={`chess-bracket-card grand-final-card ${isActive ? 'active-selection' : ''}`}
                  onClick={() => handleMatchClick('grandFinal', idx)}
                  title="Grand Championship Match"
                >
                  <div className="bracket-card-top-bar">
                    <span className="card-match-label gold-label">👑 World Championship</span>
                    {isActive && <span className="live-pill">● LIVE</span>}
                  </div>

                  <div className={`bracket-player-row ${m.playerA && m.winner?.id === m.playerA.id ? 'is-winner' : ''}`}>
                    <div className="player-info-cell">
                      {m.playerA ? (
                        <>
                          <img src={m.playerA.card.image} alt="" className="bracket-thumb" />
                          <span className="player-name">{m.playerA.name}</span>
                        </>
                      ) : (
                        <span className="awaiting-text">Waiting Semi #1</span>
                      )}
                    </div>
                    <span className="vote-score-cell">{m.playerA ? m.votesA : '-'}</span>
                  </div>

                  <div className={`bracket-player-row ${m.playerB && m.winner?.id === m.playerB.id ? 'is-winner' : ''}`}>
                    <div className="player-info-cell">
                      {m.playerB ? (
                        <>
                          <img src={m.playerB.card.image} alt="" className="bracket-thumb" />
                          <span className="player-name">{m.playerB.name}</span>
                        </>
                      ) : (
                        <span className="awaiting-text">Waiting Semi #2</span>
                      )}
                    </div>
                    <span className="vote-score-cell">{m.playerB ? m.votesB : '-'}</span>
                  </div>
                </div>
              );
            })}

            {/* Champion Podium Box */}
            <div className="tournament-champion-podium-card">
              <span className="podium-trophy">👑</span>
              <span className="podium-title">World Invitational Champion</span>
              <span className="podium-winner-name">
                {bracket.champion?.name || 'Tournament Underway'}
              </span>
              <span className="podium-prize">🏆 1,500 REP Bounty Award</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
