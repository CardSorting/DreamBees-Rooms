/**
 * DreamBees Rooms - Generation Engine for Masonry Grid
 * Renders live canvas diffusion cards directly in the masonry grid and resolves into final artworks.
 */

import { Author, Artwork, Room, IEventBus } from '../types/index';
import { createGenerativeArtDataUrl } from '../data/artAssets';
import { createMasonryCard } from './masonryGrid';
import { SoundFx } from './soundFx';

let nextArtId = 501;

export interface GenerationOptions {
  prompt: string;
  parentId?: string | number | null;
  parentArt?: Artwork | null;
  aspectRatio?: string;
  room: Room;
  author?: Author;
  eventBus: IEventBus;
  gridContainer: HTMLElement | null;
}

export function executeGeneration({
  prompt,
  parentId,
  parentArt: _parentArt,
  aspectRatio = '1:1',
  room,
  author,
  eventBus,
  gridContainer
}: GenerationOptions): void {
  if (!gridContainer) return;

  const genAuthor: Author = author || {
    id: 'user',
    name: 'You',
    tag: 'you',
    role: 'Creator',
    isSelf: true,
    avatarColor: '#06b6d4',
    avatarEmoji: '🧑'
  };

  const artId = String(nextArtId++);
  const totalSteps = room.styleDna?.steps || 25;
  const cfgScale = room.styleDna?.cfgScale || 7.5;
  const seed = Math.floor(100000 + Math.random() * 900000);
  const aspectClass = `aspect-${aspectRatio.replace(':', '-')}`;

  // 1. Create Live Denoising Masonry Card
  const liveCard = document.createElement('div');
  liveCard.className = 'masonry-card denoising-active incoming-new';
  liveCard.id = `gen-${artId}`;

  liveCard.innerHTML = `
    <div class="card-media-wrapper ${aspectClass}">
      <div class="denoising-media-box">
        <canvas class="denoising-canvas-element" width="400" height="400"></canvas>
        <div class="denoising-live-overlay">
          <div style="display: flex; align-items: center; gap: 6px; background: rgba(0,0,0,0.6); padding: 3px 8px; border-radius: var(--radius-full); border: 1px solid rgba(255,255,255,0.15);">
            <div style="width: 18px; height: 18px; border-radius: 50%; background: ${genAuthor.avatarColor || '#6366f1'}; display: flex; align-items: center; justify-content: center; font-size: 9px; font-weight: 700; color: #fff;">
              ${genAuthor.avatarEmoji || '🧑'}
            </div>
            <span style="font-size: 11px; font-weight: 600; color: #fff;">${genAuthor.name}</span>
          </div>
          <div class="denoising-spinner"></div>
          <div class="denoising-label">${parentId ? `⚡ Remixing #${parentId}` : `Denoising Latents #${artId}`}</div>
          <div class="denoising-bar-wrap">
            <div class="denoising-bar-fill" style="width: 0%;"></div>
          </div>
          <span class="step-counter" style="font-family: var(--font-mono); font-size: 11px; color: #cbd5e1;">Step 0/${totalSteps}</span>
        </div>
      </div>
    </div>
  `;

  // Prepend to top of masonry grid
  gridContainer.prepend(liveCard);

  const canvas = liveCard.querySelector('.denoising-canvas-element') as HTMLCanvasElement | null;
  const ctx = canvas?.getContext('2d');
  const barFill = liveCard.querySelector('.denoising-bar-fill') as HTMLElement | null;
  const stepCounter = liveCard.querySelector('.step-counter') as HTMLElement | null;

  let currentStep = 0;
  const stepInterval = 55; // ~1.4s total

  const timer = setInterval(() => {
    currentStep++;
    const progress = Math.min(Math.round((currentStep / totalSteps) * 100), 100);

    if (barFill) barFill.style.width = `${progress}%`;
    if (stepCounter) stepCounter.textContent = `Step ${currentStep}/${totalSteps} (${progress}%)`;

    if (ctx && canvas) {
      renderDiffusionNoise(ctx, canvas.width, canvas.height, currentStep, totalSteps, room.theme || 'biomorphic');
    }

    if (currentStep >= totalSteps) {
      clearInterval(timer);
      finalize();
    }
  }, stepInterval);

  function finalize(): void {
    const finalImage = createGenerativeArtDataUrl(room.theme || 'biomorphic', prompt, seed, aspectRatio);
    const projectCategory = inferProjectCategory(prompt, aspectRatio);

    const artData: Artwork = {
      id: artId,
      roomId: room.id,
      author: genAuthor,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      prompt: prompt,
      tokens: extractTokens(prompt, room),
      seed: seed,
      guidance: cfgScale,
      steps: totalSteps,
      aspectRatio: aspectRatio,
      aspectClass: aspectClass,
      sampler: room.styleDna?.sampler || 'DPM++ 2M Karras',
      image: finalImage,
      likes: 0,
      userLiked: false,
      parentId: parentId,
      project: projectCategory,
      rankScore: 14,
      tier: 'A',
      userRanked: false
    };

    // Store in room catalog
    if (!room.artworks) room.artworks = [];
    room.artworks.unshift(artData);

    // Play chime sound
    SoundFx.playSuccess();

    // Replace live denoising card with final interactive masonry card
    const finalCard = createMasonryCard(artData, eventBus, true);
    if (finalCard && liveCard.parentNode) {
      liveCard.replaceWith(finalCard);
    }

    // Broadcast generation event
    eventBus.emit('art-generated', { art: artData, room });
  }
}

function renderDiffusionNoise(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  step: number,
  totalSteps: number,
  theme: string
): void {
  const imgData = ctx.createImageData(width, height);
  const data = imgData.data;
  const ratio = step / totalSteps;

  for (let i = 0; i < data.length; i += 4) {
    const noise = Math.random() * (1 - ratio * 0.75);

    let r = Math.floor(noise * 255);
    let g = Math.floor(noise * 255);
    let b = Math.floor(noise * 255);

    if (theme.includes('biomorphic') || theme.includes('flora')) {
      r = Math.floor(r * 0.25 + (1 - noise) * 10);
      g = Math.floor(g * 0.8 + (1 - noise) * 180 * ratio);
      b = Math.floor(b * 1.0 + (1 - noise) * 240 * ratio);
    } else if (theme.includes('neo') || theme.includes('tokyo')) {
      r = Math.floor(r * 1.0 + (1 - noise) * 236 * ratio);
      g = Math.floor(g * 0.2 + (1 - noise) * 72 * ratio);
      b = Math.floor(b * 0.85 + (1 - noise) * 153 * ratio);
    } else if (theme.includes('porcelain')) {
      r = Math.floor(r * 0.3 + (1 - noise) * 16 * ratio);
      g = Math.floor(g * 0.9 + (1 - noise) * 185 * ratio);
      b = Math.floor(b * 0.7 + (1 - noise) * 129 * ratio);
    }

    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = 255;
  }

  ctx.putImageData(imgData, 0, 0);
}

function extractTokens(prompt: string, room: Room): string[] {
  const tokens: string[] = [];
  const quick = room.quickTokens || [];

  quick.forEach(q => {
    if (prompt.toLowerCase().includes(q.toLowerCase())) {
      tokens.push(q);
    }
  });

  if (tokens.length === 0) {
    tokens.push(room.quickTokens?.[0] || 'Latent Detail');
  }

  return tokens;
}

function inferProjectCategory(prompt: string, aspectRatio: string): string {
  const p = (prompt || '').toLowerCase();
  if (aspectRatio === '16:9' || p.includes('hero') || p.includes('banner') || p.includes('orchid')) {
    return 'Key Visuals';
  } else if (aspectRatio === '4:5' || p.includes('lotus') || p.includes('icon') || p.includes('app')) {
    return 'Mobile 3D';
  } else if (aspectRatio === '9:16' || p.includes('promo') || p.includes('moodboard')) {
    return 'Social';
  }
  return 'Key Visuals';
}
