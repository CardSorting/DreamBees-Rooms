'use client';

/**
 * DreamBees Rooms - Dedicated Room View Component
 * Renders Top Room Header, Room Style Hero Banner, In-Stream Project Filter & Ranking Sort,
 * and Live Masonry Grid Stream.
 */

import React, { useEffect, useRef, useState, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAppContext } from '../context/AppContext';
import { renderRoomHeader } from './roomHeader';
import { renderMasonryGrid } from './masonryGrid';
import { executeGeneration } from './generationEngine';
import { Artwork } from '../types/index';

export function RoomView({ slug }: { slug: string }) {
  const searchParams = useSearchParams();
  const { rooms, getRoom, setCurrentRoomId, eventBus } = useAppContext();

  const currentRoom = useMemo(() => getRoom(slug || 'mainstream'), [getRoom, slug]);
  const activeFilter = searchParams.get('filter') || 'all';
  const activeSort = searchParams.get('sort') || 'incoming';

  const headerRef = useRef<HTMLElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [, setForceRender] = useState(0);

  // Sync active room in context
  useEffect(() => {
    if (currentRoom && currentRoom.id) {
      setCurrentRoomId(currentRoom.id);
    }
  }, [currentRoom, setCurrentRoomId]);

  // Filter and Sort Artworks
  const filteredArtworks = useMemo(() => {
    let list: Artwork[] = [...(currentRoom.artworks || [])];

    // Filter by project category
    if (activeFilter && activeFilter !== 'all') {
      const normalizedFilter = activeFilter.replace(/-/g, ' ').toLowerCase();
      list = list.filter(art => {
        const p = (art.project || '').toLowerCase();
        return p.includes(normalizedFilter) || normalizedFilter.includes(p);
      });
    }

    // Sort
    if (activeSort === 'top' || activeSort === 'ranked') {
      list.sort((a, b) => (b.rankScore || 0) - (a.rankScore || 0));
    } else if (activeSort === 'favor') {
      list.sort((a, b) => (b.favor ? 1 : 0) - (a.favor ? 1 : 0));
    } else if (activeSort === 'trending') {
      list.sort((a, b) => (b.likes || 0) - (a.likes || 0));
    }

    return list;
  }, [currentRoom, activeFilter, activeSort]);

  // Render Header & Masonry Grid
  useEffect(() => {
    if (headerRef.current) {
      renderRoomHeader(headerRef.current, currentRoom, rooms, eventBus);
    }
    if (gridRef.current) {
      renderMasonryGrid(gridRef.current, filteredArtworks, eventBus);
    }
  }, [currentRoom, rooms, filteredArtworks, eventBus]);

  // Deep-linking scroll to target artwork card when ?art=[id] is present
  useEffect(() => {
    const targetArtId = searchParams.get('art');
    if (targetArtId && gridRef.current) {
      const timer = setTimeout(() => {
        const card = gridRef.current?.querySelector(`#card-${targetArtId}`) as HTMLElement | null;
        if (card) {
          card.scrollIntoView({ behavior: 'smooth', block: 'center' });
          card.classList.add('targeted-art-highlight');
          setTimeout(() => card.classList.remove('targeted-art-highlight'), 3200);
        }
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [searchParams]);

  // Generation listener
  useEffect(() => {
    const handleStartGeneration = ({ prompt, parentId, parentArt, aspectRatio }: any) => {
      if (gridRef.current) {
        executeGeneration({
          prompt,
          parentId,
          parentArt,
          aspectRatio,
          room: currentRoom,
          eventBus,
          gridContainer: gridRef.current,
        });
      }
    };

    const handleArtGenerated = () => {
      setForceRender(n => n + 1);
    };

    eventBus.on('start-generation', handleStartGeneration);
    eventBus.on('art-generated', handleArtGenerated);

    return () => {
      eventBus.off('start-generation', handleStartGeneration);
      eventBus.off('art-generated', handleArtGenerated);
    };
  }, [currentRoom, eventBus]);

  // Notify substrate components that RoomView has mounted
  useEffect(() => {
    eventBus.emit('room-view-mounted');
  }, [eventBus, currentRoom.id]);

  return (
    <div className="room-page-layout">
      {/* Top Room Theme Header */}
      <header className="room-top-header" id="room-top-header" ref={headerRef} suppressHydrationWarning />

      {/* Main Live Masonry Grid Area */}
      <main className="masonry-viewport" id="masonry-viewport">
        {/* Live Incoming Activity Bar */}
        <div className="live-activity-bar" id="live-activity-bar" style={{ display: 'none' }} suppressHydrationWarning />

        {/* Masonry Grid Container */}
        <div className="masonry-grid" id="masonry-grid" ref={gridRef} suppressHydrationWarning />
      </main>
    </div>
  );
}
