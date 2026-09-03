'use client';

/**
 * DreamBees Rooms - World-Class Application Substrate Shell (AppShell)
 * 
 * Persistent Shell that stays alive across all route transitions:
 * - Persistent Left Sidebar with active route detection & Web3 wallet card
 * - Persistent Right Audio Stage (X Spaces huddle) & Team Chat Stream
 * - Persistent Bottom Floating Creation Dock
 * - Live Multiplayer Presence & Floating Cursors Layer
 * - Ambient Theme Dynamic Glow
 * - URL-Driven Modal System (?modal=... and ?art=...)
 */

import React, { useEffect, useRef } from 'react';
import { usePathname, useSearchParams, useRouter } from 'next/navigation';
import { useAppContext } from '../context/AppContext';
import { renderLeftSidebar } from './leftSidebar';
import { renderFloatingBar } from './floatingBar';
import { setupSideChat } from './sideChat';
import { setupPeerSimulator } from './peerSimulator';
import { setupModalSystem } from './modalViews';
import { closeModalFromUrl, setNavigationRouter } from '../lib/navigation';
import { Artwork } from '../types/index';
import { CommandPalette } from './CommandPalette';

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Floating dock is only visible on room streams
  const isRoomPage = pathname.startsWith('/rooms') || pathname === '/' || pathname === '/stream';

  // Register router with client-side navigation dispatcher
  useEffect(() => {
    setNavigationRouter(router);
    return () => setNavigationRouter(null);
  }, [router]);

  const {
    eventBus,
    rooms,
    currentRoomId,
    setCurrentRoomId,
    getCurrentRoom,
    inspectionManager,
    prestigeManager,
    walletManager,
  } = useAppContext();

  const initializedRef = useRef(false);
  const leftSidebarRef = useRef<HTMLElement | null>(null);
  const sideChatRef = useRef<HTMLElement | null>(null);
  const floatingDockRef = useRef<HTMLElement | null>(null);

  // Synchronize currentRoomId from URL pathname if on /rooms/[slug] or /.../room/[slug]
  useEffect(() => {
    const roomMatch = pathname.match(/(?:\/rooms\/|\/room\/)([^\/]+)/);
    if (roomMatch && roomMatch[1]) {
      const slug = roomMatch[1];
      if (slug && slug !== currentRoomId) {
        setCurrentRoomId(slug);
      }
    }
  }, [pathname, currentRoomId, setCurrentRoomId]);

  // Synchronize currentRoomId when switch-room event is received
  useEffect(() => {
    const handleSwitch = ({ roomId }: { roomId: string }) => {
      if (roomId && roomId !== currentRoomId) {
        setCurrentRoomId(roomId);
      }
    };
    eventBus.on('switch-room', handleSwitch);
    return () => {
      eventBus.off('switch-room', handleSwitch);
    };
  }, [currentRoomId, eventBus, setCurrentRoomId]);

  // Initial Boot of Substrate Components (Only once)
  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    const currentRoom = getCurrentRoom();

    // 1. Mount Persistent Left Navigation Sidebar
    if (leftSidebarRef.current) {
      renderLeftSidebar(leftSidebarRef.current, currentRoom, eventBus, walletManager, pathname);
    }

    // 2. Mount Persistent Right Sidebar (Spaces live audio huddle & chat stream)
    if (sideChatRef.current) {
      setupSideChat(sideChatRef.current, currentRoom, eventBus);
    }

    // 3. Mount Persistent Floating Bottom Creation Dock
    if (floatingDockRef.current) {
      renderFloatingBar(floatingDockRef.current, currentRoom, eventBus);
    }

    // 4. Setup Peer Simulator (multiplayer activity ticker)
    setupPeerSimulator(
      getCurrentRoom,
      eventBus,
      () => document.getElementById('masonry-grid'),
      inspectionManager,
      prestigeManager
    );

    // 5. Setup URL Modal System
    setupModalSystem(eventBus, () => rooms, getCurrentRoom, inspectionManager, prestigeManager);
  }, []);

  // Update Left Sidebar active state when pathname changes
  useEffect(() => {
    if (leftSidebarRef.current) {
      const currentRoom = getCurrentRoom();
      renderLeftSidebar(leftSidebarRef.current, currentRoom, eventBus, walletManager, pathname);
    }
  }, [pathname, currentRoomId]);

  // Re-dock floating bar when room changes
  useEffect(() => {
    if (floatingDockRef.current) {
      const currentRoom = getCurrentRoom();
      renderFloatingBar(floatingDockRef.current, currentRoom, eventBus);
    }
  }, [currentRoomId]);

  // Update Global Dynamic Ambient Lighting when room changes
  useEffect(() => {
    const currentRoom = getCurrentRoom();
    const ambientGlowEl = document.getElementById('ambient-glow');
    if (ambientGlowEl && currentRoom?.ambient) {
      ambientGlowEl.style.background = `
        radial-gradient(circle at 20% 15%, ${currentRoom.ambient.glow} 0%, transparent 60%),
        radial-gradient(circle at 80% 85%, ${(currentRoom.ambient as any).secondary || currentRoom.ambient.accent}15 0%, transparent 60%)
      `;
    }
  }, [currentRoomId, getCurrentRoom]);

  // Handle URL-driven modals and lightbox inspection (?modal=... and ?art=...)
  useEffect(() => {
    const modalType = searchParams.get('modal');
    const artId = searchParams.get('art');
    const roomId = searchParams.get('roomId') || currentRoomId;

    if (modalType) {
      if (modalType === 'create-room') {
        eventBus.emit('open-create-room');
      } else {
        eventBus.emit('open-modal', { modal: modalType, roomId });
      }
    } else if (artId) {
      // Find artwork in current room or all rooms
      let targetArt: Artwork | undefined;
      for (const r of rooms) {
        const found = r.artworks?.find(a => String(a.id) === String(artId));
        if (found) {
          targetArt = found;
          break;
        }
      }
      if (targetArt) {
        eventBus.emit('open-modal', { modal: 'lightbox', art: targetArt, roomId });
      }
    }
  }, [searchParams, currentRoomId, rooms]);

  // Close modal when pressing Escape or when URL query is cleared
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeModalFromUrl();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Register PWA Service Worker for offline asset caching
  useEffect(() => {
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);

  return (
    <div id="app" className="app-root">
      {/* Ambient Dynamic Theme Glow */}
      <div className="ambient-glow" id="ambient-glow" />

      {/* Live Multiplayer Floating Cursors Layer */}
      <div className="multiplayer-cursors-layer" id="multiplayer-cursors-layer" />

      {/* Left Navigation Sidebar Hub */}
      <aside className="app-left-sidebar" id="app-left-sidebar" ref={leftSidebarRef} />

      {/* Floating Live Multiplayer Toast Container */}
      <div className="multiplayer-toast-container" id="multiplayer-toast-container" />

      {/* Dynamic Route Viewport Content Area */}
      <div className="app-main-content-flow" id="app-main-content-flow">
        {children}
      </div>

      {/* Right Sidebar Hub (Live Audio Stage & Chat Stream) */}
      <aside className="app-right-sidebar side-chat-drawer" id="side-chat-drawer" ref={sideChatRef} />

      {/* Floating Bottom Creation Dock */}
      <footer
        className="floating-dock-wrapper"
        id="floating-dock-wrapper"
        ref={floatingDockRef}
        style={{ display: isRoomPage ? undefined : 'none' }}
      />

      {/* Global Command Palette & Keyboard Shortcuts Engine */}
      <CommandPalette />

      {/* Modals Root Container */}
      <div id="modal-root" />
    </div>
  );
}
