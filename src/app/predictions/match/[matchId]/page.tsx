import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { TaxonomyService } from '../../../../services/taxonomyService';
import { PredictionsView } from '../../../../components/predictions/PredictionsView';

interface PageProps {
  params: Promise<{
    matchId: string;
  }>;
}

export async function generateStaticParams() {
  return TaxonomyService.PREDICTION_MATCH_IDS.map((matchId) => ({
    matchId,
  }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { matchId } = await params;
  const matchName = TaxonomyService.PREDICTION_MATCH_NAMES[matchId] || `Clash Match #${matchId.toUpperCase()}`;
  const canonicalUrl = TaxonomyService.getCanonicalUrl(`/predictions/match/${matchId}`);

  return {
    title: `${matchName} — Predictions Market | DreamBees`,
    description: `Real-time audience predictions and parimutuel odds for ${matchName}. Live prompt battles with anti-whale quadratic influence.`,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title: `${matchName} — Live Predictions | DreamBees`,
      description: `Predict the outcome of ${matchName} with quadratic crowd-voting and parimutuel prize pools.`,
      url: canonicalUrl,
      type: 'website',
      images: [
        {
          url: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=1200&h=630&q=80',
          width: 1200,
          height: 630,
          alt: `${matchName} Live Predictions`,
        },
      ],
    },
  };
}

export default async function PredictionMatchPage({ params }: PageProps) {
  const { matchId } = await params;

  if (!TaxonomyService.PREDICTION_MATCH_IDS.includes(matchId as any)) {
    notFound();
  }

  const matchName = TaxonomyService.PREDICTION_MATCH_NAMES[matchId] || `Match #${matchId.toUpperCase()}`;
  const jsonLd = TaxonomyService.getBreadcrumbSchema([
    { name: 'Home', path: '/' },
    { name: 'Predictions', path: '/predictions' },
    { name: matchName, path: `/predictions/match/${matchId}` },
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <PredictionsView initialMatchId={matchId} />
    </>
  );
}
