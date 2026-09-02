'use client';

import React from 'react';

interface MatchClockProps {
  timeRemaining: number;
  isActive: boolean;
  playerName: string;
  role?: string;
  elo?: number | string;
  title?: string;
  avatarEmoji?: string;
  avatarColor?: string;
  isLeading?: boolean;
  score?: number;
}

export function MatchClock({
  timeRemaining,
  isActive,
  playerName,
  role,
  elo = 2450,
  title = 'GM',
  avatarEmoji = '🧑‍🎨',
  avatarColor = '#06b6d4',
  isLeading = false,
  score = 0,
}: MatchClockProps) {
  const isLowTime = timeRemaining <= 5 && timeRemaining > 0;
  const isTimeUp = timeRemaining <= 0;

  // Format digital clock face
  const formatTime = (seconds: number) => {
    if (seconds <= 0) return '00:00.0';
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    const formattedMins = String(mins).padStart(2, '0');
    const formattedSecs = String(secs).padStart(2, '0');
    return `${formattedMins}:${formattedSecs}`;
  };

  return (
    <div className={`chess-player-clock-hud ${isActive ? 'active-turn' : ''} ${isLeading ? 'is-leading' : ''}`}>
      {/* Player Profile & Rating Card */}
      <div className="chess-player-meta">
        <div
          className="chess-player-avatar"
          style={{ background: avatarColor }}
          title={playerName}
        >
          {avatarEmoji}
        </div>

        <div className="chess-player-details">
          <div className="chess-player-name-row">
            <span className="chess-title-badge" title="FIDE Grandmaster Equivalent">{title}</span>
            <span className="chess-player-name">{playerName}</span>
            <span className="chess-player-elo">({elo})</span>
          </div>
          <span className="chess-player-role">{role || 'Studio Sovereign'}</span>
        </div>
      </div>

      {/* Score / Votes Metric */}
      <div className="chess-score-counter">
        <span className="score-val">{score}</span>
        <span className="score-lbl">Votes</span>
      </div>

      {/* Digital Countdown Clock Box */}
      <div className={`chess-digital-clock ${isLowTime ? 'low-time-pulse' : ''} ${isTimeUp ? 'time-flagged' : ''}`}>
        <span className="clock-icon">{isLowTime ? '⚠️' : '⏱️'}</span>
        <span className="clock-digits">{formatTime(timeRemaining)}</span>
      </div>
    </div>
  );
}
