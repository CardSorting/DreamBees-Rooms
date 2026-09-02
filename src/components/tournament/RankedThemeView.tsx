'use client';

/**
 * DreamBees Rooms - Ranked Themed Challenge Page View
 * Dedicated unique page for synthesizing an artwork based on the official Season Theme.
 * User generates on theme, previews aesthetic score, and locks into the 8-player bracket.
 */

import React, { useState, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAppContext } from '../../context/AppContext';
import { ROUTES } from '../../lib/routes';
import { SoundFx } from '../soundFx';

const SEASON_THEME = {
  title: 'Biomorphic Cybernetic Flora',
  seasonTag: 'SEASON 1 PRO CIRCUIT OFFICIAL THEME',
  description: 'Latent Arena Protocol: Synthesize a living botanical organism infused with pulsating cyan vascular tendrils, liquid chrome pistils, and holographic chromatic dispersion. Submissions will be graded on prompt fidelity, vascular coherence, and aesthetic impact.',
  defaultPrompt: 'bioluminescent cybernetic orchid with pulsating cyan vascular veins, liquid chrome pistil, holographic iridescent petals, 8k octane render',
  quickTokens: [
    'Liquid Chrome',
    'Vascular Veins',
    'Volumetric Fog',
    'Bioluminescent Bloom',
    'Cyber Lotus',
    'Chromatic Dispersion'
  ],
  vectors: [
    { label: 'Primary Vector', value: 'Cybernetic Botany' },
    { label: 'Surface Finish', value: 'Liquid Chrome Mirror' },
    { label: 'Illumination', value: 'Bioluminescent Vascularity' },
    { label: 'Render Target', value: 'Octane 8K Micro-Contrast' }
  ]
};

