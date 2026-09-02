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
import { updateSearchParam } from '../lib/navigation';
import { Artwork } from '../types/index';
import { SoundFx } from './soundFx';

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

  const handleFilterClick = (filter: string) => {
    SoundFx.playPop();
    updateSearchParam('filter', filter === 'all' ? null : filter);
  };

  const handleSortChange = (sort: string) => {
    SoundFx.playPop();
    updateSearchParam('sort', sort === 'incoming' ? null : sort);
  };

  return (
    <div className="room-page-layout">
      {/* Top Room Theme Header */}
      <header className="room-top-header" id="room-top-header" ref={headerRef} suppressHydrationWarning />

      {/* Main Live Masonry Grid Area */}
      <main className="masonry-viewport" id="masonry-viewport">
        {/* Live Incoming Activity Bar */}
        <div className="live-activity-bar" id="live-activity-bar" style={{ display: 'none' }} suppressHydrationWarning />

        {/* Room Style Hero Banner */}
        <div className="room-style-hero">
          <div className="hero-left-info">
            <div className="hero-title-row">
              <span className="hero-room-icon">{currentRoom.icon || '🌐'}</span>
              <h1 className="hero-room-title">{currentRoom.title}</h1>
              {currentRoom.isPrivate && <span className="hero-private-badge">🔒 Private Sandbox</span>}
              {currentRoom.isGroup && <span className="hero-group-badge">👥 Group Stream</span>}
            </div>
            <p className="hero-room-topic">{currentRoom.topic || 'Collaborative latent style synthesis canvas.'}</p>
            {currentRoom.quickTokens && currentRoom.quickTokens.length > 0 && (
              <div className="hero-tokens-wrap">
                <span className="hero-tokens-label">DNA:</span>
                {currentRoom.quickTokens.slice(0, 4).map(tok => (
                  <span key={tok} className="hero-token-pill">{tok}</span>
                ))}
              </div>
            )}
          </div>

          <div className="hero-right-meta">
            <div className="hero-collaborators-cluster">
              {(currentRoom.collaborators || []).slice(0, 4).map((c, i) => (
                <div key={i} className="hero-collab-avatar" style={{ background: c.avatarColor || '#6366f1' }} title={c.name}>
                  {c.avatarEmoji || '🧑'}
                </div>
              ))}
              <span className="hero-collab-count">{currentRoom.collaborators?.length || 1} Live</span>
            </div>
          </div>
        </div>

        {/* In-Stream Project Filter & Ranking Bar */}
        <div className="in-stream-controls-bar">
          <div className="project-filters-track">
            {[
              { id: 'all', label: 'All Projects', icon: '📁' },
              { id: 'key-visuals', label: 'Key Visuals', icon: '🎯' },
              { id: 'mobile-3d', label: 'Mobile 3D', icon: '📱' },
              { id: 'social', label: 'Social', icon: '✨' },
              { id: 'rd', label: 'R&D', icon: '🧪' },
            ].map(tab => {
              const isActive = activeFilter === tab.id || (tab.id === 'all' && !searchParams.get('filter'));
              return (
                <button
                  key={tab.id}
                  className={`project-filter-pill ${isActive ? 'active' : ''}`}
                  onClick={() => handleFilterClick(tab.id)}
                >
                  <span>{tab.icon}</span>
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="stream-sort-controls">
            <span className="sort-label">Sort:</span>
            <select
              className="stream-sort-select"
              value={activeSort}
              onChange={(e) => handleSortChange(e.target.value)}
            >
              <option value="incoming">⚡ Live Incoming</option>
              <option value="top">⭐ Top Tier Ranked</option>
              <option value="favor">👑 Art Director Favors</option>
              <option value="trending">❤️ Most Liked</option>
            </select>
          </div>
        </div>

        {/* Masonry Grid Container */}
        <div className="masonry-grid" id="masonry-grid" ref={gridRef} suppressHydrationWarning />
      </main>
    </div>
  );
}
