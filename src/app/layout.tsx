import React from 'react';
import { Inter, JetBrains_Mono, Outfit } from 'next/font/google';

import '../styles/base.css';
import '../styles/layout.css';
import '../styles/masonry.css';
import '../styles/floating-bar.css';
import '../styles/views.css';
import '../styles/animations.css';
import '../styles/multiplayer.css';
import '../styles/side-chat.css';
import '../styles/spaces.css';
import '../styles/prestige.css';
import '../styles/battleRoyale.css';
import '../styles/derivativesMarket.css';
import '../styles/left-sidebar.css';
import '../styles/profile-watchlist.css';
import '../styles/wallet.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

const outfit = Outfit({
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
});

export const metadata = {
  title: 'DreamBees Rooms — Collaborative Latent Style Substrate',
  description: 'Collaborative AI style rooms with a real-time live masonry stream and floating creation dock.',
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable} ${outfit.variable}`}>
      <body>{children}</body>
    </html>
  );
}
