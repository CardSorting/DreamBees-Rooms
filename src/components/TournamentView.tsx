'use client';

/**
 * DreamBees Rooms - Battle Royale Esports Tournament Arena View
 */

import React, { useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAppContext } from '../context/AppContext';

export function TournamentView() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchParams = useSearchParams();
  const { battleRoyaleManager } = useAppContext();

  useEffect(() => {
    if (!containerRef.current) return;

    const tab = searchParams.get('tab');

    if (tab) {
      battleRoyaleManager.activeTab = tab;
    }

    battleRoyaleManager.render(containerRef.current);
  }, [battleRoyaleManager, searchParams]);

  return (
    <div className="tournament-arena-viewport" ref={containerRef} style={{ display: 'block' }} />
  );
}
