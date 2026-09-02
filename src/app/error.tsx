'use client';

/**
 * DreamBees Rooms - Application Error Boundary
 */

import React, { useEffect } from 'react';
import { SoundFx } from '../components/soundFx';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('DreamBees Runtime Error Caught:', error);
  }, [error]);

  const handleReset = () => {
    SoundFx.playPop();
    reset();
  };

  return (
    <div className="error-boundary-viewport">
      <div className="error-boundary-card">
        <div className="error-icon">⚡</div>
        <div className="error-badge">LATENT SYNTHESIS ANOMALY</div>
        <h1 className="error-title">Tensor Pipeline Interruption</h1>
        <p className="error-message">
          {error.message || 'An unexpected latent matrix exception occurred while rendering this coordinate.'}
        </p>

        <div className="error-actions">
          <button className="error-btn-primary" onClick={handleReset}>
            <span>↻</span> Re-Seed Pipeline
          </button>
          <a href="/rooms/mainstream" className="error-btn-secondary">
            <span>🌐</span> Return to Stream
          </a>
        </div>
      </div>
    </div>
  );
}
