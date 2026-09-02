/**
 * DreamBees Rooms - Multiplayer Style Room Universes, Private Production Streams & Group Streams
 */

import { Room } from '../types/index';
import { INITIAL_ART_CATALOG } from './artAssets';

export const ROOMS: Room[] = [
  // ========================================================================
  // 1. GLOBAL & PUBLIC STREAM
  // ========================================================================
  {
    id: 'mainstream',
    name: 'global-public-stream',
    title: '🌐 Global Public Stream',
    icon: '🌐',
    isPublic: true,
    isMainstream: true,
    theme: 'biomorphic',
    topic: 'Live global broadcast aggregating all public design creations, tournament champion seeds, and community remixes.',
    ambient: {
      accent: '#6366f1',
      glow: 'rgba(99, 102, 241, 0.4)',
      from: 'rgba(99, 102, 241, 0.16)',
      to: 'rgba(6, 182, 212, 0.10)'
    },
    styleDna: {
      prefix: 'global master visual, multi-disciplinary generative design, 8k octane',
      negative: 'lowres, cartoon, blurry, distortion, flat colors',
      cfgScale: 7.5,
      steps: 25,
      sampler: 'DPM++ 2M Karras',
      seed: 882910,
      activeTokens: [
        { name: 'Global Master Style', weight: 1.5 },
        { name: 'Specular Lighting', weight: 1.3 },
        { name: 'Liquid Chrome', weight: 1.2 },
        { name: 'Bioluminescence', weight: 1.4 }
      ]
    },
    quickTokens: [
      'Global Master Style',
      'Specular Lighting',
      'Liquid Chrome',
      'Vascular Veins',
      'Volumetric Fog',
      'Gold Filigree',
      'Prismatic Orb',
      'Chromatic Dispersion'
    ],
    collaborators: [
      { id: 'user', name: 'You', tag: 'you', isSelf: true, role: 'Lead Designer', avatarColor: '#06b6d4', avatarEmoji: '🧑', siloId: 'silo-you' },
      { id: 'c1', name: 'Elena Vance', tag: 'elena', role: 'Art Director', avatarColor: '#a855f7', avatarEmoji: '⚡', siloId: 'silo-elena' },
      { id: 'c2', name: 'Kai Takahashi', tag: 'kai', role: '3D/VFX Lead', avatarColor: '#3b82f6', avatarEmoji: '🎨', siloId: 'silo-kai' },
      { id: 'c3', name: 'Mira Sol', tag: 'mira', role: 'Generative Artist', avatarColor: '#10b981', avatarEmoji: '🌿', siloId: 'silo-mira' },
      { id: 'c5', name: 'Ren Kuroda', tag: 'ren', role: 'Concept Lead', avatarColor: '#ec4899', avatarEmoji: '🌆', siloId: 'silo-ren' }
    ],
    artworks: [...INITIAL_ART_CATALOG]
  },

  // ========================================================================
  // 2. PRIVATE SOLO PRODUCTION STREAMS (Invite-Only Creator Sandboxes)
  // ========================================================================
  {
    id: 'silo-you',
    name: 'your-private-studio',
    title: '🔒 Your Private Studio',
    icon: '🔒',
    isPrivate: true,
    isSilo: true,
    type: 'private-solo',
    owner: { name: 'You', tag: 'you', role: 'Studio Lead', avatarColor: '#06b6d4', avatarEmoji: '🧑' },
    theme: 'biomorphic',
    topic: 'Confidential solo sandbox. Only you have write access. Synthesized vectors remain unlisted until public export.',
    ambient: {
      accent: '#06b6d4',
      glow: 'rgba(6, 182, 212, 0.4)',
      from: 'rgba(6, 182, 212, 0.18)',
      to: 'rgba(99, 102, 241, 0.08)'
    },
    styleDna: {
      prefix: 'bespoke lead designer generative art, luminous specular reflections, 8k octane',
      negative: 'lowres, cartoon, blurry',
      cfgScale: 7.5,
      steps: 25,
      sampler: 'DPM++ 2M Karras',
      seed: 501239,
      activeTokens: [
        { name: 'Custom Latent DNA', weight: 1.4 },
        { name: 'Specular Polish', weight: 1.3 }
      ]
    },
    quickTokens: ['Custom Latent DNA', 'Specular Polish', 'Liquid Chrome', 'Vascular Veins', 'Prismatic Glow'],
    collaborators: [
      { id: 'user', name: 'You (Owner)', tag: 'you', isSelf: true, role: 'Studio Owner', avatarColor: '#06b6d4', avatarEmoji: '🧑' }
    ],
    artworks: [
      {
        id: '901',
        roomId: 'silo-you',
        author: { name: 'You', tag: 'you', role: 'Studio Lead', avatarColor: '#06b6d4', avatarEmoji: '🧑' },
        timestamp: 'Just now',
        prompt: 'private confidential prototype, iridescent vascular nodes with liquid obsidian sheen, 8k render',
        tokens: ['Custom Latent DNA', 'Specular Polish'],
        seed: 501239,
        guidance: 7.5,
        steps: 25,
        aspectRatio: '4:5',
        aspectClass: 'aspect-4-5',
        sampler: 'DPM++ 2M Karras',
        image: '/assets/biomorphic_orchid_1788289722363.jpg',
        likes: 12,
        isPrivate: true,
        rankTier: 'S',
        rankScore: 98
      }
    ]
  },
  {
    id: 'silo-elena',
    name: 'elena-vance-sandbox',
    title: '🔒 Elena Vance Sandbox',
    icon: '⚡',
    isPrivate: true,
    isSilo: true,
    type: 'private-solo',
    owner: { name: 'Elena Vance', tag: 'elena', role: 'Art Director', avatarColor: '#a855f7', avatarEmoji: '⚡' },
    theme: 'biomorphic',
    topic: 'Private creative sandbox for Elena Vance. Exploring vascular bioluminescence and fluid chrome pistils.',
    ambient: {
      accent: '#a855f7',
      glow: 'rgba(168, 85, 247, 0.4)',
      from: 'rgba(168, 85, 247, 0.18)',
      to: 'rgba(236, 72, 153, 0.08)'
    },
    styleDna: {
      prefix: 'bioluminescent orchid petals with pulsating cyan vascular veins, liquid chrome pistil, 8k octane',
      negative: 'lowres, blurry, cartoon, flat',
      cfgScale: 8.0,
      steps: 28,
      sampler: 'DPM++ 2M Karras',
      seed: 882910,
      activeTokens: [
        { name: 'Vascular Veins', weight: 1.5 },
        { name: 'Liquid Chrome', weight: 1.3 }
      ]
    },
    quickTokens: ['Vascular Veins', 'Liquid Chrome', 'Deep Void', 'Pulsating Petals'],
    collaborators: [
      { id: 'c1', name: 'Elena Vance', tag: 'elena', isSelf: false, role: 'Owner', avatarColor: '#a855f7', avatarEmoji: '⚡' },
      { id: 'user', name: 'You (Invited Co-Creator)', tag: 'you', isSelf: true, role: 'Invited Lead', avatarColor: '#06b6d4', avatarEmoji: '🧑' }
    ],
    artworks: [
      INITIAL_ART_CATALOG[0]
    ]
  },

  // ========================================================================
  // 3. PRIVATE CREATOR GROUP STREAMS (Invite-Only Creator Clan Group Chats)
  // ========================================================================
  {
    id: 'group-alpha',
    name: 'alpha-syndicate-mesh',
    title: '👥 Alpha Syndicate Mesh',
    icon: '👥',
    isPrivate: true,
    isGroup: true,
    type: 'private-group',
    inviteCode: 'ALPHA-902',
    invitedCount: 3,
    topic: 'Invite-only rapid prototyping group stream for senior mesh creators. Collaborative live canvas & confidential prompt sync.',
    ambient: {
      accent: '#f59e0b',
      glow: 'rgba(245, 158, 11, 0.4)',
      from: 'rgba(245, 158, 11, 0.18)',
      to: 'rgba(239, 68, 68, 0.08)'
    },
    styleDna: {
      prefix: 'alpha syndicate hyper-refined volumetric artwork, gold filigree, obsidian reflections, cinematic rim light',
      negative: 'lowres, blurry, cartoon',
      cfgScale: 8.0,
      steps: 30,
      sampler: 'DPM++ 2M Karras',
      seed: 991823,
      activeTokens: [
        { name: 'Gold Filigree', weight: 1.5 },
        { name: 'Obsidian Sheen', weight: 1.3 },
        { name: 'Cinematic Flare', weight: 1.2 }
      ]
    },
    quickTokens: ['Gold Filigree', 'Obsidian Sheen', 'Cinematic Flare', 'Prismatic Core', 'Volumetric Fog'],
    collaborators: [
      { id: 'user', name: 'You', tag: 'you', isSelf: true, role: 'Group Founder', avatarColor: '#06b6d4', avatarEmoji: '🧑' },
      { id: 'c1', name: 'Elena Vance', tag: 'elena', role: 'Art Director', avatarColor: '#a855f7', avatarEmoji: '⚡' },
      { id: 'c2', name: 'Kai Takahashi', tag: 'kai', role: '3D/VFX Lead', avatarColor: '#3b82f6', avatarEmoji: '🎨' }
    ],
    artworks: [
      {
        id: '801',
        roomId: 'group-alpha',
        author: { name: 'Elena Vance', tag: 'elena', role: 'Art Director', avatarColor: '#a855f7', avatarEmoji: '⚡' },
        timestamp: '3m ago',
        prompt: 'syndicate master key visual: golden filigree mechanical orchid encased in dark amber resin',
        tokens: ['Gold Filigree', 'Obsidian Sheen'],
        seed: 991823,
        guidance: 8.0,
        steps: 30,
        aspectRatio: '4:5',
        aspectClass: 'aspect-4-5',
        sampler: 'DPM++ 2M Karras',
        image: '/assets/biomorphic_orchid_1788289722363.jpg',
        likes: 24,
        isPrivateGroup: true,
        rankTier: 'S',
        rankScore: 99
      },
      {
        id: '802',
        roomId: 'group-alpha',
        author: { name: 'Kai Takahashi', tag: 'kai', role: '3D/VFX Lead', avatarColor: '#3b82f6', avatarEmoji: '🎨' },
        timestamp: '1m ago',
        prompt: 'syndicate kinetic obsidian lotus floating over gold mercury pool with laser grid',
        tokens: ['Obsidian Sheen', 'Cinematic Flare'],
        seed: 441092,
        guidance: 7.8,
        steps: 28,
        aspectRatio: '1:1',
        aspectClass: 'aspect-1-1',
        sampler: 'DPM++ 2M Karras',
        image: '/assets/biomorphic_lotus_1788289879985.jpg',
        likes: 19,
        isPrivateGroup: true,
        rankTier: 'A',
        rankScore: 94
      }
    ]
  },
  {
    id: 'group-3d',
    name: '3d-worldbuilders-clan',
    title: '👥 3D Worldbuilding Clan',
    icon: '👥',
    isPrivate: true,
    isGroup: true,
    type: 'private-group',
    inviteCode: 'WORLD-414',
    invitedCount: 4,
    topic: 'Private multi-creator 3D asset generation room with synchronized texture nodes and kinetic mesh shaders.',
    ambient: {
      accent: '#3b82f6',
      glow: 'rgba(59, 130, 246, 0.4)',
      from: 'rgba(59, 130, 246, 0.18)',
      to: 'rgba(16, 185, 129, 0.08)'
    },
    styleDna: {
      prefix: '3D worldbuilding master asset, volumetric mist, kinetic shaders, unreal engine 5 render, 8k',
      negative: 'lowres, noisy, flat',
      cfgScale: 8.0,
      steps: 30,
      sampler: 'Euler Ancestral',
      seed: 774102,
      activeTokens: [
        { name: 'Kinetic Shader', weight: 1.4 },
        { name: 'Volumetric Mist', weight: 1.3 },
        { name: 'Mesh Lattice', weight: 1.2 }
      ]
    },
    quickTokens: ['Kinetic Shader', 'Volumetric Mist', 'Mesh Lattice', 'Mercury Pool', 'Prismatic Dispersion'],
    collaborators: [
      { id: 'user', name: 'You', tag: 'you', isSelf: true, role: 'Lead Architect', avatarColor: '#06b6d4', avatarEmoji: '🧑' },
      { id: 'c2', name: 'Kai Takahashi', tag: 'kai', role: '3D/VFX Lead', avatarColor: '#3b82f6', avatarEmoji: '🎨' },
      { id: 'c3', name: 'Mira Sol', tag: 'mira', role: 'Generative Artist', avatarColor: '#10b981', avatarEmoji: '🌿' },
      { id: 'c5', name: 'Ren Kuroda', tag: 'ren', role: 'Concept Lead', avatarColor: '#ec4899', avatarEmoji: '🌆' }
    ],
    artworks: [
      {
        id: '803',
        roomId: 'group-3d',
        author: { name: 'Kai Takahashi', tag: 'kai', role: '3D/VFX Lead', avatarColor: '#3b82f6', avatarEmoji: '🎨' },
        timestamp: '12m ago',
        prompt: '3D cybernetic lotus floating on mercury pool with volumetric mist and cyan lighting',
        tokens: ['Kinetic Shader', 'Volumetric Mist'],
        seed: 774102,
        guidance: 8.0,
        steps: 30,
        aspectRatio: '4:5',
        aspectClass: 'aspect-4-5',
        sampler: 'Euler Ancestral',
        image: '/assets/biomorphic_lotus_1788289879985.jpg',
        likes: 31,
        isPrivateGroup: true,
        rankTier: 'S',
        rankScore: 97
      }
    ]
  },
  {
    id: 'group-cyber',
    name: 'cyberpunk-vanguard',
    title: '👥 Cyberpunk Vanguard',
    icon: '👥',
    isPrivate: true,
    isGroup: true,
    type: 'private-group',
    inviteCode: 'VANG-550',
    invitedCount: 3,
    topic: 'Confidential concept art room for next-gen neon aesthetics, holographic streetscapes, and crystallized cyber orchids.',
    ambient: {
      accent: '#ec4899',
      glow: 'rgba(236, 72, 153, 0.4)',
      from: 'rgba(236, 72, 153, 0.18)',
      to: 'rgba(59, 130, 246, 0.08)'
    },
    styleDna: {
      prefix: 'cyberpunk vanguard neon aesthetic, iridescent chromatic dispersion, wet asphalt reflections, 8k octane',
      negative: 'daylight, cartoon, blurry',
      cfgScale: 7.8,
      steps: 30,
      sampler: 'DPM++ 2M Karras',
      seed: 928311,
      activeTokens: [
        { name: 'Neon Dispersion', weight: 1.5 },
        { name: 'Obsidian Asphalt', weight: 1.2 }
      ]
    },
    quickTokens: ['Neon Dispersion', 'Obsidian Asphalt', 'Holographic Banner', 'Cyber Orchid', 'Chromatic Flare'],
    collaborators: [
      { id: 'user', name: 'You', tag: 'you', isSelf: true, role: 'Member', avatarColor: '#06b6d4', avatarEmoji: '🧑' },
      { id: 'c5', name: 'Ren Kuroda', tag: 'ren', role: 'Group Lead', avatarColor: '#ec4899', avatarEmoji: '🌆' },
      { id: 'c1', name: 'Elena Vance', tag: 'elena', role: 'Art Director', avatarColor: '#a855f7', avatarEmoji: '⚡' }
    ],
    artworks: [
      {
        id: '804',
        roomId: 'group-cyber',
        author: { name: 'Ren Kuroda', tag: 'ren', role: 'Group Lead', avatarColor: '#ec4899', avatarEmoji: '🌆' },
        timestamp: '8m ago',
        prompt: 'crystallized cybernetic orchid with iridescent holographic chromatic dispersion, neon reflections',
        tokens: ['Neon Dispersion', 'Obsidian Asphalt'],
        seed: 928311,
        guidance: 7.8,
        steps: 30,
        aspectRatio: '4:5',
        aspectClass: 'aspect-4-5',
        sampler: 'DPM++ 2M Karras',
        image: '/assets/biomorphic_orchid_1788289722363.jpg',
        likes: 27,
        isPrivateGroup: true,
        rankTier: 'S',
        rankScore: 96
      }
    ]
  }
];
