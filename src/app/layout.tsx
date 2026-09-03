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
import '../styles/tournamentHub.css';
import '../styles/derivativesMarket.css';
import '../styles/left-sidebar.css';
import '../styles/profile-watchlist.css';
import '../styles/wallet.css';
import '../styles/sportsbook.css';

import { AppContextProvider } from '../context/AppContext';
import { AppShell } from '../components/AppShell';
import { JsonLd } from '../components/seo/JsonLd';
import { TaxonomyService, PRODUCTION_DOMAIN } from '../services/taxonomyService';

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
  metadataBase: new URL(PRODUCTION_DOMAIN),
  title: {
    default: 'DreamBees Rooms — Collaborative Latent Style Substrate',
    template: '%s | DreamBees'
  },
  description: 'Collaborative AI style rooms, live esports battle royale tournaments, studio Web3 wallet treasury, and real-time multiplayer latent generation.',
  keywords: [
    'AI generative art',
    'latent style substrate',
    'collaborative prompt rooms',
    'studio web3 wallet',
    'battle royale tournament',
    'solana web3 treasury',
    'dreambees'
  ],
  authors: [{ name: 'DreamBees Studio Architecture', url: PRODUCTION_DOMAIN }],
  creator: 'DreamBees AI',
  publisher: 'DreamBees AI',
  alternates: {
    canonical: '/',
  },
  openGraph: {
    title: 'DreamBees Rooms — Collaborative Latent Style Substrate',
    description: 'Collaborative AI style rooms, live esports battle royale tournaments, studio Web3 wallet treasury, and real-time multiplayer latent generation.',
    url: PRODUCTION_DOMAIN,
    siteName: 'DreamBees AI',
    locale: 'en_US',
    type: 'website',
    images: [
      {
        url: `${PRODUCTION_DOMAIN}/assets/biomorphic_orchid_1788289722363.jpg`,
        width: 1200,
        height: 630,
        alt: 'DreamBees Rooms — Latent Style Substrate',
      }
    ]
  },
  twitter: {
    card: 'summary_large_image',
    title: 'DreamBees Rooms — Collaborative Latent Style Substrate',
    description: 'Collaborative AI style rooms, live esports battle royale tournaments, studio Web3 wallet treasury, and real-time multiplayer latent generation.',
    site: '@dreambeesai',
    creator: '@dreambeesai',
    images: [`${PRODUCTION_DOMAIN}/assets/biomorphic_orchid_1788289722363.jpg`]
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const websiteJsonLd = TaxonomyService.getWebSiteJsonLd();
  const webAppJsonLd = TaxonomyService.getWebApplicationJsonLd();
  const faqJsonLd = TaxonomyService.getFaqJsonLd();
  const siteNavJsonLd = TaxonomyService.getSiteNavigationJsonLd();

  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable} ${outfit.variable}`}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://fonts.googleapis.com" />
        <link rel="dns-prefetch" href="https://images.unsplash.com" />
        <JsonLd data={websiteJsonLd} />
        <JsonLd data={webAppJsonLd} />
        <JsonLd data={faqJsonLd} />
        <JsonLd data={siteNavJsonLd} />
      </head>
      <body>
        <AppContextProvider>
          <React.Suspense fallback={null}>
            <AppShell>
              {children}
            </AppShell>
          </React.Suspense>
        </AppContextProvider>
      </body>
    </html>
  );
}
