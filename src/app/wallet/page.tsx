import type { Metadata } from 'next';
import { TaxonomyService, PRODUCTION_DOMAIN } from '../../services/taxonomyService';
import { AccountWallet } from '../../components/AccountWallet';
import { JsonLd } from '../../components/seo/JsonLd';

export const metadata: Metadata = {
  title: 'Studio Web3 Wallet & Treasury — Solana Liquidity & Transaction Ledger',
  description: 'Manage studio crypto treasury, Solana liquidity vaults, studio tournament assets, and real-time transaction ledger in DreamBees.',
  alternates: {
    canonical: TaxonomyService.getCanonicalUrl('/wallet'),
  },
  openGraph: {
    title: 'Studio Web3 Wallet & Treasury | DreamBees',
    description: 'Manage studio crypto treasury, Solana liquidity vaults, studio tournament assets, and real-time transaction ledger.',
    url: TaxonomyService.getCanonicalUrl('/wallet'),
    images: [
      {
        url: `${PRODUCTION_DOMAIN}/wallet/opengraph-image`,
        width: 1200,
        height: 630,
        alt: 'Studio Web3 Wallet & Treasury',
      }
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Studio Web3 Wallet & Treasury | DreamBees',
    description: 'Manage studio crypto treasury, Solana liquidity vaults, studio tournament assets, and real-time transaction ledger.',
    images: [`${PRODUCTION_DOMAIN}/wallet/twitter-image`],
  },
};

export default function WalletPage() {
  const walletJsonLd = TaxonomyService.getWalletJsonLd();
  const breadcrumbsJsonLd = TaxonomyService.getBreadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'Studio Web3 Wallet', path: '/wallet' },
  ]);

  return (
    <>
      <JsonLd data={walletJsonLd} />
      <JsonLd data={breadcrumbsJsonLd} />
      <AccountWallet />
    </>
  );
}
