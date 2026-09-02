/**
 * DreamBees Rooms - Main Application Orchestrator
 * Coordinates Room Themes, Live Masonry Grid Stream with In-Stream Project Filter & Ranking,
 * Floating Creation Dock, and Google Meet Style Side Chat.
 */

import { ROOMS } from './data/roomsData';
import { renderRoomHeader } from './components/roomHeader';
import { renderLeftSidebar } from './components/leftSidebar';
import { renderMasonryGrid } from './components/masonryGrid';
import { renderFloatingBar } from './components/floatingBar';
import { setupSideChat } from './components/sideChat';
import { executeGeneration } from './components/generationEngine';
import { setupPeerSimulator } from './components/peerSimulator';
import { setupModalSystem } from './components/modalViews';
import { InspectionManager } from './components/inspectionManager';
import { PrestigeManager } from './components/prestigeManager';
import { BattleRoyaleManager } from './components/battleRoyaleManager';
import { DerivativesManager } from './components/derivativesManager';
import { WatchlistManager } from './components/watchlistManager';
import { ProfileManager } from './components/profileManager';
import { Room, Artwork, IEventBus } from './types/index';

// Event Bus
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
    this.listeners[event] = this.listeners[event].filter(cb => cb !== callback);
  }

  emit(event: string, data?: any): void {
    if (!this.listeners[event]) return;
    this.listeners[event].forEach(cb => cb(data));
  }
}

// App State
const state: {
  rooms: Room[];
  currentRoomId: string;
  activeProjectFilter: string;
  activeSortOrder: string;
  currentViewMode: 'stream' | 'tournament' | 'derivatives' | 'watchlist' | 'profile';
} = {
  rooms: [...ROOMS],
  currentRoomId: ROOMS[0].id,
  activeProjectFilter: 'all',
  activeSortOrder: 'incoming',
  currentViewMode: 'stream'
};

const eventBus = new EventBus();

function getCurrentRoom(): Room {
  return state.rooms.find(r => r.id === state.currentRoomId) || state.rooms[0];
}

function getFilteredAndSortedArtworks(): Artwork[] {
  const room = getCurrentRoom();
  return [...(room.artworks || [])];
}

// DOM Elements
const topHeaderContainer = document.getElementById('room-top-header');
const leftSidebarContainer = document.getElementById('app-left-sidebar');
const masonryGridContainer = document.getElementById('masonry-grid');
const floatingDockContainer = document.getElementById('floating-dock-wrapper');
const sideChatContainer = document.getElementById('side-chat-drawer');

// --------------------------------------------------------------------------
// 1. Mount Current Room
// --------------------------------------------------------------------------
function loadRoomView(): void {
  const currentRoom = getCurrentRoom();
  const visibleArtworks = getFilteredAndSortedArtworks();

  // 1. Render Top Sticky Header
  if (topHeaderContainer) {
    renderRoomHeader(topHeaderContainer, currentRoom, state.rooms, eventBus);
  }

  // 1b. Render Left Navigation Sidebar Hub
  if (leftSidebarContainer) {
    renderLeftSidebar(leftSidebarContainer, currentRoom, eventBus);
  }

  // 2. Render Live Masonry Grid
  if (masonryGridContainer) {
    renderMasonryGrid(masonryGridContainer, visibleArtworks, eventBus);
  }

  // 3. Render Floating Creation Dock
  if (floatingDockContainer) {
    renderFloatingBar(floatingDockContainer, currentRoom, eventBus);
  }

  // 5. Render Google Meet Style Side Chat Bar
  if (sideChatContainer) {
    setupSideChat(sideChatContainer, currentRoom, eventBus);
  }
}

