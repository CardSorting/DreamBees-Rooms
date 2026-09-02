'use client';

import { useEffect, useRef } from 'react';
import { ROOMS } from '../data/roomsData';
import { renderRoomHeader } from '../components/roomHeader';
import { renderLeftSidebar } from '../components/leftSidebar';
import { renderMasonryGrid } from '../components/masonryGrid';
import { renderFloatingBar } from '../components/floatingBar';
import { setupSideChat } from '../components/sideChat';
import { executeGeneration } from '../components/generationEngine';
import { setupPeerSimulator } from '../components/peerSimulator';
import { setupModalSystem } from '../components/modalViews';
import { InspectionManager } from '../components/inspectionManager';
import { PrestigeManager } from '../components/prestigeManager';
import { BattleRoyaleManager } from '../components/battleRoyaleManager';
import { DerivativesManager } from '../components/derivativesManager';
import { WatchlistManager } from '../components/watchlistManager';
import { ProfileManager } from '../components/profileManager';
import { WalletManager } from '../components/walletManager';
import { Room, Artwork, IEventBus } from '../types/index';

class EventBus implements IEventBus {
  listeners: Record<string, ((data?: any) => void)[]>;

  constructor() {
    this.listeners = {};
  }

  on(event: string, callback: (data?: any) => void): void {
    if (!this.listeners[event]) this.listeners[event] = [];
    this.listeners[event].push(callback);
  }

  off(event: string, callback: (data?: any) => void): void {
    if (!this.listeners[event]) return;
    this.listeners[event] = this.listeners[event].filter((cb) => cb !== callback);
  }

  emit(event: string, data?: any): void {
    if (!this.listeners[event]) return;
    this.listeners[event].forEach((cb) => cb(data));
  }
}

function emitReactionFireworks(emoji = '🔥'): void {
  if (typeof window === 'undefined') return;
  if (emoji === '🏆') return; // Disabled trophy fireworks per user request
  const count = 5;
  const startX = window.innerWidth - 200 + (Math.random() - 0.5) * 80;

  for (let i = 0; i < count; i++) {
    const particle = document.createElement('div');
    particle.className = 'screen-firework-particle';
    particle.textContent = emoji;

    const tx = (Math.random() - 0.5) * 260;
    particle.style.left = `${startX + (Math.random() - 0.5) * 60}px`;
    particle.style.setProperty('--tx', `${tx}px`);
    particle.style.animationDelay = `${i * 0.08}s`;

    document.body.appendChild(particle);

    setTimeout(() => {
      particle.remove();
    }, 2400);
  }
}

