'use client';

/**
 * DreamBees Rooms - Global Command Palette (Cmd+K) & Vim/Linear Navigation Engine
 * High-velocity keyboard-driven routing and platform action executor.
 */

import React, { useEffect, useState, useRef, useMemo } from 'react';
import { ROUTES } from '../lib/routes';
import { navigateTo } from '../lib/navigation';
import { SoundFx } from './soundFx';
import { useAppContext } from '../context/AppContext';

interface CommandItem {
  id: string;
  category: 'Navigate' | 'Tokens' | 'Rooms' | 'Actions';
  icon: string;
  title: string;
  subtitle?: string;
  shortcut?: string;
  action: () => void;
}

export function CommandPalette() {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [showShortcutsHelp, setShowShortcutsHelp] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const lastKeyRef = useRef<{ key: string; time: number } | null>(null);

  const { eventBus, walletManager } = useAppContext();

  // Define commands catalog
  const commands: CommandItem[] = useMemo(() => [
    // 1. Navigation
    {
      id: 'nav-stream',
      category: 'Navigate',
      icon: '🌐',
      title: 'Go to Live Style Stream',
      subtitle: 'Global public latent stream',
      shortcut: 'G S',
      action: () => navigateTo(ROUTES.room('mainstream')),
    },
    {
      id: 'nav-tournament',
      category: 'Navigate',
      icon: '🏆',
      title: 'Go to Battle Royale Arena',
      subtitle: 'Single elimination latent clash',
      shortcut: 'G T',
      action: () => navigateTo(ROUTES.tournament()),
    },
    {
      id: 'nav-ladder',
      category: 'Navigate',
      icon: '🏆',
      title: 'Go to Global ELO Ladder',
      subtitle: 'Official 7-division ranked standings',
      shortcut: 'G L',
      action: () => navigateTo(ROUTES.tournamentLeaderboard()),
    },
    {
      id: 'nav-career',
      category: 'Navigate',
      icon: '📊',
      title: 'Go to Ranked Career & Match VODs',
      subtitle: 'Session ELO velocity and match replays',
      shortcut: 'G C',
      action: () => navigateTo(ROUTES.tournamentCareer()),
    },
    {
      id: 'nav-watchlist',
      category: 'Navigate',
      icon: '⭐',
      title: 'Go to Watchlist & Bookmarks',
      subtitle: 'Starred coins and saved artworks',
      shortcut: 'G B',
      action: () => navigateTo(ROUTES.watchlist()),
    },
    {
      id: 'nav-wallet',
      category: 'Navigate',
      icon: '💼',
      title: 'Go to Web3 Studio Treasury',
      subtitle: 'Solana vault and ledger',
      shortcut: 'G W',
      action: () => navigateTo(ROUTES.wallet()),
    },
    {
      id: 'nav-profile',
      category: 'Navigate',
      icon: '👤',
      title: 'Go to Creator Portfolio',
      subtitle: '@LeadDesigner studio profile',
      shortcut: 'G P',
      action: () => navigateTo(ROUTES.userProfile('LeadDesigner')),
    },

    // 2. Tokens
    {
      id: 'tok-qcat',
      category: 'Tokens',
      icon: '🐱',
      title: 'Trade $QCAT — Quantum Cat',
      subtitle: '$148K MC • +42.8% • Live Terminal',
      action: () => navigateTo(ROUTES.derivativeToken('qcat')),
    },
    {
      id: 'tok-ai',
      category: 'Tokens',
      icon: '🧠',
      title: 'Trade $AI — Latent Mind',
      subtitle: '$310K MC • +18.4% • Live Terminal',
      action: () => navigateTo(ROUTES.derivativeToken('ai')),
    },
    {
      id: 'tok-orchid',
      category: 'Tokens',
      icon: '🌸',
      title: 'Trade $ORCHID — Biomorphic Bloom',
      subtitle: '$89K MC • +9.1% • Live Terminal',
      action: () => navigateTo(ROUTES.derivativeToken('orchid')),
    },
    {
      id: 'tok-press',
      category: 'Tokens',
      icon: '📰',
      title: 'Trade $PRESS — Cyber Editorial',
      subtitle: '$54K MC • +5.2% • Live Terminal',
      action: () => navigateTo(ROUTES.derivativeToken('press')),
    },

    // 3. Collaborative Style Rooms
    {
      id: 'room-alpha',
      category: 'Rooms',
      icon: '👥',
      title: 'Alpha Syndicate Room',
      subtitle: 'High-contrast typography and posters',
      action: () => navigateTo(ROUTES.room('group-alpha')),
    },
    {
      id: 'room-3d',
      category: 'Rooms',
      icon: '🎮',
      title: 'Unreal 3D Mech Room',
      subtitle: 'Octane photoreal hard-surface renders',
      action: () => navigateTo(ROUTES.room('group-3d')),
    },
    {
      id: 'room-cyber',
      category: 'Rooms',
      icon: '🌆',
      title: 'Cyber Renaissance Room',
      subtitle: 'Gilded synthwave architecture',
      action: () => navigateTo(ROUTES.room('group-cyber')),
    },
    {
      id: 'room-elena',
      category: 'Rooms',
      icon: '🔒',
      title: 'Elena Vance Sandbox',
      subtitle: 'Biomorphic orchid research lab',
      action: () => navigateTo(ROUTES.room('silo-elena')),
    },

    // 4. Studio Actions
    {
      id: 'act-deposit',
      category: 'Actions',
      icon: '⚡',
      title: 'Deposit $100 Liquidity',
      subtitle: 'Instant Solana treasury top-up',
      action: () => {
        walletManager?.deposit(100);
        SoundFx.playSuccess();
      },
    },
    {
      id: 'act-dock-focus',
      category: 'Actions',
      icon: '🎨',
      title: 'Focus Creation Dock',
      subtitle: 'Type custom latent prompt',
      action: () => {
        const input = document.querySelector('#dock-prompt-input') as HTMLInputElement | null;
        if (input) {
          input.focus();
          input.scrollIntoView({ behavior: 'smooth' });
        }
      },
    },
  ], [walletManager]);

  // Filter commands
  const filteredCommands = useMemo(() => {
    if (!search.trim()) return commands;
    const q = search.toLowerCase();
    return commands.filter(c => 
      c.title.toLowerCase().includes(q) ||
      (c.subtitle && c.subtitle.toLowerCase().includes(q)) ||
      c.category.toLowerCase().includes(q)
    );
  }, [commands, search]);

  // Reset selected index when search changes
  useEffect(() => {
    setSelectedIndex(0);
  }, [search]);

  // Global keydown listeners: Cmd+K, G-sequences, Esc
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      const isInput = activeEl?.tagName === 'INPUT' || activeEl?.tagName === 'TEXTAREA';

      // 1. Toggle Command Palette with Cmd+K or Ctrl+K
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        SoundFx.playPop();
        setIsOpen(prev => !prev);
        setShowShortcutsHelp(false);
        return;
      }

      // 2. If palette is open: Handle arrow keys, enter, esc
      if (isOpen) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setIsOpen(false);
          return;
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setSelectedIndex(i => (i + 1) % filteredCommands.length);
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          setSelectedIndex(i => (i - 1 + filteredCommands.length) % filteredCommands.length);
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          const target = filteredCommands[selectedIndex];
          if (target) {
            SoundFx.playPop();
            setIsOpen(false);
            target.action();
          }
          return;
        }
        return;
      }

      // 3. Vim / Linear sequential navigation (only when not typing in an input)
      if (!isInput) {
        const now = Date.now();
        const key = e.key.toLowerCase();

        // Check for '?' key to open shortcuts cheat sheet
        if (e.key === '?') {
          e.preventDefault();
          SoundFx.playPop();
          setShowShortcutsHelp(prev => !prev);
          return;
        }

        // Sequential 'g' prefix
        if (key === 'g') {
          lastKeyRef.current = { key: 'g', time: now };
          return;
        }

        if (lastKeyRef.current && (now - lastKeyRef.current.time) < 1000) {
          if (lastKeyRef.current.key === 'g') {
            if (key === 's') {
              e.preventDefault();
              navigateTo(ROUTES.room('mainstream'));
            } else if (key === 't') {
              e.preventDefault();
              navigateTo(ROUTES.tournament());
            } else if (key === 'w') {
              e.preventDefault();
              navigateTo(ROUTES.wallet());
            } else if (key === 'b') {
              e.preventDefault();
              navigateTo(ROUTES.watchlist());
            } else if (key === 'p') {
              e.preventDefault();
              navigateTo(ROUTES.userProfile('LeadDesigner'));
            }
          }
          lastKeyRef.current = null;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, filteredCommands, selectedIndex]);

  // Focus input on open
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 50);
    } else {
      setSearch('');
    }
  }, [isOpen]);

  // EventBus trigger listener
  useEffect(() => {
    const handleOpen = () => {
      SoundFx.playPop();
      setIsOpen(true);
    };
    eventBus.on('open-command-palette', handleOpen);
    return () => eventBus.off('open-command-palette', handleOpen);
  }, [eventBus]);

  if (!isOpen && !showShortcutsHelp) return null;

  return (
    <div className="cmd-palette-backdrop" onClick={() => { setIsOpen(false); setShowShortcutsHelp(false); }}>
      {/* 1. Command Palette Modal */}
      {isOpen && (
        <div className="cmd-palette-modal" onClick={e => e.stopPropagation()}>
          {/* Header Search Input */}
          <div className="cmd-palette-search-row">
            <span className="cmd-search-icon">🔍</span>
            <input
              ref={inputRef}
              type="text"
              className="cmd-palette-input"
              placeholder="Type a command, room, coin, or navigate... (↑↓ to navigate)"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
            <span className="cmd-esc-badge">ESC</span>
          </div>

          {/* Results List */}
          <div className="cmd-palette-list" ref={listRef}>
            {filteredCommands.length === 0 ? (
              <div className="cmd-palette-empty">No results found for "{search}"</div>
            ) : (
              filteredCommands.map((item, idx) => {
                const isSelected = idx === selectedIndex;
                return (
                  <div
                    key={item.id}
                    className={`cmd-palette-item ${isSelected ? 'selected' : ''}`}
                    onClick={() => {
                      SoundFx.playPop();
                      setIsOpen(false);
                      item.action();
                    }}
                    onMouseEnter={() => setSelectedIndex(idx)}
                  >
                    <span className="cmd-item-icon">{item.icon}</span>
                    <div className="cmd-item-info">
                      <span className="cmd-item-title">{item.title}</span>
                      {item.subtitle && <span className="cmd-item-subtitle">{item.subtitle}</span>}
                    </div>
                    <div className="cmd-item-meta">
                      <span className="cmd-category-tag">{item.category}</span>
                      {item.shortcut && <span className="cmd-shortcut-key">{item.shortcut}</span>}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer Shortcuts Bar */}
          <div className="cmd-palette-footer">
            <span className="cmd-footer-hint"><b>↵</b> Select</span>
            <span className="cmd-footer-hint"><b>↑↓</b> Navigate</span>
            <span className="cmd-footer-hint"><b>ESC</b> Close</span>
            <span className="cmd-footer-hint"><b>?</b> Shortcuts Cheat Sheet</span>
          </div>
        </div>
      )}

      {/* 2. Keyboard Shortcuts Cheat Sheet Modal */}
      {showShortcutsHelp && (
        <div className="cmd-shortcuts-help-modal" onClick={e => e.stopPropagation()}>
          <div className="cmd-shortcuts-header">
            <h2>⌨️ DreamBees High-Velocity Keyboard Shortcuts</h2>
            <button className="cmd-close-btn" onClick={() => setShowShortcutsHelp(false)}>✕</button>
          </div>
          <div className="cmd-shortcuts-grid">
            <div className="shortcut-row"><span className="key-cap">⌘ K</span> Universal Command Palette</div>
            <div className="shortcut-row"><span className="key-cap">G S</span> Jump to Live Stream</div>
            <div className="shortcut-row"><span className="key-cap">G T</span> Jump to Tournament Arena</div>
            <div className="shortcut-row"><span className="key-cap">G B</span> Jump to Watchlist & Bookmarks</div>
            <div className="shortcut-row"><span className="key-cap">G W</span> Jump to Web3 Studio Wallet</div>
            <div className="shortcut-row"><span className="key-cap">G P</span> Jump to Creator Portfolio</div>
            <div className="shortcut-row"><span className="key-cap">?</span> Open this Shortcuts Guide</div>
            <div className="shortcut-row"><span className="key-cap">ESC</span> Dismiss Modals & Return to Room</div>
          </div>
        </div>
      )}
    </div>
  );
}
