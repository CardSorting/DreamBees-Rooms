'use client';

import React from 'react';

interface EvalBarProps {
  pctA: number; // 0 to 100
  votesA: number;
  votesB: number;
  playerAName: string;
  playerBName: string;
}

export function EvalBar({
  pctA,
  votesA,
  votesB,
  playerAName,
  playerBName,
}: EvalBarProps) {
  const pctB = 100 - pctA;
  
  // Calculate Chess.com-style numeric evaluation advantage
  // e.g. 50% = 0.0, 70% = +3.2, 30% = -3.2
  const evalScore = ((pctA - 50) / 10).toFixed(1);
  const evalDisplay = pctA >= 50 ? `+${evalScore}` : evalScore;

  return (
    <aside className="chess-eval-bar-wrapper" title={`Evaluation: ${playerAName} (${pctA}%) vs ${playerBName} (${pctB}%)`}>
      <div className="chess-eval-track">
        {/* Fill representing Player A advantage from top */}
        <div
          className="chess-eval-fill-a"
          style={{ height: `${pctA}%` }}
        />

        {/* Dynamic Advantage Threshold Badge */}
        <div
          className="chess-eval-marker"
          style={{ top: `${pctA}%` }}
        >
          <span className="chess-eval-score">{evalDisplay}</span>
        </div>

        {/* Fill representing Player B advantage from bottom */}
        <div
          className="chess-eval-fill-b"
          style={{ height: `${pctB}%` }}
        />
      </div>

      <div className="chess-eval-labels">
        <span className="eval-label-a">{pctA}%</span>
        <span className="eval-label-b">{pctB}%</span>
      </div>
    </aside>
  );
}