export default function DreamBeesRoomsApp() {
  const initializedRef = useRef(false);

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    const state: {
      rooms: Room[];
      currentRoomId: string;
      activeProjectFilter: string;
      activeSortOrder: string;
      currentViewMode: 'stream' | 'tournament' | 'derivatives' | 'watchlist' | 'profile' | 'wallet';
    } = {
      rooms: [...ROOMS],
      currentRoomId: ROOMS[0].id,
      activeProjectFilter: 'all',
      activeSortOrder: 'incoming',
      currentViewMode: 'stream',
    };

    const eventBus = new EventBus();

    function getCurrentRoom(): Room {
      return state.rooms.find((r) => r.id === state.currentRoomId) || state.rooms[0];
    }

    function getFilteredAndSortedArtworks(): Artwork[] {
      const room = getCurrentRoom();
      return [...(room.artworks || [])];
    }

    const topHeaderContainer = document.getElementById('room-top-header');
    const leftSidebarContainer = document.getElementById('app-left-sidebar');
    const masonryGridContainer = document.getElementById('masonry-grid');
    const floatingDockContainer = document.getElementById('floating-dock-wrapper');
    const sideChatContainer = document.getElementById('side-chat-drawer');

    const masonryViewport = document.getElementById('masonry-viewport');
    const tournamentViewport = document.getElementById('tournament-arena-viewport');
    const derivativesViewport = document.getElementById('derivatives-exchange-viewport');
    const watchlistViewport = document.getElementById('watchlist-viewport');
    const profileViewport = document.getElementById('profile-viewport');
    const walletViewport = document.getElementById('wallet-viewport');

    const inspectionManager = new InspectionManager(eventBus);
    const prestigeManager = new PrestigeManager(eventBus);
    const derivativesManager = new DerivativesManager(eventBus, prestigeManager);
    const battleRoyaleManager = new BattleRoyaleManager(eventBus, prestigeManager, getCurrentRoom);
    const watchlistManager = new WatchlistManager(eventBus, derivativesManager);
    const profileManager = new ProfileManager(eventBus, prestigeManager, derivativesManager);
    const walletManager = new WalletManager(eventBus, derivativesManager, prestigeManager);
    derivativesManager.walletManager = walletManager;

    function loadRoomView(): void {
      const currentRoom = getCurrentRoom();
      const visibleArtworks = getFilteredAndSortedArtworks();

      if (topHeaderContainer) {
        renderRoomHeader(topHeaderContainer, currentRoom, state.rooms, eventBus);
      }
      if (leftSidebarContainer) {
        renderLeftSidebar(leftSidebarContainer, currentRoom, eventBus, walletManager);
      }
      if (masonryGridContainer) {
        renderMasonryGrid(masonryGridContainer, visibleArtworks, eventBus);
      }
      if (floatingDockContainer) {
        renderFloatingBar(floatingDockContainer, currentRoom, eventBus);
      }
      if (sideChatContainer) {
        setupSideChat(sideChatContainer, currentRoom, eventBus);
      }
    }

    function hideAllViewports(): void {
      if (masonryViewport) masonryViewport.style.display = 'none';
      if (tournamentViewport) tournamentViewport.style.display = 'none';
      if (derivativesViewport) derivativesViewport.style.display = 'none';
      if (watchlistViewport) watchlistViewport.style.display = 'none';
      if (profileViewport) profileViewport.style.display = 'none';
      if (walletViewport) walletViewport.style.display = 'none';
    }

    // 1. Setup Global App Events
    eventBus.on('switch-room', ({ roomId }: { roomId: string }) => {
      state.currentRoomId = roomId;
      state.activeProjectFilter = 'all';
      state.activeSortOrder = 'incoming';
      loadRoomView();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    eventBus.on('filter-project', ({ filter }: { filter: string }) => {
      state.activeProjectFilter = filter;
      loadRoomView();
    });

    eventBus.on('sort-stream', ({ sort }: { sort: string }) => {
      state.activeSortOrder = sort;
      loadRoomView();
    });

    eventBus.on('start-generation', ({ prompt, parentId, parentArt, aspectRatio }: { prompt: string; parentId?: string; parentArt?: Artwork; aspectRatio?: string; roomId?: string }) => {
      const room = getCurrentRoom();
      if (masonryGridContainer) {
        executeGeneration({
          prompt,
          parentId,
          parentArt,
          aspectRatio,
          room,
          eventBus,
          gridContainer: masonryGridContainer,
        });
      }
    });

    eventBus.on('art-generated', () => {
      loadRoomView();
    });

    eventBus.on('art-published-to-mainstream', ({ art, category, note }: { art: Artwork; room?: Room; category?: string; note?: string }) => {
      const mainstreamRoom = state.rooms.find((r) => r.id === 'mainstream');
      if (mainstreamRoom) {
        if (!mainstreamRoom.artworks) mainstreamRoom.artworks = [];
        if (!mainstreamRoom.artworks.some((a) => a.id === art.id)) {
          mainstreamRoom.artworks.unshift(art);
        }
      }

      loadRoomView();

      eventBus.emit('incoming-peer-chat', {
        peer: {
          name: art.author?.name || 'You',
          tag: art.author?.tag || 'you',
          role: 'Lead Designer',
          isSelf: art.author?.isSelf,
          avatarColor: art.author?.avatarColor || '#06b6d4',
          avatarEmoji: art.author?.avatarEmoji || '🧑',
        },
        text: `🚀 Published Art #${art.id} to All-Team Mainstream under [${category || 'General'}]${note ? ` — "${note}"` : ''}!`,
        linkedArtId: art.id,
      });
    });

    eventBus.on('create-room-confirmed', (newRoom: Room) => {
      state.rooms.push(newRoom);
      state.currentRoomId = newRoom.id;
      loadRoomView();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    eventBus.on('room-updated', () => {
      loadRoomView();
    });

    eventBus.on('bestow-favor', ({ art }: { art: Artwork }) => {
      const currentUser = { id: 'user', name: 'You', tag: 'you', role: 'Lead Designer', avatarColor: '#06b6d4', avatarEmoji: '🧑' };
      prestigeManager.grantCuratorFavor(art, currentUser);
      loadRoomView();
    });

    eventBus.on('reputation-action', ({ userId, points, reason }: { userId: string; points: number; reason: string }) => {
      prestigeManager.addReputation(userId, points, reason);
    });

    eventBus.on('reputation-changed', ({ user }: { user: any }) => {
      if (user.id === 'user') {
        const repEl = document.getElementById('header-rep-val');
        if (repEl) repEl.textContent = `${user.rep} REP`;
        const sideRepEl = document.getElementById('sidebar-rep-val');
        if (sideRepEl) sideRepEl.textContent = `${user.rep} REP`;
      }
    });

    eventBus.on('trigger-firework', ({ emoji }: { emoji: string }) => {
      emitReactionFireworks(emoji);
    });

    // View Routing Events
    eventBus.on('open-tournament', () => {
      state.currentViewMode = 'tournament';
      hideAllViewports();
      if (tournamentViewport) {
        tournamentViewport.style.display = 'block';
        battleRoyaleManager.render(tournamentViewport);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    eventBus.on('open-derivatives', ({ ticker }: { ticker?: string } = {}) => {
      state.currentViewMode = 'derivatives';
      hideAllViewports();
      if (derivativesViewport) {
        derivativesViewport.style.display = 'block';
        if (ticker) {
          derivativesManager.activeTicker = ticker;
          derivativesManager.viewMode = 'coin';
        }
        derivativesManager.render(derivativesViewport);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    eventBus.on('open-watchlist', () => {
      state.currentViewMode = 'watchlist';
      hideAllViewports();
      if (watchlistViewport) {
        watchlistViewport.style.display = 'block';
        watchlistManager.render(watchlistViewport);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    eventBus.on('open-profile', () => {
      state.currentViewMode = 'profile';
      hideAllViewports();
      if (profileViewport) {
        profileViewport.style.display = 'block';
        profileManager.render(profileViewport);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    eventBus.on('open-wallet', () => {
      state.currentViewMode = 'wallet';
      hideAllViewports();
      if (walletViewport) {
        walletViewport.style.display = 'block';
        walletManager.render(walletViewport);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    eventBus.on('exit-tournament', () => {
      state.currentViewMode = 'stream';
      hideAllViewports();
      if (masonryViewport) masonryViewport.style.display = 'flex';
      loadRoomView();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    // Initial view render and subsystem boot
    loadRoomView();
    if (masonryGridContainer) {
      setupPeerSimulator(getCurrentRoom, eventBus, () => masonryGridContainer, inspectionManager, prestigeManager);
    }
    setupModalSystem(eventBus, () => state.rooms, getCurrentRoom, inspectionManager, prestigeManager);
  }, []);

  return (
    <div id="app" className="app-root">
      {/* Ambient Dynamic Theme Glow */}
      <div className="ambient-glow" id="ambient-glow" />

      {/* Live Multiplayer Floating Cursors Layer */}
      <div className="multiplayer-cursors-layer" id="multiplayer-cursors-layer" />

      {/* Top Room Theme Header */}
      <header className="room-top-header" id="room-top-header" />

      {/* Left Navigation Sidebar Hub */}
      <aside className="app-left-sidebar" id="app-left-sidebar" />

      {/* Floating Live Multiplayer Toast Container */}
      <div className="multiplayer-toast-container" id="multiplayer-toast-container" />

      {/* Main Live Masonry Grid Area */}
      <main className="masonry-viewport" id="masonry-viewport">
        {/* Live Incoming Activity Bar */}
        <div className="live-activity-bar" id="live-activity-bar" style={{ display: 'none' }} />

        {/* Masonry Grid Container */}
        <div className="masonry-grid" id="masonry-grid" />
      </main>

      {/* Battle Royale Tournament Arena Viewport */}
      <section className="tournament-arena-viewport" id="tournament-arena-viewport" style={{ display: 'none' }} />

      {/* Pump Derivatives ($MC) Exchange Viewport */}
      <section className="derivatives-exchange-viewport" id="derivatives-exchange-viewport" style={{ display: 'none' }} />

      {/* Watchlist Viewport */}
      <section className="watchlist-viewport" id="watchlist-viewport" style={{ display: 'none' }} />

      {/* User Profile Viewport */}
      <section className="profile-viewport" id="profile-viewport" style={{ display: 'none' }} />

      {/* Studio Web3 Wallet Viewport */}
      <section className="wallet-viewport" id="wallet-viewport" style={{ display: 'none' }} />

      {/* Right Sidebar Hub (Live Audio Stage & Chat Stream) */}
      <aside className="app-right-sidebar side-chat-drawer" id="side-chat-drawer" />

      {/* Floating Bottom Creation Dock */}
      <footer className="floating-dock-wrapper" id="floating-dock-wrapper" />

      {/* Modals Container */}
      <div id="modal-root" />
    </div>
  );
}
