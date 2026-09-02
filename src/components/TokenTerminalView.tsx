'use client';

/**
 * DreamBees Rooms - Dedicated Single Token Trading Terminal View
 * Real-time OHLCV candlestick chart, buyer bubbles, order widget, and order book.
 */

import React, { useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAppContext } from '../context/AppContext';
import { formatDisplayTicker } from '../lib/routes';

export function TokenTerminalView({ ticker }: { ticker: string }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchParams = useSearchParams();
  const { derivativesManager } = useAppContext();

  useEffect(() => {
    if (!containerRef.current) return;

    const formattedTicker = formatDisplayTicker(ticker);
    derivativesManager.viewMode = 'coin';
    derivativesManager.activeTicker = formattedTicker;

    const tf = searchParams.get('timeframe');
    const tab = searchParams.get('tab');

    if (tf) derivativesManager.coinChartTimeframe = tf;
    if (tab === 'holders' || tab === 'trades') derivativesManager.coinBottomTab = tab;

    derivativesManager.render(containerRef.current);
  }, [derivativesManager, ticker, searchParams]);

  return (
    <div className="derivatives-exchange-viewport" ref={containerRef} style={{ display: 'block' }} />
  );
}
