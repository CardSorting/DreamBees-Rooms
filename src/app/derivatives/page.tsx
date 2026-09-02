import type { Metadata } from 'next';
import { TaxonomyService, PRODUCTION_DOMAIN } from '../../services/taxonomyService';
import { DerivativesView } from '../../components/DerivativesView';

export const metadata: Metadata = {
  title: 'Pump Derivatives ($MC) Exchange — Tokenized Latent Prompt Curves',
  description: 'Explore live bonding curves, real-time market cap rankings, trending tokenized prompts, and decentralized design liquidity.',
  alternates: {
    canonical: TaxonomyService.getCanonicalUrl('/derivatives'),
  },
  openGraph: {
    title: 'Pump Derivatives Exchange | DreamBees',
    description: 'Explore live bonding curves, real-time market cap rankings, and tokenized latent prompts.',
    url: TaxonomyService.getCanonicalUrl('/derivatives'),
    images: [
      {
        url: `${PRODUCTION_DOMAIN}/assets/biomorphic_orchid_1788289722363.jpg`,
        width: 1200,
        height: 630,
        alt: 'Pump Derivatives Exchange',
      }
    ],
  },
};

export default function DerivativesPage() {
  return <DerivativesView />;
}
