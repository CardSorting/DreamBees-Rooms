'use client';

/**
 * DreamBees Rooms - Watchlist & Bookmarks View
 */

import React, { useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAppContext } from '../context/AppContext';

export function WatchlistView() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchParams = useSearchParams();
  const { watchlistManager } = useAppContext();

  useEffect(() => {
    if (!containerRef.current) return;

    const tab = searchParams.get('tab');
    if (tab === 'all' || tab === 'tokens' || tab === 'artworks') {
      watchlistManager.activeTab = tab;
    }

    watchlistManager.render(containerRef.current);
  }, [watchlistManager, searchParams]);

  return (
    <div className="watchlist-viewport" ref={containerRef} style={{ display: 'block' }} />
  );
}
