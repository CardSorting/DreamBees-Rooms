'use client';

import React from 'react';
import { BattleBracket, BattleChallenger } from '../battleRoyaleManager';

interface TournamentStandingsViewProps {
  bracket: BattleBracket;
}

export function TournamentStandingsView({ bracket }: TournamentStandingsViewProps) {
  // Collect 8 competitors from Quarter Finals
  const qf = bracket.quarterFinals || [];
  const rawPlayers: (BattleChallenger | null)[] = [
    qf[0]?.playerA,
    qf[1]?.playerA,
    qf[2]?.playerA,
    qf[0]?.playerB,
    qf[1]?.playerB,
    qf[2]?.playerB,
    qf[3]?.playerA,
    qf[3]?.playerB,
  ];

  const competitors: BattleChallenger[] = rawPlayers.filter(Boolean) as BattleChallenger[];

  // FIDE-style title mapping and simulated ELO & Form for the leaderboard
  const playersTable = competitors.map((p, idx) => {
    const elos = [2510, 2480, 2450, 2420, 2390, 2360, 2310, 2280];
    const titles = ['GM', 'GM', 'GM', 'IM', 'IM', 'FM', 'FM', 'CM'];
    const apms = [540, 510, 480, 450, 420, 390, 360, 320];
    const forms = [
      ['W', 'W', 'W', 'W', 'W'],
      ['W', 'W', 'L', 'W', 'W'],
      ['W', 'L', 'W', 'W', 'L'],
      ['L', 'W', 'W', 'L', 'W'],
      ['W', 'L', 'L', 'W', 'W'],
      ['L', 'W', 'L', 'W', 'L'],
      ['L', 'L', 'W', 'L', 'W'],
      ['L', 'L', 'L', 'W', 'L'],
    ];

    return {
      rank: idx + 1,
      player: p,
      title: titles[idx] || 'IM',
      elo: elos[idx] || 2350,
      delta: idx < 3 ? `+${18 - idx * 4}` : `-${4 + idx * 2}`,
      apm: apms[idx] || 380,
      form: forms[idx] || ['W', 'L', 'W', 'W'],
    };
  });

  return (
    <div className="chess-standings-section">
      {/* 1. Header Card */}
      <div className="chess-standings-header-card">
        <div className="standings-title-left">
          <span className="standings-crown-icon">📊</span>
          <div>
            <h2 className="standings-title">Grandmaster ELO Leaderboard & Ratings</h2>
            <p className="standings-subtitle">
              Official FIDE-equivalent competitive rankings for AI latent synthesis prompt masters.
            </p>
          </div>
        </div>

        <div className="standings-meta-right">
          <span className="bounty-pill">👑 1,500 REP Total Prize Bounty</span>
        </div>
      </div>

      {/* 2. Chess.com-style Standings Table */}
      <div className="chess-leaderboard-table-wrapper">
        <div className="chess-leaderboard-table">
          <div className="chess-table-row header-row">
            <span className="col-rank">Rank</span>
            <span className="col-player">Competitor</span>
            <span className="col-rating">Rating (ELO)</span>
            <span className="col-winrate">Win Rate</span>
            <span className="col-streak">Streak</span>
            <span className="col-form">Recent Form</span>
            <span className="col-apm">APM Gauge</span>
            <span className="col-score">Aesthetic</span>
          </div>

          {playersTable.map(item => {
            const p = item.player;
            const rankMedal = item.rank === 1 ? '🥇' : item.rank === 2 ? '🥈' : item.rank === 3 ? '🥉' : `#${item.rank}`;

            return (
              <div key={p.id} className={`chess-table-row data-row rank-${item.rank}`}>
                {/* Rank */}
                <div className="col-rank">
                  <span className="rank-num">{rankMedal}</span>
                </div>

                {/* Competitor Info */}
                <div className="col-player">
                  <div className="player-avatar-badge" style={{ background: p.avatarColor }}>
                    {p.avatarEmoji}
                  </div>
                  <div className="player-name-block">
                    <div className="player-top-line">
                      <span className="chess-title-tag">{item.title}</span>
                      <strong className="player-name">{p.name}</strong>
                    </div>
                    <span className="player-role">{p.role}</span>
                  </div>
                </div>

                {/* Rating (ELO) */}
                <div className="col-rating">
                  <span className="elo-value">{item.elo}</span>
                  <span className={`elo-delta ${item.delta.startsWith('+') ? 'gain' : 'loss'}`}>
                    {item.delta}
                  </span>
                </div>

                {/* Win Rate */}
                <div className="col-winrate">
                  <span className="winrate-val">{p.winRate || '74%'}</span>
                </div>

                {/* Streak */}
                <div className="col-streak">
                  <span className="streak-pill">{p.streak || '2 Wins'}</span>
                </div>

                {/* Form Guide Pills */}
                <div className="col-form">
                  <div className="form-pills-row">
                    {item.form.map((f, i) => (
                      <span key={i} className={`form-pill ${f === 'W' ? 'win' : 'loss'}`}>
                        {f}
                      </span>
                    ))}
                  </div>
                </div>

                {/* APM */}
                <div className="col-apm">
                  <span className="apm-val">{item.apm}</span>
                  <span className="apm-lbl">APM</span>
                </div>

                {/* Aesthetic Score */}
                <div className="col-score">
                  <span className="score-val">{p.aestheticScore || '92/100'}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
