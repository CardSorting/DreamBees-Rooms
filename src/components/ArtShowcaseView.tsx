'use client';

/**
 * DreamBees Rooms - Dedicated 4K Visual Artwork Showcase View
 * Standalone, deep-linkable artwork permalink page with complete latent parameter inspector,
 * lineage tracking, and social sharing.
 */

import React, { useState } from 'react';
import { Artwork, Room } from '../types/index';
import { ROUTES } from '../lib/routes';
import { navigateTo } from '../lib/navigation';
import { SoundFx } from './soundFx';
import { useAppContext } from '../context/AppContext';

export function ArtShowcaseView({
  artwork,
  room,
}: {
  artwork: Artwork;
  room: Room;
}) {
  const { eventBus } = useAppContext();
  const [copied, setCopied] = useState(false);
  const [likes, setLikes] = useState(artwork.likes || 0);
  const [userLiked, setUserLiked] = useState(!!artwork.userLiked);

  const author = artwork.author || {
    name: 'Anonymous',
    tag: 'anon',
    role: 'Creator',
    avatarEmoji: '✨',
    avatarColor: '#6366f1'
  };

  const aspectClass = artwork.aspectClass || (artwork.aspectRatio ? `aspect-${artwork.aspectRatio.replace(':', '-')}` : 'aspect-1-1');
  const parentRoomSlug = artwork.roomId || room?.id || 'mainstream';

  const handleRemix = () => {
    SoundFx.playPop();
    navigateTo(ROUTES.room(parentRoomSlug));
    setTimeout(() => {
      eventBus.emit('dock-remix', { art: artwork });
    }, 150);
  };

  const handleCopyLink = () => {
    if (typeof window !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(window.location.href);
      SoundFx.playSuccess();
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleLike = () => {
    SoundFx.playPop();
    setUserLiked(prev => !prev);
    setLikes(prev => prev + (userLiked ? -1 : 1));
    artwork.likes = likes + (userLiked ? -1 : 1);
    artwork.userLiked = !userLiked;
  };

  const handleFavor = () => {
    SoundFx.playSuccess();
    eventBus.emit('bestow-favor', { art: artwork });
  };

  return (
    <div className="art-showcase-page-container">
      {/* 1. Top Breadcrumb & Navigation Header */}
      <div className="art-showcase-top-bar">
        <button
          className="art-showcase-back-btn"
          onClick={() => navigateTo(ROUTES.room(parentRoomSlug))}
          title="Return to Style Room"
        >
          <span>←</span>
          <span>Back to {room.title || 'Style Room'}</span>
        </button>

        <div className="art-showcase-meta-pills">
          <span className="art-id-pill">#Artwork {artwork.id}</span>
          <span className="art-room-pill">{room.icon || '🌐'} {room.name || room.title}</span>
          {artwork.tier && <span className="art-tier-pill">⭐ {artwork.tier}-Tier</span>}
        </div>
      </div>

      {/* 2. Main 2-Column Responsive Showcase Grid */}
      <div className="art-showcase-content-grid">
        {/* Left Column: 4K Media Canvas */}
        <div className="art-showcase-media-col">
          <div className={`art-showcase-image-wrapper ${aspectClass}`}>
            <img
              src={artwork.image}
              alt={artwork.prompt}
              className="art-showcase-image"
            />

            {/* Art Director Favor Badge */}
            {(artwork.favor || (artwork as any).hasCuratorFavor) && (
              <div className="art-showcase-favor-stamp" title="Endorsed with Art Director's Seal (+50 REP)">
                <span>👑</span> Director's Pick
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Latent Inspector & Parameters */}
        <div className="art-showcase-inspector-col">
          {/* Author Card */}
          <div className="art-author-card">
            <div className="art-author-avatar" style={{ background: author.avatarColor || '#06b6d4' }}>
              {author.avatarEmoji || '🧑'}
            </div>
            <div className="art-author-info">
              <div className="art-author-name-row">
                <span className="art-author-name">{author.name}</span>
                <span className="art-author-tag">@{author.tag || 'creator'}</span>
              </div>
              <span className="art-author-role">{author.role || 'Generative Artist'} • {artwork.timestamp || 'Recent'}</span>
            </div>
          </div>

          {/* Prompt Section */}
          <div className="art-prompt-box">
            <span className="art-section-label">Latent Prompt:</span>
            <p className="art-prompt-text">"{artwork.prompt}"</p>

            {artwork.tokens && artwork.tokens.length > 0 && (
              <div className="art-tokens-shelf">
                {artwork.tokens.map(tok => (
                  <span key={tok} className="art-token-chip">✨ {tok}</span>
                ))}
              </div>
            )}
          </div>

          {/* Technical Latent Parameter Matrix */}
          <div className="art-parameters-matrix">
            <span className="art-section-label">Model Synthesis DNA:</span>
            <div className="art-params-grid">
              <div className="art-param-item">
                <span className="param-label">Sampler</span>
                <span className="param-value">{artwork.sampler || 'DPM++ 2M Karras'}</span>
              </div>
              <div className="art-param-item">
                <span className="param-label">CFG Scale</span>
                <span className="param-value">{artwork.guidance || 7.5}</span>
              </div>
              <div className="art-param-item">
                <span className="param-label">Denoising Steps</span>
                <span className="param-value">{artwork.steps || 25}</span>
              </div>
              <div className="art-param-item">
                <span className="param-label">Latent Seed</span>
                <span className="param-value">{artwork.seed || 882910}</span>
              </div>
              <div className="art-param-item">
                <span className="param-label">Aspect Ratio</span>
                <span className="param-value">{artwork.aspectRatio || '1:1'}</span>
              </div>
              <div className="art-param-item">
                <span className="param-label">Project Tag</span>
                <span className="param-value">{artwork.project || 'Key Visuals'}</span>
              </div>
            </div>
          </div>

          {/* Interactive Actions Cluster */}
          <div className="art-showcase-actions-cluster">
            <button className="art-btn-remix" onClick={handleRemix} title="Fork & Mutate this visual">
              <span>⚡</span> Remix in Studio
            </button>

            <button className={`art-btn-like ${userLiked ? 'liked' : ''}`} onClick={handleLike}>
              <span>❤️</span> {likes}
            </button>

            <button className="art-btn-favor" onClick={handleFavor} title="Endorse with Curator Favor (+50 REP)">
              <span>👑</span> Favor
            </button>

            <button className="art-btn-share" onClick={handleCopyLink} title="Copy permalink to clipboard">
              <span>{copied ? '✓ Copied' : '🔗 Share Link'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
