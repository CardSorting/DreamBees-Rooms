import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'DreamBees Rooms — Collaborative Latent Style Substrate',
    short_name: 'DreamBees',
    description: 'Collaborative AI style rooms, live esports battle royale tournaments, and pump.fun token derivatives exchange.',
    start_url: '/',
    display: 'standalone',
    background_color: '#070a13',
    theme_color: '#06b6d4',
    orientation: 'any',
    icons: [
      {
        src: '/assets/biomorphic_orchid_1788289722363.jpg',
        sizes: '192x192',
        type: 'image/jpeg',
        purpose: 'any',
      },
      {
        src: '/assets/biomorphic_orchid_1788289722363.jpg',
        sizes: '512x512',
        type: 'image/jpeg',
        purpose: 'any',
      },
    ],
    shortcuts: [
      {
        name: 'Live Stream',
        url: '/stream',
        description: 'Explore live incoming collaborative generative stream',
      },
      {
        name: 'Tournament Arena',
        url: '/tournament',
        description: 'Single-elimination esports duel tournament arena',
      },
      {
        name: 'Pump Derivatives',
        url: '/derivatives',
        description: 'Tokenized prompt curves and live trading exchange',
      },
      {
        name: 'Studio Wallet',
        url: '/wallet',
        description: 'Solana vault treasury and transaction ledger',
      },
    ],
  };
}
