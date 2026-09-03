import type { Metadata } from 'next';
import { TaxonomyService } from '../../services/taxonomyService';
import { PredictionsView } from '../../components/predictions/PredictionsView';

export const metadata: Metadata = {
  title: 'Arena Predictions Market — Live Prompt Battles | DreamBees',
  description: 'Participate in live competitive prompt battle predictions with real-time parimutuel pools, quadratic crowd influence, and instant credit settlement.',
  alternates: {
    canonical: TaxonomyService.getCanonicalUrl('/predictions'),
  },
  openGraph: {
    title: 'Arena Predictions Market — Live Prompt Battles | DreamBees',
    description: 'Participate in live competitive prompt battle predictions with real-time parimutuel pools, quadratic crowd influence, and instant credit settlement.',
    url: TaxonomyService.getCanonicalUrl('/predictions'),
    siteName: 'DreamBees Rooms',
    locale: 'en_US',
    type: 'website',
    images: [
      {
        url: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=1200&h=630&q=80',
        width: 1200,
        height: 630,
        alt: 'Arena Predictions Market & Live Match Forecasts',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Arena Predictions Market — Live Prompt Battles | DreamBees',
    description: 'Participate in live competitive prompt battle predictions with real-time parimutuel pools and quadratic crowd influence.',
    images: ['https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=1200&h=630&q=80'],
  },
};

export default function PredictionsPage() {
  const jsonLd = TaxonomyService.getBreadcrumbSchema([
    { name: 'Home', path: '/' },
    { name: 'Predictions', path: '/predictions' },
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <PredictionsView />
    </>
  );
}
