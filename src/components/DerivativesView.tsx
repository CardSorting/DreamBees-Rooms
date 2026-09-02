'use client';

/**
 * DreamBees Rooms - Pump.fun Derivatives Market Grid View
 */

import React, { useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAppContext } from '../context/AppContext';

export function DerivativesView() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchParams = useSearchParams();
  const { derivativesManager } = useAppContext();

  useEffect(() => {
    if (!containerRef.current) return;

    derivativesManager.viewMode = 'grid';

    const category = searchParams.get('category');
    const sort = searchParams.get('sort');
    const q = searchParams.get('q');

    if (category) derivativesManager.activeCategory = category;
    if (sort) derivativesManager.activeFilter = sort;
    if (q !== null && q !== undefined) derivativesManager.searchQuery = q;

    derivativesManager.render(containerRef.current);
  }, [derivativesManager, searchParams]);

  return (
    <div className="derivatives-exchange-viewport" ref={containerRef} style={{ display: 'block' }} />
  );
}
