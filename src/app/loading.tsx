import React from 'react';

/**
 * DreamBees Rooms - Biomorphic Skeleton Pulse Loading State
 * Prevents Cumulative Layout Shift (CLS 0) during route transitions.
 */

export default function Loading() {
  return (
    <div className="skeleton-viewport-wrapper">
      {/* Skeleton Top Header Bar */}
      <div className="skeleton-header-bar" />

      {/* Skeleton Hero Banner */}
      <div className="skeleton-hero-banner" />

      {/* Skeleton Controls Bar */}
      <div className="skeleton-controls-bar" />

      {/* Skeleton Masonry Grid */}
      <div className="skeleton-masonry-grid">
        <div className="skeleton-card skeleton-card-tall" />
        <div className="skeleton-card skeleton-card-square" />
        <div className="skeleton-card skeleton-card-wide" />
        <div className="skeleton-card skeleton-card-tall" />
        <div className="skeleton-card skeleton-card-square" />
        <div className="skeleton-card skeleton-card-tall" />
      </div>
    </div>
  );
}
