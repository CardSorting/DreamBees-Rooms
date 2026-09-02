'use client';

/**
 * DreamBees Rooms - Creator Profile & Portfolio View
 */

import React, { useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAppContext } from '../context/AppContext';

export function ProfileView({ handle = 'LeadDesigner' }: { handle?: string }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchParams = useSearchParams();
  const { profileManager } = useAppContext();

  useEffect(() => {
    if (!containerRef.current) return;

    const tab = searchParams.get('tab');
    if (tab === 'artworks' || tab === 'tokens' || tab === 'trophies' || tab === 'likes') {
      profileManager.activeProfileTab = tab;
    }

    profileManager.render(containerRef.current);
  }, [profileManager, handle, searchParams]);

  return (
    <div className="profile-viewport" ref={containerRef} style={{ display: 'block' }} />
  );
}