export function RankedThemeView() {
  const router = useRouter();
  const { battleRoyaleManager, walletManager, eventBus } = useAppContext();

  const [prompt, setPrompt] = useState(SEASON_THEME.defaultPrompt);
  const [isGenerating, setIsGenerating] = useState(false);
  const [genStep, setGenStep] = useState(0);
  const [generatedArt, setGeneratedArt] = useState<{
    id: string;
    image: string;
    aestheticScore: number;
    prompt: string;
  }>({
    id: 'theme-gen-default',
    image: '/assets/biomorphic_orchid_1788289722363.jpg',
    aestheticScore: 96,
    prompt: SEASON_THEME.defaultPrompt
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const walletState = walletManager ? walletManager.getWalletState() : null;
  const creditsBalance = walletState ? Math.round(walletState.cashBalanceUsd) : 2450;

  const handleAddToken = (token: string) => {
    if (!prompt.toLowerCase().includes(token.toLowerCase())) {
      setPrompt((prev) => `${prev}, ${token.toLowerCase()}`);
      SoundFx.playPop();
    }
  };

  const handleGenerateLive = () => {
    if (isGenerating) return;
    setIsGenerating(true);
    setGenStep(0);
    SoundFx.playPop();

    const totalSteps = 25;
    let step = 0;

    const timer = setInterval(() => {
      step++;
      setGenStep(step);

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          const imgData = ctx.createImageData(w, h);
          const buffer = new Uint32Array(imgData.data.buffer);
          const len = buffer.length;
          const alphaFactor = step / totalSteps;

          for (let i = 0; i < len; i++) {
            if (Math.random() > alphaFactor) {
              const grey = Math.floor(Math.random() * 255);
              buffer[i] = (255 << 24) | (grey << 16) | (grey << 8) | grey;
            } else {
              const r = Math.floor(6 + Math.random() * 60);
              const g = Math.floor(182 + Math.random() * 50);
              const b = Math.floor(212 + Math.random() * 40);
              buffer[i] = (255 << 24) | (b << 16) | (g << 8) | r;
            }
          }
          ctx.putImageData(imgData, 0, 0);
        }
      }

      if (step >= totalSteps) {
        clearInterval(timer);
        setIsGenerating(false);
        SoundFx.playSuccess();
        const score = Math.floor(93 + Math.random() * 6);
        setGeneratedArt({
          id: `theme-gen-${Date.now()}`,
          image: step % 2 === 0 ? '/assets/biomorphic_lotus_1788289879985.jpg' : '/assets/biomorphic_orchid_1788289722363.jpg',
          aestheticScore: score,
          prompt: prompt
        });
      }
    }, 55);
  };

  const handleLockInAndEnter = () => {
    if (!generatedArt) return;

    if (battleRoyaleManager && battleRoyaleManager.bracket?.quarterFinals[0]?.playerA) {
      battleRoyaleManager.bracket.quarterFinals[0].playerA.card = {
        id: generatedArt.id,
        prompt: generatedArt.prompt,
        image: generatedArt.image
      };
      battleRoyaleManager.bracket.quarterFinals[0].playerA.aestheticScore = `${generatedArt.aestheticScore}/100`;

      if (walletManager) {
        walletManager.cashBalanceUsd = Math.max(0, walletManager.cashBalanceUsd - 100);
        walletManager.transactions.unshift({
          id: `tx-theme-${Date.now()}`,
          type: 'gas',
          typeLabel: 'Tournament Entry',
          description: `Ranked Challenge Entry: Themed Synthesis (${SEASON_THEME.title})`,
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
              <span style={{
                fontFamily: 'var(--font-display)',
                fontSize: '12px',
                fontWeight: 800,
                padding: '6px 14px',
                borderRadius: '8px',
                background: 'linear-gradient(135deg, rgba(239, 68, 68, 0.3), rgba(245, 158, 11, 0.3))',
                border: '1px solid rgba(239, 68, 68, 0.6)',
                color: '#ffffff',
                boxShadow: '0 2px 10px rgba(239, 68, 68, 0.3)'
              }}>
                🎨 1. Themed Challenge (Active)
              </span>
              <Link
                href={ROUTES.tournamentRankedFreestyle()}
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
                🖼️ 2. Freestyle Challenge
              </Link>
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

        {/* 2. Season Theme Briefing Banner */}
        <div style={{
          background: 'linear-gradient(135deg, rgba(239, 68, 68, 0.18) 0%, rgba(168, 85, 247, 0.18) 50%, rgba(6, 182, 212, 0.15) 100%)',
          border: '2px solid rgba(239, 68, 68, 0.4)',
          borderRadius: 'var(--radius-2xl)',
          padding: '28px 32px',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
          boxShadow: '0 12px 36px rgba(0, 0, 0, 0.5), 0 0 40px rgba(239, 68, 68, 0.2)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '11px',
                fontWeight: 900,
                color: '#f87171',
                letterSpacing: '0.12em',
                background: 'rgba(239, 68, 68, 0.25)',
                padding: '4px 12px',
                borderRadius: 'var(--radius-full)',
                border: '1px solid rgba(239, 68, 68, 0.5)'
              }}>
                {SEASON_THEME.seasonTag}
              </span>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: '#34d399' }}>
                ● ROUND 1 OPEN FOR SUBMISSION
              </span>
            </div>

            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: '#fbbf24', fontWeight: 800 }}>
              🏆 GRAND PRIZE: 1,500 REP + STUDIO SOVEREIGN PIN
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
              🧬 {SEASON_THEME.title}
            </h1>
            <p style={{ fontSize: '14.5px', color: '#e2e8f0', lineHeight: 1.6, maxWidth: '980px' }}>
              {SEASON_THEME.description}
            </p>
          </div>

          {/* Key Theme Vectors */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: '12px',
            paddingTop: '6px'
          }}>
            {SEASON_THEME.vectors.map((vec) => (
              <div
                key={vec.label}
                style={{
                  background: 'rgba(0, 0, 0, 0.35)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '10px 14px'
                }}
              >
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: '#94a3b8', textTransform: 'uppercase' }}>
                  {vec.label}
                </div>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: '13px', fontWeight: 800, color: '#ffffff' }}>
                  {vec.value}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 3. Interactive Latent Synthesis Battlestation */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: '1.2fr 1fr',
          gap: '24px'
        }}>
          {/* Left Column: Prompt Studio & Token Injectors */}
          <div style={{
            background: 'var(--bg-surface-elevated)',
            border: '1px solid var(--border-medium)',
            borderRadius: 'var(--radius-2xl)',
            padding: '24px',
            display: 'flex',
            flexDirection: 'column',
            gap: '18px'
          }}>
            <div>
              <label style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '11px',
                fontWeight: 900,
                color: '#f87171',
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                display: 'block',
                marginBottom: '8px'
              }}>
                1. Refine Latent Prompt Tokens:
              </label>
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Enter prompt tokens..."
                style={{
                  width: '100%',
                  height: '120px',
                  background: 'rgba(0, 0, 0, 0.6)',
                  border: '1px solid rgba(255, 255, 255, 0.15)',
                  borderRadius: 'var(--radius-xl)',
                  color: '#ffffff',
                  padding: '14px',
                  fontFamily: 'var(--font-sans)',
                  fontSize: '14px',
                  lineHeight: 1.5,
                  resize: 'none',
                  boxSizing: 'border-box'
                }}
              />
            </div>

            {/* Quick Token Injector */}
            <div>
              <span style={{ fontSize: '12px', color: 'var(--text-secondary)', display: 'block', marginBottom: '8px' }}>
                Recommended Season 1 DNA Tokens:
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {SEASON_THEME.quickTokens.map((token) => (
                  <button
                    key={token}
                    type="button"
                    onClick={() => handleAddToken(token)}
                    style={{
                      padding: '6px 14px',
                      borderRadius: 'var(--radius-full)',
                      background: 'rgba(255, 255, 255, 0.05)',
                      border: '1px solid rgba(255, 255, 255, 0.15)',
                      color: '#cbd5e1',
                      fontFamily: 'var(--font-mono)',
                      fontSize: '12px',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease'
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'rgba(239, 68, 68, 0.25)';
                      e.currentTarget.style.borderColor = '#f87171';
                      e.currentTarget.style.color = '#ffffff';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'rgba(255, 255, 255, 0.05)';
                      e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.15)';
                      e.currentTarget.style.color = '#cbd5e1';
                    }}
                  >
                    + {token}
                  </button>
                ))}
              </div>
            </div>

            {/* Generation Parameters Row */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 16px',
              background: 'rgba(0, 0, 0, 0.3)',
              borderRadius: 'var(--radius-lg)',
              fontFamily: 'var(--font-mono)',
              fontSize: '11px',
              color: '#94a3b8'
            }}>
              <span>Steps: <strong style={{ color: '#fff' }}>25</strong></span>
              <span>CFG: <strong style={{ color: '#fff' }}>7.5</strong></span>
              <span>Sampler: <strong style={{ color: '#fff' }}>Euler-A DPM++</strong></span>
              <span>Seed: <strong style={{ color: '#fbbf24' }}>482,901</strong></span>
            </div>

            {/* Trigger Button */}
            <button
              type="button"
              onClick={handleGenerateLive}
              disabled={isGenerating}
              style={{
                padding: '16px 24px',
                borderRadius: 'var(--radius-xl)',
                background: 'linear-gradient(135deg, #ef4444 0%, #f59e0b 100%)',
                border: 'none',
                color: '#ffffff',
                fontFamily: 'var(--font-display)',
                fontSize: '15px',
                fontWeight: 900,
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                cursor: isGenerating ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '10px',
                boxShadow: '0 6px 24px rgba(239, 68, 68, 0.4)',
                transition: 'all 0.2s ease'
              }}
            >
              <span>{isGenerating ? '⚡ Synthesizing Denoised Latents...' : '⚡ Synthesize Themed Artwork'}</span>
            </button>
          </div>

          {/* Right Column: Live Denoising Preview Frame */}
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
                color: '#38bdf8',
                textTransform: 'uppercase',
                letterSpacing: '0.08em'
              }}>
                2. Latent Diffusion Output:
              </span>
              <span style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '11.5px',
                color: '#fbbf24'
              }}>
                Aesthetic Score: <strong>{generatedArt?.aestheticScore || 96}/100</strong>
              </span>
            </div>

            <div style={{
              width: '100%',
              aspectRatio: '1 / 1',
              background: '#000000',
              border: '2px solid rgba(255, 255, 255, 0.12)',
              borderRadius: 'var(--radius-xl)',
              overflow: 'hidden',
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              {isGenerating ? (
                <>
                  <canvas ref={canvasRef} width="400" height="400" style={{ width: '100%', height: '100%' }} />
                  <div style={{
                    position: 'absolute',
                    inset: 0,
                    background: 'rgba(0,0,0,0.5)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '12px'
                  }}>
                    <div style={{
                      width: '46px',
                      height: '46px',
                      border: '4px solid rgba(255,255,255,0.2)',
                      borderTopColor: '#ef4444',
                      borderRadius: '50%',
                      animation: 'spin 0.75s linear infinite'
                    }} />
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: '#ffffff', fontWeight: 800 }}>
                      Denoising Step {genStep}/25 ({Math.round((genStep / 25) * 100)}%)
                    </span>
                  </div>
                </>
              ) : generatedArt ? (
                <>
                  <img
                    src={generatedArt.image}
                    alt="Synthesized Theme Artwork"
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                  <div style={{
                    position: 'absolute',
                    bottom: '12px',
                    left: '12px',
                    right: '12px',
                    padding: '8px 12px',
                    borderRadius: 'var(--radius-md)',
                    background: 'rgba(0, 0, 0, 0.75)',
                    backdropFilter: 'blur(8px)',
                    border: '1px solid rgba(255, 255, 255, 0.15)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between'
                  }}>
                    <span style={{ fontSize: '11px', color: '#e2e8f0', fontFamily: 'var(--font-mono)' }}>
                      Ready for Challenge Pool
                    </span>
                    <span style={{ fontSize: '11px', color: '#34d399', fontWeight: 800 }}>
                      ✓ High Coherence
                    </span>
                  </div>
                </>
              ) : null}
            </div>

            {/* Evaluation Scoreboard */}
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
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: '#94a3b8' }}>Theme Fidelity</div>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: '14px', fontWeight: 800, color: '#34d399' }}>98%</div>
              </div>
              <div>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: '#94a3b8' }}>Aesthetic Score</div>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: '14px', fontWeight: 800, color: '#fbbf24' }}>{generatedArt?.aestheticScore}/100</div>
              </div>
              <div>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: '#94a3b8' }}>Seed Prediction</div>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: '14px', fontWeight: 800, color: '#60a5fa' }}>Seed #1</div>
              </div>
            </div>
          </div>
        </div>

        {/* 4. Submission & Challenge Pool Entry Deck */}
        <div style={{
          background: 'linear-gradient(135deg, rgba(15, 23, 42, 0.95), rgba(17, 20, 32, 0.95))',
          border: '2px solid rgba(16, 185, 129, 0.4)',
          borderRadius: 'var(--radius-2xl)',
          padding: '20px 28px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '16px',
          boxShadow: '0 8px 30px rgba(0, 0, 0, 0.6), 0 0 30px rgba(16, 185, 129, 0.2)'
        }}>
          <div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: '#34d399', fontWeight: 800, textTransform: 'uppercase' }}>
              ✓ Challenger Seed Ready for Quarter-Finals Match #1
            </div>
            <div style={{ fontSize: '14px', color: '#ffffff', fontWeight: 700 }}>
              Entry Stakes: <strong style={{ color: '#fbbf24' }}>100 Credits</strong> • Prize Pool: <strong style={{ color: '#fbbf24' }}>1,500 REP</strong>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <Link
              href={ROUTES.tournamentRankedFreestyle()}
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
              Prefer Freestyle Collection? ➔
            </Link>

            <button
              onClick={handleLockInAndEnter}
              style={{
                padding: '14px 32px',
                borderRadius: 'var(--radius-xl)',
                background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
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
                boxShadow: '0 6px 24px rgba(16, 185, 129, 0.5)',
                transition: 'all 0.2s ease'
              }}
            >
              <span>🏆</span> Lock In Masterpiece & Enter 8-Player Bracket (100 Credits) ➔
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