// --------------------------------------------------------------------------
// 2. Setup Global App Events
// --------------------------------------------------------------------------
function setupAppEvents(prestigeManager: PrestigeManager): void {
  // Room Switch
  eventBus.on('switch-room', ({ roomId }: { roomId: string }) => {
    state.currentRoomId = roomId;
    state.activeProjectFilter = 'all';
    state.activeSortOrder = 'incoming';
    loadRoomView();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // Filter by Project
  eventBus.on('filter-project', ({ filter }: { filter: string }) => {
    state.activeProjectFilter = filter;
    loadRoomView();
  });

  // Sort Stream
  eventBus.on('sort-stream', ({ sort }: { sort: string }) => {
    state.activeSortOrder = sort;
    loadRoomView();
  });

  // Start Generation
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
        gridContainer: masonryGridContainer
      });
    }
  });

  // Art Generated Event
  eventBus.on('art-generated', () => {
    loadRoomView();
  });

  // Explicit Publish / Share to All-Team Mainstream with Category Label
  eventBus.on('art-published-to-mainstream', ({ art, category, note }: { art: Artwork; room?: Room; category?: string; note?: string }) => {
    const mainstreamRoom = state.rooms.find(r => r.id === 'mainstream');
    if (mainstreamRoom) {
      if (!mainstreamRoom.artworks) mainstreamRoom.artworks = [];
      if (!mainstreamRoom.artworks.some(a => a.id === art.id)) {
        mainstreamRoom.artworks.unshift(art);
      }
    }

    loadRoomView();

    // Broadcast announcement into Side Chat
    eventBus.emit('incoming-peer-chat', {
      peer: {
        name: art.author?.name || 'You',
        tag: art.author?.tag || 'you',
        role: 'Lead Designer',
        isSelf: art.author?.isSelf,
        avatarColor: art.author?.avatarColor || '#06b6d4',
        avatarEmoji: art.author?.avatarEmoji || '🧑'
      },
      text: `🚀 Published Art #${art.id} to All-Team Mainstream under [${category || 'General'}]${note ? ` — "${note}"` : ''}!`,
      linkedArtId: art.id
    });
  });

  // Custom Room Created
  eventBus.on('create-room-confirmed', (newRoom: Room) => {
    state.rooms.push(newRoom);
    state.currentRoomId = newRoom.id;
    loadRoomView();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // Room Updated (e.g. from DNA tuner)
  eventBus.on('room-updated', () => {
    loadRoomView();
  });

  // Bestow Director Favor Action
  eventBus.on('bestow-favor', ({ art }: { art: Artwork }) => {
    const currentUser = { id: 'user', name: 'You', tag: 'you', role: 'Lead Designer', avatarColor: '#06b6d4', avatarEmoji: '🧑' };
    prestigeManager.grantCuratorFavor(art, currentUser);
    loadRoomView();
  });

  // Reputation Action
  eventBus.on('reputation-action', ({ userId, points, reason }: { userId: string; points: number; reason: string }) => {
    prestigeManager.addReputation(userId, points, reason);
  });

  // Update reputation display in left sidebar and header
  eventBus.on('reputation-changed', ({ user }: { user: any }) => {
    if (user.id === 'user') {
      const repEl = document.getElementById('header-rep-val');
      if (repEl) repEl.textContent = `${user.rep} REP`;
      const sideRepEl = document.getElementById('sidebar-rep-val');
      if (sideRepEl) sideRepEl.textContent = `${user.rep} REP`;
    }
  });

  // Reaction Fireworks Emitter
  eventBus.on('trigger-firework', ({ emoji }: { emoji: string }) => {
    emitReactionFireworks(emoji);
  });
}

function emitReactionFireworks(emoji = '🔥'): void {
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

const masonryViewport = document.getElementById('masonry-viewport');
const tournamentViewport = document.getElementById('tournament-arena-viewport');
const derivativesViewport = document.getElementById('derivatives-exchange-viewport');
const watchlistViewport = document.getElementById('watchlist-viewport');
const profileViewport = document.getElementById('profile-viewport');

// --------------------------------------------------------------------------
// 3. App Initialization
// --------------------------------------------------------------------------
function init(): void {
  const inspectionManager = new InspectionManager(eventBus);
  const prestigeManager = new PrestigeManager(eventBus);
  const derivativesManager = new DerivativesManager(eventBus, prestigeManager);
  const battleRoyaleManager = new BattleRoyaleManager(eventBus, prestigeManager, getCurrentRoom);
  const watchlistManager = new WatchlistManager(eventBus, derivativesManager);
  const profileManager = new ProfileManager(eventBus, prestigeManager, derivativesManager);

  function hideAllViewports(): void {
    if (masonryViewport) masonryViewport.style.display = 'none';
    if (tournamentViewport) tournamentViewport.style.display = 'none';
    if (derivativesViewport) derivativesViewport.style.display = 'none';
    if (watchlistViewport) watchlistViewport.style.display = 'none';
    if (profileViewport) profileViewport.style.display = 'none';
  }

  // 1. Open Battle Royale Tournament View
  eventBus.on('open-tournament', () => {
    state.currentViewMode = 'tournament';
    hideAllViewports();
    if (tournamentViewport) {
      tournamentViewport.style.display = 'block';
      battleRoyaleManager.render(tournamentViewport);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // 2. Open Dedicated Standalone Pump Derivatives ($MC) Exchange View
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

  // 3. Open Watchlist View
  eventBus.on('open-watchlist', () => {
    state.currentViewMode = 'watchlist';
    hideAllViewports();
    if (watchlistViewport) {
      watchlistViewport.style.display = 'block';
      watchlistManager.render(watchlistViewport);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // 4. Open Profile View
  eventBus.on('open-profile', () => {
    state.currentViewMode = 'profile';
    hideAllViewports();
    if (profileViewport) {
      profileViewport.style.display = 'block';
      profileManager.render(profileViewport);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // 5. Exit to Main Style Rooms Stream View
  eventBus.on('exit-tournament', () => {
    state.currentViewMode = 'stream';
    hideAllViewports();
    if (masonryViewport) masonryViewport.style.display = 'flex';
    loadRoomView();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  loadRoomView();
  setupAppEvents(prestigeManager);
  if (masonryGridContainer) {
    setupPeerSimulator(getCurrentRoom, eventBus, () => masonryGridContainer, inspectionManager, prestigeManager);
  }
  setupModalSystem(eventBus, () => state.rooms, getCurrentRoom, inspectionManager, prestigeManager);
}

if (typeof window !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
}
