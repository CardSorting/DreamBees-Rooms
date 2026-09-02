'use client';

/**
 * DreamBees Rooms - Custom 404 Not Found Page
 * Biomorphic aesthetic, recovery quick-links, and return to stream action.
 */

import React from 'react';
import { ROUTES } from '../lib/routes';
import { navigateTo } from '../lib/navigation';
import { SoundFx } from '../components/soundFx';

export default function NotFound() {
  const handleGoHome = () => {
    SoundFx.playPop();
    navigateTo(ROUTES.room('mainstream'));
  };

  return (
    <div className="not-found-viewport">
      <div className="not-found-card">
        <div className="not-found-icon">🛸</div>
        <div className="not-found-badge">404 • LATENT VOID</div>
        <h1 className="not-found-title">Sector Lost in Latent Space</h1>
        <p className="not-found-description">
          The style room, derivative coin, or visual coordinate you are looking for has decayed into unseeded latent entropy.
        </p>

        <div className="not-found-actions">
          <button className="not-found-btn-primary" onClick={handleGoHome}>
            <span>🌐</span> Return to Live Stream
          </button>
          <button className="not-found-btn-secondary" onClick={() => navigateTo(ROUTES.tournament())}>
            <span>🏆</span> Tournament Arena
          </button>
          <button className="not-found-btn-secondary" onClick={() => navigateTo(ROUTES.derivatives())}>
            <span>📈</span> Derivatives Market
          </button>
        </div>

        <div className="not-found-rooms-quicklist">
          <span className="quicklist-label">Popular Style Rooms:</span>
          <div className="quicklist-chips">
            <a href="/rooms/mainstream" className="quicklist-chip">🌐 Mainstream Stream</a>
            <a href="/rooms/group-alpha" className="quicklist-chip">👥 Alpha Syndicate</a>
            <a href="/rooms/group-3d" className="quicklist-chip">🎮 Unreal 3D Mech</a>
            <a href="/rooms/group-cyber" className="quicklist-chip">🌆 Cyber Renaissance</a>
          </div>
        </div>
      </div>
    </div>
  );
}
