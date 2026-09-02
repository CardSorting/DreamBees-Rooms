'use client';

/**
 * DreamBees Rooms - Battle Royale Esports Tournament Arena View
 * Chess.com-inspired architecture with dedicated subroutes and modular views
 */

import React, { useEffect, useState, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAppContext } from '../context/AppContext';
import { TournamentNav } from './tournament/TournamentNav';
import { ArenaClashView } from './tournament/ArenaClashView';
import { TournamentBracketView } from './tournament/TournamentBracketView';
import { TournamentStandingsView } from './tournament/TournamentStandingsView';
import { TournamentAnalysisView } from './tournament/TournamentAnalysisView';
import { SoundFx } from './soundFx';
import { navigateTo } from '../lib/navigation';
import { ROUTES } from '../lib/routes';

interface TournamentViewProps {
  tab?: string;
}

export function TournamentView({ tab = 'clash' }: TournamentViewProps) {
  const searchParams = useSearchParams();
  const { battleRoyaleManager, eventBus } = useAppContext();

  // Active tab derived from prop or search params
  const activeTab = useMemo(() => {
    return (tab || searchParams.get('tab') || 'clash').toLowerCase();
  }, [tab, searchParams]);

  // Reactive State directly bound to battleRoyaleManager substrate
  const [roundSpeed, setRoundSpeed] = useState(battleRoyaleManager.roundSpeed || 'blitz');
  const [roomApm, setRoomApm] = useState(battleRoyaleManager.roomApm || 380);
  const [timeLeft, setTimeLeft] = useState(battleRoyaleManager.timeLeft || 25);
  const [comboCount, setComboCount] = useState(battleRoyaleManager.comboCount || 0);
  const [activeRoundKey, setActiveRoundKey] = useState(battleRoyaleManager.activeRoundKey || 'quarterFinals');
  const [activeMatchIndex, setActiveMatchIndex] = useState(battleRoyaleManager.activeMatchIndex || 0);
  const [userVotedSide, setUserVotedSide] = useState<'A' | 'B' | null>(battleRoyaleManager.userVotedSide);
  const [updateTick, setUpdateTick] = useState(0);

  // Sync state with battleRoyaleManager intervals
  useEffect(() => {
    const syncState = () => {
      setTimeLeft(battleRoyaleManager.timeLeft);
      setRoomApm(battleRoyaleManager.roomApm);
      setComboCount(battleRoyaleManager.comboCount);
      setUserVotedSide(battleRoyaleManager.userVotedSide);
      setUpdateTick(prev => prev + 1);
    };

    const interval = setInterval(syncState, 500);
    eventBus.on('battle-royale-updated', syncState);

    return () => {
      clearInterval(interval);
      eventBus.off('battle-royale-updated', syncState);
    };
  }, [battleRoyaleManager, eventBus]);

  // Synchronize URL speed and match params if present
  useEffect(() => {
    const urlSpeed = searchParams.get('speed');
    const urlRound = searchParams.get('round') as any;
    const urlMatch = searchParams.get('match');

    if (urlSpeed) {
      battleRoyaleManager.roundSpeed = urlSpeed;
      setRoundSpeed(urlSpeed);
    }
    if (urlRound && ['quarterFinals', 'semiFinals', 'grandFinal'].includes(urlRound)) {
      battleRoyaleManager.activeRoundKey = urlRound;
      setActiveRoundKey(urlRound);
    }
    if (urlMatch !== null && !isNaN(Number(urlMatch))) {
      battleRoyaleManager.activeMatchIndex = Number(urlMatch);
      setActiveMatchIndex(Number(urlMatch));
    }
  }, [searchParams, battleRoyaleManager]);

  const currentMatch = useMemo(() => {
    return battleRoyaleManager.getCurrentMatch();
  }, [battleRoyaleManager, activeRoundKey, activeMatchIndex, updateTick]);

  const handleSpeedChange = (speed: string) => {
    battleRoyaleManager.setSpeed(speed);
    setRoundSpeed(speed);
    setTimeLeft(battleRoyaleManager.timeLeft);
  };

  const handleVote = (side: 'A' | 'B') => {
    battleRoyaleManager.castVote(side);
    setUserVotedSide(side);
    setComboCount(battleRoyaleManager.comboCount);
    setUpdateTick(prev => prev + 1);
  };

  const handleNitroStart = (side: 'A' | 'B') => {
    battleRoyaleManager.startNitroLaser(side);
  };

  const handleNitroEnd = () => {
    battleRoyaleManager.stopNitroLaser();
  };

  const handleSelectMatch = (roundKey: 'quarterFinals' | 'semiFinals' | 'grandFinal', index: number) => {
    battleRoyaleManager.activeRoundKey = roundKey;
    battleRoyaleManager.activeMatchIndex = index;
    setActiveRoundKey(roundKey);
    setActiveMatchIndex(index);
    battleRoyaleManager.startMatchCountdown();
    setUpdateTick(prev => prev + 1);
    navigateTo(ROUTES.tournamentSubtab('clash', { round: roundKey, match: index }));
  };

  const handleShare = () => {
    SoundFx.playSuccess();
    const url = typeof window !== 'undefined' ? window.location.href : 'https://dreambeesai.com/tournament/clash';
    if (navigator.clipboard) {
      navigator.clipboard.writeText(url);
    }
    eventBus.emit('multiplayer-toast', {
      peerEmoji: '🔗',
      peerColor: '#06b6d4',
      message: 'Tournament Match permalink copied to clipboard!',
    });
  };

  return (
    <div className="chess-tournament-viewport">
      {/* 1. Chess.com-style Sub-navigation & Speed Controls */}
      <TournamentNav
        activeTab={activeTab}
        roundSpeed={roundSpeed}
        roomApm={roomApm}
        onSpeedChange={handleSpeedChange}
        onShare={handleShare}
      />

      {/* 2. Sub-Route Content View */}
      <div className="chess-tournament-content-body">
        {activeTab === 'clash' && (
          <ArenaClashView
            match={currentMatch || null}
            bracket={battleRoyaleManager.bracket}
            timeLeft={timeLeft}
            comboCount={comboCount}
            activeRoundKey={activeRoundKey}
            activeMatchIndex={activeMatchIndex}
            userVotedSide={userVotedSide}
            onVote={handleVote}
            onNitroStart={handleNitroStart}
            onNitroEnd={handleNitroEnd}
            onSelectMatch={handleSelectMatch}
            onViewBracket={() => navigateTo(ROUTES.tournamentSubtab('bracket'))}
          />
        )}

        {activeTab === 'bracket' && (
          <TournamentBracketView
            bracket={battleRoyaleManager.bracket}
            activeRoundKey={activeRoundKey}
            activeMatchIndex={activeMatchIndex}
            onSelectMatch={handleSelectMatch}
          />
        )}

        {activeTab === 'standings' && (
          <TournamentStandingsView bracket={battleRoyaleManager.bracket} />
        )}

        {activeTab === 'analysis' && (
          <TournamentAnalysisView match={currentMatch || null} />
        )}
      </div>
    </div>
  );
}
