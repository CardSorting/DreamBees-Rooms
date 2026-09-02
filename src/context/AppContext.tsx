'use client';

/**
 * DreamBees Rooms - Global Substrate Application Context
 * Preserves Web3 wallet balance, Spaces live audio stage, peer simulation,
 * and market liquidity across route transitions.
 */

import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { ROOMS } from '../data/roomsData';
import { Room, Artwork, IEventBus } from '../types/index';
import { InspectionManager } from '../components/inspectionManager';
import { PrestigeManager } from '../components/prestigeManager';
import { BattleRoyaleManager } from '../components/battleRoyaleManager';
import { DerivativesManager } from '../components/derivativesManager';
import { WatchlistManager } from '../components/watchlistManager';
import { ProfileManager } from '../components/profileManager';
import { WalletManager } from '../components/walletManager';
import { getGlobalEventBus as getEventBus } from '../lib/eventBus';

export interface AppContextType {
  eventBus: IEventBus;
  rooms: Room[];
  currentRoomId: string;
  setCurrentRoomId: (id: string) => void;
  getRoom: (slugOrId: string) => Room;
  getCurrentRoom: () => Room;
  addRoom: (newRoom: Room) => void;
  inspectionManager: InspectionManager;
  prestigeManager: PrestigeManager;
  derivativesManager: DerivativesManager;
  battleRoyaleManager: BattleRoyaleManager;
  watchlistManager: WatchlistManager;
  profileManager: ProfileManager;
  walletManager: WalletManager;
}

const AppContext = createContext<AppContextType | null>(null);

function emitReactionFireworks(emoji = '🔥'): void {
  if (typeof window === 'undefined') return;
  if (emoji === '🏆') return;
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
    setTimeout(() => particle.remove(), 2400);
  }
}

export function AppContextProvider({ children }: { children: React.ReactNode }) {
  const [rooms, setRooms] = useState<Room[]>(() => [...ROOMS]);
  const [currentRoomId, setCurrentRoomId] = useState<string>(() => ROOMS[0].id);

  const eventBusRef = useRef<IEventBus>(getEventBus());
  const inspectionManagerRef = useRef<InspectionManager | null>(null);
  const prestigeManagerRef = useRef<PrestigeManager | null>(null);
  const derivativesManagerRef = useRef<DerivativesManager | null>(null);
  const battleRoyaleManagerRef = useRef<BattleRoyaleManager | null>(null);
  const watchlistManagerRef = useRef<WatchlistManager | null>(null);
  const profileManagerRef = useRef<ProfileManager | null>(null);
  const walletManagerRef = useRef<WalletManager | null>(null);

  const roomsRef = useRef<Room[]>(rooms);
  roomsRef.current = rooms;
  const currentRoomIdRef = useRef<string>(currentRoomId);
  currentRoomIdRef.current = currentRoomId;

  if (!inspectionManagerRef.current) {
    const bus = eventBusRef.current;
    const inspection = new InspectionManager(bus);
    const prestige = new PrestigeManager(bus);
    const derivatives = new DerivativesManager(bus, prestige);
    const getCurrentRoomFn = () => {
      const found = roomsRef.current.find(r => r.id === currentRoomIdRef.current || r.name === currentRoomIdRef.current);
      return found || roomsRef.current[0];
    };
    const battleRoyale = new BattleRoyaleManager(bus, prestige, getCurrentRoomFn);
    const watchlist = new WatchlistManager(bus, derivatives);
    const profile = new ProfileManager(bus, prestige, derivatives);
    const wallet = new WalletManager(bus, derivatives, prestige);
    derivatives.walletManager = wallet;

    inspectionManagerRef.current = inspection;
    prestigeManagerRef.current = prestige;
    derivativesManagerRef.current = derivatives;
    battleRoyaleManagerRef.current = battleRoyale;
    watchlistManagerRef.current = watchlist;
    profileManagerRef.current = profile;
    walletManagerRef.current = wallet;
  }

  const getRoom = (slugOrId: string): Room => {
    const clean = (slugOrId || '').toLowerCase();
    const found = roomsRef.current.find(r => r.id.toLowerCase() === clean || (r.name && r.name.toLowerCase() === clean));
    return found || roomsRef.current[0];
  };

  const getCurrentRoom = (): Room => {
    return getRoom(currentRoomIdRef.current);
  };

  const addRoom = (newRoom: Room) => {
    setRooms(prev => {
      if (prev.some(r => r.id === newRoom.id)) return prev;
      return [...prev, newRoom];
    });
    setCurrentRoomId(newRoom.id);
  };

  useEffect(() => {
    const bus = eventBusRef.current;
    const prestige = prestigeManagerRef.current;

    const handleFavor = ({ art }: { art: Artwork }) => {
      if (!art || !prestige) return;
      const currentUser = { id: 'user', name: 'You', tag: 'you', role: 'Lead Designer', avatarColor: '#06b6d4', avatarEmoji: '🧑' };
      prestige.grantCuratorFavor(art, currentUser);
    };

    const handleRepAction = ({ userId, points, reason }: { userId: string; points: number; reason: string }) => {
      prestige?.addReputation(userId, points, reason);
    };

    const handleFirework = ({ emoji }: { emoji: string }) => {
      emitReactionFireworks(emoji);
    };

    const handleCreateRoom = (newRoom: Room) => {
      addRoom(newRoom);
    };

    const handlePublishMainstream = ({ art, category, note }: { art: Artwork; category?: string; note?: string }) => {
      setRooms(prevRooms => {
        const mainstreamIndex = prevRooms.findIndex(r => r.id === 'mainstream');
        if (mainstreamIndex === -1) return prevRooms;
        const updated = [...prevRooms];
        const mainstream = { ...updated[mainstreamIndex] };
        const artworks = [...(mainstream.artworks || [])];
        if (!artworks.some(a => a.id === art.id)) {
          artworks.unshift(art);
        }
        mainstream.artworks = artworks;
        updated[mainstreamIndex] = mainstream;
        return updated;
      });

      bus.emit('incoming-peer-chat', {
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
    };

    bus.on('bestow-favor', handleFavor);
    bus.on('reputation-action', handleRepAction);
    bus.on('trigger-firework', handleFirework);
    bus.on('create-room-confirmed', handleCreateRoom);
    bus.on('art-published-to-mainstream', handlePublishMainstream);

    return () => {
      bus.off('bestow-favor', handleFavor);
      bus.off('reputation-action', handleRepAction);
      bus.off('trigger-firework', handleFirework);
      bus.off('create-room-confirmed', handleCreateRoom);
      bus.off('art-published-to-mainstream', handlePublishMainstream);
    };
  }, []);

  const value: AppContextType = {
    eventBus: eventBusRef.current,
    rooms,
    currentRoomId,
    setCurrentRoomId,
    getRoom,
    getCurrentRoom,
    addRoom,
    inspectionManager: inspectionManagerRef.current!,
    prestigeManager: prestigeManagerRef.current!,
    derivativesManager: derivativesManagerRef.current!,
    battleRoyaleManager: battleRoyaleManagerRef.current!,
    watchlistManager: watchlistManagerRef.current!,
    profileManager: profileManagerRef.current!,
    walletManager: walletManagerRef.current!,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useAppContext(): AppContextType {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useAppContext must be used within an AppContextProvider');
  }
  return ctx;
}
