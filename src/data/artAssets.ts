/**
 * DreamBees Rooms - Art Assets & Procedural Multi-Aspect Visual Generator
 */

import { Author, Artwork } from '../types/index';

export interface CatalogArtwork extends Artwork {
  roomId?: string;
  tokens?: string[];
  seed?: number;
  guidance?: number;
  steps?: number;
  aspectRatio?: string;
  aspectClass?: string;
  sampler?: string;
  userLiked?: boolean;
  project?: string;
  rankScore?: number;
  tier?: string;
  userRanked?: boolean;
  note?: { author: string; text: string };
}

export function createGenerativeArtDataUrl(
  theme: string,
  _prompt?: string,
  seed = 42,
  aspectRatio = '1:1'
): string {
  if (typeof document === 'undefined') {
    return '';
  }
  const canvas = document.createElement('canvas');

  let width = 800;
  let height = 800;

  if (aspectRatio === '4:5') {
    width = 720;
    height = 900;
  } else if (aspectRatio === '3:4') {
    width = 675;
    height = 900;
  } else if (aspectRatio === '16:9') {
    width = 960;
    height = 540;
  } else if (aspectRatio === '9:16') {
    width = 540;
    height = 960;
  }

  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  let s = seed;
  const rand = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };

  const grad = ctx.createLinearGradient(0, 0, width, height);

  if (theme.includes('biomorphic') || theme.includes('flora')) {
    grad.addColorStop(0, '#040810');
    grad.addColorStop(0.5, '#0b1d28');
    grad.addColorStop(1, '#021013');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Vascular filaments & glowing petals
    for (let i = 0; i < 40; i++) {
      ctx.beginPath();
      const x1 = width / 2 + (rand() - 0.5) * (width * 0.6);
      const y1 = height / 2 + (rand() - 0.5) * (height * 0.6);
      const r = 40 + rand() * 240;
      const g = ctx.createRadialGradient(x1, y1, 5, x1, y1, r);
      const isCyan = rand() > 0.35;
      if (isCyan) {
        g.addColorStop(0, `rgba(6, 182, 212, ${0.45 + rand() * 0.4})`);
        g.addColorStop(0.5, `rgba(59, 130, 246, ${0.2 + rand() * 0.3})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
      } else {
        g.addColorStop(0, `rgba(244, 63, 94, ${0.45 + rand() * 0.4})`);
        g.addColorStop(0.5, `rgba(168, 85, 247, ${0.25 + rand() * 0.3})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
      }
      ctx.fillStyle = g;
      ctx.arc(x1, y1, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Vascular veins
    ctx.lineWidth = 1.5;
    for (let j = 0; j < 22; j++) {
      ctx.strokeStyle = `rgba(165, 243, 252, ${0.4 + rand() * 0.4})`;
      ctx.beginPath();
      ctx.moveTo(width / 2, height / 2);
      let cx = width / 2, cy = height / 2;
      for (let k = 0; k < 7; k++) {
        cx += (rand() - 0.5) * 130;
        cy += (rand() - 0.5) * 130;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }

  } else if (theme.includes('porcelain') || theme.includes('solarpunk')) {
    grad.addColorStop(0, '#0c1219');
    grad.addColorStop(0.5, '#1e293b');
    grad.addColorStop(1, '#0b161e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    for (let i = 0; i < 26; i++) {
      ctx.beginPath();
      const x = width / 2 + (rand() - 0.5) * (width * 0.7);
      const y = height / 2 + (rand() - 0.5) * (height * 0.7);
      const rad = 40 + rand() * 220;
      ctx.strokeStyle = `rgba(245, 158, 11, ${0.35 + rand() * 0.5})`;
      ctx.lineWidth = 2 + rand() * 3;
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.stroke();

      const g = ctx.createRadialGradient(x, y, 2, x, y, rad * 0.8);
      g.addColorStop(0, 'rgba(16, 185, 129, 0.45)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fill();
    }

  } else if (theme.includes('neo') || theme.includes('tokyo')) {
    grad.addColorStop(0, '#090514');
    grad.addColorStop(0.5, '#150933');
    grad.addColorStop(1, '#05020a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = 'rgba(236, 72, 153, 0.4)';
    ctx.lineWidth = 1.5;
    for (let x = 0; x <= width; x += 45) {
      ctx.beginPath();
      ctx.moveTo(x, height * 0.5);
      ctx.lineTo(width / 2 + (x - width / 2) * 3, height);
      ctx.stroke();
    }

    for (let i = 0; i < 20; i++) {
      const hx = width / 2 + (rand() - 0.5) * width * 0.8;
      const hy = height * 0.35 + (rand() - 0.5) * height * 0.4;
      const g = ctx.createRadialGradient(hx, hy, 5, hx, hy, 140);
      g.addColorStop(0, 'rgba(6, 182, 212, 0.65)');
      g.addColorStop(0.7, 'rgba(168, 85, 247, 0.25)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(hx, hy, 140, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Iridescent Void
    grad.addColorStop(0, '#090a10');
    grad.addColorStop(0.5, '#121722');
    grad.addColorStop(1, '#040508');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    for (let i = 0; i < 30; i++) {
      const ix = width / 2 + (rand() - 0.5) * width * 0.75;
      const iy = height / 2 + (rand() - 0.5) * height * 0.75;
      const ir = 50 + rand() * 220;
      const g = ctx.createRadialGradient(ix, iy, 10, ix, iy, ir);
      g.addColorStop(0, `hsla(${rand() * 360}, 90%, 65%, 0.55)`);
      g.addColorStop(0.6, `hsla(${rand() * 360}, 80%, 45%, 0.2)`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(ix, iy, ir, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Geometric center accent
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = 1;
  for (let a = 0; a < 8; a++) {
    ctx.rotate((Math.PI * 2) / 8);
    ctx.beginPath();
    ctx.ellipse(0, height * 0.15, width * 0.06, height * 0.18, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  return canvas.toDataURL('image/jpeg', 0.92);
}

// Initial Curated Generations for Masonry Grid
export const INITIAL_ART_CATALOG: CatalogArtwork[] = [
  {
    id: '101',
    roomId: 'biomorphic-flora',
    author: {
      name: 'Elena Vance',
      tag: 'elena',
      role: 'Curator',
      avatarColor: '#a855f7',
      avatarEmoji: '⚡'
    },
    timestamp: '12:34 PM',
    prompt: 'bioluminescent orchid petals with pulsating cyan vascular veins, liquid chrome pistil, 8k render, octane octane hyper-detail',
    tokens: ['Vascular Veins', 'Liquid Chrome', 'Deep Void', 'Bioluminescence'],
    seed: 882910,
    guidance: 7.5,
    steps: 25,
    aspectRatio: '1:1',
    aspectClass: 'aspect-1-1',
    sampler: 'DPM++ 2M Karras',
    image: '/assets/biomorphic_orchid_1788289722363.jpg',
    likes: 38,
    userLiked: true,
    parentId: null,
    project: 'Key Visuals',
    rankScore: 28,
    tier: 'S',
    userRanked: true,
    note: { author: 'Elena', text: 'Approved for Key Visual #1' }
  },
  {
    id: '102',
    roomId: 'biomorphic-flora',
    author: {
      name: 'Kai Takahashi',
      tag: 'kai',
      role: 'Member',
      avatarColor: '#3b82f6',
      avatarEmoji: '🎨'
    },
    timestamp: '12:41 PM',
    prompt: 'biomorphic cybernetic lotus floating on mercury pool, golden filaments, cyan bioluminescence, volumetric soft fog',
    tokens: ['Mercury Pool', 'Cyber Lotus', 'Golden Filaments'],
    seed: 774102,
    guidance: 8.0,
    steps: 28,
    aspectRatio: '4:5',
    aspectClass: 'aspect-4-5',
    sampler: 'Euler Ancestral',
    image: '/assets/biomorphic_lotus_1788289879985.jpg',
    likes: 29,
    userLiked: false,
    parentId: '101',
    project: 'Mobile 3D',
    rankScore: 21,
    tier: 'S',
    userRanked: false,
    note: { author: 'Kai', text: 'Specular reflections calibrated' }
  },
  {
    id: '103',
    roomId: 'biomorphic-flora',
    author: {
      name: 'Mira Sol',
      tag: 'mira',
      role: 'Member',
      avatarColor: '#10b981',
      avatarEmoji: '🌿'
    },
    timestamp: '12:48 PM',
    prompt: 'deep void mycelium fungal web with glowing blue spores and glass vascular tendrils',
    tokens: ['Mycelium Grid', 'Bioluminescent Spores', 'Glass Tendrils'],
    seed: 551920,
    guidance: 7.2,
    steps: 26,
    aspectRatio: '16:9',
    aspectClass: 'aspect-16-9',
    sampler: 'DPM++ 2M Karras',
    image: createGenerativeArtDataUrl('biomorphic-flora', 'deep void mycelium fungal web with glowing blue spores', 551920, '16:9'),
    likes: 21,
    userLiked: false,
    parentId: '102',
    project: 'Social',
    rankScore: 16,
    tier: 'A',
    userRanked: false
  },
  {
    id: '104',
    roomId: 'biomorphic-flora',
    author: {
      name: 'Ren Kuroda',
      tag: 'ren',
      role: 'Member',
      avatarColor: '#ec4899',
      avatarEmoji: '🌆'
    },
    timestamp: '12:54 PM',
    prompt: 'crystallized cybernetic orchid with iridescent holographic chromatic dispersion',
    tokens: ['Crystalline Lattice', 'Chromatic Dispersion', 'Liquid Chrome'],
    seed: 928311,
    guidance: 7.8,
    steps: 30,
    aspectRatio: '3:4',
    aspectClass: 'aspect-3-4',
    sampler: 'DPM++ 2M Karras',
    image: createGenerativeArtDataUrl('biomorphic-flora', 'crystallized cybernetic orchid with iridescent holographic', 928311, '3:4'),
    likes: 45,
    userLiked: true,
    parentId: '101',
    project: 'Key Visuals',
    rankScore: 24,
    tier: 'S',
    userRanked: true
  }
];
