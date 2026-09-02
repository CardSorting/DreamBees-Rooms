'use client';

import React from 'react';
import { ROUTES } from '../../lib/routes';
import { navigateTo } from '../../lib/navigation';
import { SoundFx } from '../soundFx';

interface TournamentNavProps {
  activeTab: string;
  roundSpeed: string;
  roomApm: number;
  onSpeedChange: (speed: string) => void;
  onShare: () => void;
}

export function TournamentNav({
  activeTab,
  roundSpeed,
  roomApm,
  onSpeedChange,
  onShare,
}: TournamentNavProps) {
  const tabs = [
    { id: 'clash', label: 'Live Duel Clash', icon: '⚔️' },
    { id: 'bracket', label: 'Elimination Bracket', icon: '🏆' },
    { id: 'standings', label: 'Grandmaster Standings', icon: '📊' },
    { id: 'analysis', label: 'Game Review & Accuracy', icon: '🔍' },
  ];

  const speedOptions = [
    { id: 'bullet', label: 'Bullet 10s', icon: '⚡' },
    { id: 'blitz', label: 'Blitz 25s', icon: '🔥' },
    { id: 'rapid', label: 'Rapid 60s', icon: '⏱️' },
  ];

  const handleTabClick = (tabId: string) => {
    SoundFx.playPop();
    navigateTo(ROUTES.tournamentSubtab(tabId));
  };

  const handleSpeedClick = (speedId: string) => {
    SoundFx.playPop();
    onSpeedChange(speedId);
  };

  return (
    <header className="chess-tournament-nav">
      {/* Top Identity & Metric Row */}
      <div className="chess-nav-top">
        <div className="chess-nav-brand">
          <span className="chess-brand-icon">⚔️</span>
          <div>
            <h1 className="chess-brand-title">DreamBees World Invitational</h1>
            <span className="chess-brand-subtitle">AI Latent Generation Single Elimination Championship</span>
          </div>
        </div>

        <div className="chess-nav-metrics">
          <div className="chess-metric-pill apm-pill" title="Live Studio Network Actions Per Minute">
            <span className="metric-dot live-pulse"></span>
            <span className="metric-label">APM:</span>
            <span className="metric-val">{roomApm}</span>
          </div>

          <div className="chess-metric-pill prize-pill" title="Tournament REP Prize Pool">
            <span className="metric-icon">👑</span>
            <span className="metric-val">1,500 REP Pool</span>
          </div>

          <button
            className="chess-btn-share"
            onClick={onShare}
            title="Copy Canonical Match & Tournament Permalink to Clipboard"
          >
            <span>🔗 Share Match</span>
          </button>
        </div>
      </div>

      {/* Primary Subnav Tabs & Speed Mode Bar */}
      <div className="chess-nav-subbar">
        <nav className="chess-tabs-track" aria-label="Tournament Views">
          {tabs.map(t => {
            const isActive = activeTab === t.id;
            return (
              <button
                key={t.id}
                className={`chess-nav-tab ${isActive ? 'active' : ''}`}
                onClick={() => handleTabClick(t.id)}
                aria-current={isActive ? 'page' : undefined}
              >
                <span className="tab-icon">{t.icon}</span>
                <span className="tab-label">{t.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="chess-speed-controls">
          <span className="speed-label">Time Control:</span>
          <div className="speed-pills-group">
            {speedOptions.map(s => {
              const isActive = roundSpeed === s.id;
              return (
                <button
                  key={s.id}
                  className={`chess-speed-pill ${isActive ? 'active' : ''}`}
                  onClick={() => handleSpeedClick(s.id)}
                >
                  <span>{s.icon}</span>
                  <span>{s.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </header>
  );
}
