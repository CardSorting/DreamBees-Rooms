'use client';

/**
 * DreamBees Rooms - Ranked Freestyle Challenge Page View
 * Dedicated unique page for selecting an artwork from the player's collection/rooms
 * to submit into the single elimination ranked bracket.
 */

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAppContext } from '../../context/AppContext';
import { ROUTES } from '../../lib/routes';
import { Artwork } from '../../types/index';
import { SoundFx } from '../soundFx';

export function RankedFreestyleView() {
  const router = useRouter();
  const { battleRoyaleManager, walletManager, rooms, currentRoomId, eventBus } = useAppContext();

  // Aggregate all unique artworks across rooms
  const allArtworks: Artwork[] = [];
  rooms.forEach((r) => {
    if (r.artworks) {
      r.artworks.forEach((a) => {
        if (!allArtworks.some((existing) => existing.id === a.id)) {
          allArtworks.push(a);
        }
      });
    }
  });

  const [selectedArt, setSelectedArt] = useState<Artwork>(() => {
    return allArtworks[0] || {
      id: '101',
      title: 'Bioluminescent Orchid',
      prompt: 'biomorphic cybernetic orchid with liquid chrome pistil, 8k render',
      image: '/assets/biomorphic_orchid_1788289722363.jpg',
      author: { id: 'user', name: 'You', tag: 'you', role: 'Lead Designer' }
    };
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRoomFilter, setSelectedRoomFilter] = useState<string>('all');

  const walletState = walletManager ? walletManager.getWalletState() : null;
  const creditsBalance = walletState ? Math.round(walletState.cashBalanceUsd) : 2450;

  // Filter artworks
  const filteredArtworks = allArtworks.filter((art) => {
    const matchesSearch = searchQuery === '' ||
      (art.title && art.title.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (art.prompt && art.prompt.toLowerCase().includes(searchQuery.toLowerCase()));

    if (selectedRoomFilter === 'all') return matchesSearch;
    const room = rooms.find((r) => r.id === selectedRoomFilter);
    const inRoom = room?.artworks?.some((a) => a.id === art.id);
    return matchesSearch && inRoom;
  });

  const handleSelectArt = (art: Artwork) => {
    setSelectedArt(art);
    SoundFx.playPop();
  };

  const handleLockInAndEnter = () => {
    if (!selectedArt) return;

    if (battleRoyaleManager && battleRoyaleManager.bracket?.quarterFinals[0]?.playerA) {
      battleRoyaleManager.bracket.quarterFinals[0].playerA.card = {
        id: selectedArt.id,
        prompt: selectedArt.prompt,
        image: selectedArt.image
      };
      battleRoyaleManager.bracket.quarterFinals[0].playerA.aestheticScore = '95/100';

      if (walletManager) {
        walletManager.cashBalanceUsd = Math.max(0, walletManager.cashBalanceUsd - 100);
        walletManager.transactions.unshift({
          id: `tx-freestyle-${Date.now()}`,
          type: 'gas',
          typeLabel: 'Tournament Entry',
          description: `Ranked Challenge Entry: Freestyle Submission (${selectedArt.title || 'Studio Art'})`,
          amountUsd: 100,
          isPositive: false,
          status: 'confirmed',
          timestamp: 'Just now',
          txHash: `0x${Math.random().toString(16).substring(2, 10)}`
        });
      }

      SoundFx.playSuccess();
      eventBus.emit('trigger-firework', { emoji: '🏆' });
    }

    router.push(ROUTES.tournamentRanked('clash'));
  };

  return (
    <div className="tournament-arena-viewport tournament-hub-viewport">
      <div className="tournament-hub-wrapper">
        {/* 1. Top Navigation Bar */}
        <div className="tournament-hub-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <Link href={ROUTES.tournament()} className="back-to-hub-btn">
              <span>←</span> Back to Tournament Hub
            </Link>

            {/* Mode Switcher */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Link
                href={ROUTES.tournamentRankedTheme()}
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: '12px',
                  fontWeight: 700,
                  padding: '6px 14px',
                  borderRadius: '8px',
                  background: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  color: 'var(--text-secondary)',
                  textDecoration: 'none'
                }}
              >
                🎨 1. Themed Challenge
              </Link>
              <span style={{
                fontFamily: 'var(--font-display)',
                fontSize: '12px',
                fontWeight: 800,
                padding: '6px 14px',
                borderRadius: '8px',
                background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.3), rgba(239, 68, 68, 0.3))',
                border: '1px solid rgba(251, 191, 36, 0.6)',
                color: '#ffffff',
                boxShadow: '0 2px 10px rgba(245, 158, 11, 0.3)'
              }}>
                🖼️ 2. Freestyle Challenge (Active)
              </span>
              <Link
                href={ROUTES.tournamentRanked('clash')}
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: '12px',
                  fontWeight: 700,
                  padding: '6px 14px',
                  borderRadius: '8px',
                  background: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  color: 'var(--text-secondary)',
                  textDecoration: 'none'
                }}
              >
                ⚔️ 3. Live Match Arena
              </Link>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div className="quick-stat-pill credits-pill">
              <span>🪙</span>
              <span>Available: <strong>{creditsBalance.toLocaleString()} Credits</strong></span>
            </div>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontFamily: 'var(--font-mono)',
              fontSize: '11.5px',
              fontWeight: 800,
              color: '#fbbf24',
              background: 'rgba(251, 191, 36, 0.12)',
              border: '1px solid rgba(251, 191, 36, 0.35)',
              padding: '6px 14px',
              borderRadius: 'var(--radius-full)'
            }}>
              <span>💰</span> 100 CREDITS ENTRY FEE
            </div>
          </div>
        </div>

        {/* 2. Freestyle Briefing Banner */}
        <div style={{
          background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.18) 0%, rgba(239, 68, 68, 0.18) 50%, rgba(168, 85, 247, 0.15) 100%)',
          border: '2px solid rgba(251, 191, 36, 0.4)',
          borderRadius: 'var(--radius-2xl)',
          padding: '28px 32px',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
          boxShadow: '0 12px 36px rgba(0, 0, 0, 0.5), 0 0 40px rgba(245, 158, 11, 0.2)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '11px',
                fontWeight: 900,
                color: '#fbbf24',
                letterSpacing: '0.12em',
                background: 'rgba(251, 191, 36, 0.2)',
                padding: '4px 12px',
                borderRadius: 'var(--radius-full)',
                border: '1px solid rgba(251, 191, 36, 0.5)'
              }}>
                FREESTYLE CHALLENGE POOL • ZERO CONSTRAINTS
              </span>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: '#34d399' }}>
                ● INSTANT BRACKET SEEDING
              </span>
            </div>

            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: '#fbbf24', fontWeight: 800 }}>
              🏆 PRIZE POOL: 1,500 REP + ELO BOOST
            </span>
          </div>

          <div>
            <h1 style={{
              fontFamily: 'var(--font-display)',
              fontSize: '32px',
              fontWeight: 900,
              color: '#ffffff',
              letterSpacing: '-0.02em',
              marginBottom: '8px'
            }}>
              🥋 Studio Vault: Select Any Artwork To Compete
            </h1>
            <p style={{ fontSize: '14.5px', color: '#e2e8f0', lineHeight: 1.6, maxWidth: '980px' }}>
              No theme constraints. Enter any masterpiece from your personal catalog or room galleries into the single elimination bracket. Your selected piece will face off in real-time APM voting matches with live caster commentary.
            </p>
          </div>
        </div>

        {/* 3. Selection Battlestation (2 Columns) */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: '1.4fr 1fr',
          gap: '24px'
        }}>
          {/* Left Column: Collection Grid with Filter & Search */}
          <div style={{
            background: 'var(--bg-surface-elevated)',
            border: '1px solid var(--border-medium)',
            borderRadius: 'var(--radius-2xl)',
            padding: '24px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
              <span style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '11px',
                fontWeight: 900,
                color: '#fbbf24',
                textTransform: 'uppercase',
                letterSpacing: '0.08em'
              }}>
                Your Artworks ({filteredArtworks.length}):
              </span>

              {/* Filter Controls */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <input
                  type="text"
                  placeholder="Search titles or prompts..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{
                    background: 'rgba(0,0,0,0.5)',
                    border: '1px solid rgba(255,255,255,0.15)',
                    borderRadius: 'var(--radius-full)',
                    padding: '6px 14px',
                    fontSize: '12px',
                    color: '#fff',
                    outline: 'none',
                    width: '180px'
                  }}
                />

                <select
                  value={selectedRoomFilter}
                  onChange={(e) => setSelectedRoomFilter(e.target.value)}
                  style={{
                    background: 'rgba(0,0,0,0.5)',
                    border: '1px solid rgba(255,255,255,0.15)',
                    borderRadius: 'var(--radius-full)',
                    padding: '6px 12px',
                    fontSize: '12px',
                    color: '#fff',
                    outline: 'none'
                  }}
                >
                  <option value="all">All Rooms</option>
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Grid */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
              gap: '14px',
              maxHeight: '460px',
              overflowY: 'auto',
              paddingRight: '6px'
            }}>
              {filteredArtworks.map((art) => {
                const isSelected = selectedArt?.id === art.id;
                return (
                  <div
                    key={art.id}
                    onClick={() => handleSelectArt(art)}
                    style={{
                      borderRadius: 'var(--radius-lg)',
                      overflow: 'hidden',
                      border: isSelected ? '2px solid #fbbf24' : '1px solid rgba(255, 255, 255, 0.12)',
                      background: isSelected ? 'rgba(251, 191, 36, 0.12)' : 'rgba(0, 0, 0, 0.4)',
                      boxShadow: isSelected ? '0 0 20px rgba(251, 191, 36, 0.35)' : 'none',
                      cursor: 'pointer',
                      transition: 'all 0.2s ease',
                      position: 'relative'
                    }}
                  >
                    <div style={{ width: '100%', aspectRatio: '1 / 1', overflow: 'hidden' }}>
                      <img
                        src={art.image || '/assets/biomorphic_orchid_1788289722363.jpg'}
                        alt={art.title || 'Art'}
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                          transition: 'transform 0.25s ease'
                        }}
                      />
                    </div>
                    <div style={{ padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                      <div style={{
                        fontSize: '12px',
                        fontWeight: 700,
                        color: '#ffffff',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis'
                      }}>
                        {art.title || `Creation #${art.id}`}
                      </div>
                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        fontSize: '10.5px',
                        fontFamily: 'var(--font-mono)',
                        color: '#94a3b8'
                      }}>
                        <span>{art.author?.name || 'You'}</span>
                        {isSelected ? (
                          <span style={{ color: '#fbbf24', fontWeight: 800 }}>✓ Selected</span>
                        ) : (
                          <span>Score: 94</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Column: Champion Inspection Deck */}
          <div style={{
            background: 'var(--bg-surface-elevated)',
            border: '1px solid var(--border-medium)',
            borderRadius: 'var(--radius-2xl)',
            padding: '24px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '11px',
                fontWeight: 900,
                color: '#fbbf24',
                textTransform: 'uppercase',
                letterSpacing: '0.08em'
              }}>
                Champion Candidate Dossier:
              </span>
              <span style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '11px',
                color: '#34d399',
                fontWeight: 800
              }}>
                SEEDED FOR QF #1
              </span>
            </div>

            {/* Selected Artwork Preview */}
            <div style={{
              width: '100%',
              aspectRatio: '1 / 1',
              background: '#000000',
              border: '2px solid rgba(251, 191, 36, 0.4)',
              borderRadius: 'var(--radius-xl)',
              overflow: 'hidden',
              position: 'relative',
              boxShadow: '0 8px 30px rgba(0, 0, 0, 0.6), 0 0 25px rgba(251, 191, 36, 0.25)'
            }}>
              <img
                src={selectedArt.image || '/assets/biomorphic_orchid_1788289722363.jpg'}
                alt={selectedArt.title || 'Selected Champion'}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
              <div style={{
                position: 'absolute',
                bottom: '12px',
                left: '12px',
                right: '12px',
                padding: '8px 12px',
                borderRadius: 'var(--radius-md)',
                background: 'rgba(0, 0, 0, 0.8)',
                backdropFilter: 'blur(8px)',
                border: '1px solid rgba(255, 255, 255, 0.15)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between'
              }}>
                <span style={{ fontSize: '12px', color: '#ffffff', fontWeight: 700 }}>
                  {selectedArt.title || `Creation #${selectedArt.id}`}
                </span>
                <span style={{ fontSize: '11px', color: '#fbbf24', fontFamily: 'var(--font-mono)', fontWeight: 800 }}>
                  Rating: 95/100
                </span>
              </div>
            </div>

            {/* Prompt DNA Excerpt */}
            <div style={{
              background: 'rgba(0, 0, 0, 0.4)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              borderRadius: 'var(--radius-lg)',
              padding: '12px 14px',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px'
            }}>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: '#94a3b8', textTransform: 'uppercase' }}>
                Prompt DNA:
              </div>
              <p style={{
                fontSize: '12px',
                color: '#cbd5e1',
                lineHeight: 1.4,
                margin: 0,
                maxHeight: '52px',
                overflow: 'hidden',
                textOverflow: 'ellipsis'
              }}>
                {selectedArt.prompt || 'Synthesized in Studio Room with custom diffusion weights.'}
              </p>
            </div>

            {/* Combat Stats Grid */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: '8px',
              padding: '12px',
              background: 'rgba(0, 0, 0, 0.4)',
              borderRadius: 'var(--radius-lg)',
              textAlign: 'center'
            }}>
              <div>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: '#94a3b8' }}>Aesthetic Power</div>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: '14px', fontWeight: 800, color: '#fbbf24' }}>95%</div>
              </div>
              <div>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: '#94a3b8' }}>Hype Multiplier</div>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: '14px', fontWeight: 800, color: '#ef4444' }}>x3.2</div>
              </div>
              <div>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: '#94a3b8' }}>Bracket Match</div>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: '14px', fontWeight: 800, color: '#60a5fa' }}>vs Seed #8</div>
              </div>
            </div>
          </div>
        </div>

        {/* 4. Submission & Challenge Pool Entry Deck */}
        <div style={{
          background: 'linear-gradient(135deg, rgba(15, 23, 42, 0.95), rgba(17, 20, 32, 0.95))',
          border: '2px solid rgba(251, 191, 36, 0.4)',
          borderRadius: 'var(--radius-2xl)',
          padding: '20px 28px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '16px',
          boxShadow: '0 8px 30px rgba(0, 0, 0, 0.6), 0 0 30px rgba(251, 191, 36, 0.2)'
        }}>
          <div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: '#fbbf24', fontWeight: 800, textTransform: 'uppercase' }}>
              ✓ Selected Champion: {selectedArt.title || `Creation #${selectedArt.id}`}
            </div>
            <div style={{ fontSize: '14px', color: '#ffffff', fontWeight: 700 }}>
              Entry Stakes: <strong style={{ color: '#fbbf24' }}>100 Credits</strong> • Prize Pool: <strong style={{ color: '#fbbf24' }}>1,500 REP</strong>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <Link
              href={ROUTES.tournamentRankedTheme()}
              style={{
                padding: '12px 20px',
                background: 'rgba(255, 255, 255, 0.06)',
                border: '1px solid rgba(255, 255, 255, 0.15)',
                color: '#cbd5e1',
                borderRadius: 'var(--radius-xl)',
                fontSize: '13px',
                fontWeight: 700,
                textDecoration: 'none'
              }}
            >
              Prefer Themed Synthesis? ➔
            </Link>

            <button
              onClick={handleLockInAndEnter}
              style={{
                padding: '14px 32px',
                borderRadius: 'var(--radius-xl)',
                background: 'linear-gradient(135deg, #f59e0b 0%, #ef4444 100%)',
                border: 'none',
                color: '#ffffff',
                fontFamily: 'var(--font-display)',
                fontSize: '15px',
                fontWeight: 900,
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '10px',
                boxShadow: '0 6px 24px rgba(245, 158, 11, 0.5)',
                transition: 'all 0.2s ease'
              }}
            >
              <span>🏆</span> Submit to Challenge Pool & Enter Bracket (100 Credits) ➔
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
