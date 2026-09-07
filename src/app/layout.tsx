import React from "react";
import { Inter, JetBrains_Mono, Outfit } from "next/font/google";

import "../styles/base.css";
import "../styles/layout.css";
import "../styles/masonry.css";
import "../styles/floating-bar.css";
import "../styles/views.css";
import "../styles/animations.css";
import "../styles/multiplayer.css";
import "../styles/prestige.css";
import "../styles/battleRoyale.css";
import "../styles/tournamentHub.css";
import "../styles/left-sidebar.css";
import "../styles/profile-watchlist.css";
import "../styles/wallet.css";
import "../styles/sportsbook.css";

import { AppShell } from "../components/AppShell";
import { PRODUCTION_DOMAIN } from "@/lib/site";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

export const metadata = {
  metadataBase: new URL(PRODUCTION_DOMAIN),
  title: {
    default: "DreamBees Rooms — Create together",
    template: "%s | DreamBees",
  },
  description:
    "Create images in shared rooms, exchange ideas, and keep your work connected.",
  keywords: [
    "AI generative art",
    "latent style substrate",
    "collaborative prompt rooms",
    "studio web3 wallet",
    "battle royale tournament",
    "solana web3 treasury",
    "dreambees",
  ],
  authors: [{ name: "DreamBees Studio Architecture", url: PRODUCTION_DOMAIN }],
  creator: "DreamBees AI",
  publisher: "DreamBees AI",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "DreamBees Rooms — Create together",
    description:
      "Create images in shared rooms, exchange ideas, and keep your work connected.",
    url: PRODUCTION_DOMAIN,
    siteName: "DreamBees AI",
    locale: "en_US",
    type: "website",
    images: [
      {
        url: `${PRODUCTION_DOMAIN}/opengraph-image`,
        width: 1200,
        height: 630,
        alt: "DreamBees Rooms — Latent Style Substrate",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "DreamBees Rooms — Create together",
    description:
      "Create images in shared rooms, exchange ideas, and keep your work connected.",
    site: "@dreambeesai",
    creator: "@dreambeesai",
    images: [`${PRODUCTION_DOMAIN}/opengraph-image`],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${jetbrainsMono.variable} ${outfit.variable}`}
    >
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link rel="dns-prefetch" href="https://fonts.googleapis.com" />
      </head>
      <body>
        <React.Suspense fallback={null}>
          <AppShell>{children}</AppShell>
        </React.Suspense>
      </body>
    </html>
  );
}
