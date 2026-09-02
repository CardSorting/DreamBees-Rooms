import type { Metadata } from 'next';
import { TaxonomyService, PRODUCTION_DOMAIN } from '../../../services/taxonomyService';
import { formatDisplayTicker, normalizeTicker } from '../../../lib/routes';
import { TokenTerminalView } from '../../../components/TokenTerminalView';
import { JsonLd } from '../../../components/seo/JsonLd';

export function generateStaticParams() {
  return TaxonomyService.getAllTokenTickers().map(ticker => ({ ticker }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ ticker: string }>;
}): Promise<Metadata> {
  const { ticker } = await params;
  const symbol = formatDisplayTicker(ticker);
  const cleanHandle = normalizeTicker(ticker);
  const canonical = TaxonomyService.getCanonicalUrl(`/derivatives/${cleanHandle}`);
  const imageUrl = `${PRODUCTION_DOMAIN}/assets/biomorphic_lotus_1788289879985.jpg`;

  return {
    title: `${symbol} Live Candlestick Chart & Trading Terminal`,
    description: `Trade ${symbol} tokenized prompt derivatives with real-time candlestick charts, buyer bubbles, order books, and Solana liquidity.`,
    alternates: {
      canonical: canonical,
    },
    openGraph: {
      title: `${symbol} Live Trading Terminal | DreamBees`,
      description: `Trade ${symbol} tokenized prompt derivatives with real-time candlestick charts, buyer bubbles, and order book.`,
      url: canonical,
      images: [
        {
          url: imageUrl,
          width: 1200,
          height: 630,
          alt: `${symbol} Trading Terminal`,
        }
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${symbol} Live Trading Terminal`,
      description: `Trade ${symbol} prompt derivatives with real-time candlestick charts.`,
      images: [imageUrl],
    },
  };
}

export default async function TokenPage({
  params,
}: {
  params: Promise<{ ticker: string }>;
}) {
  const { ticker } = await params;
  const symbol = formatDisplayTicker(ticker);
  const cleanHandle = normalizeTicker(ticker);
  const tokenJsonLd = TaxonomyService.getTokenJsonLd(symbol, symbol.replace('$', ''));
  const breadcrumbsJsonLd = TaxonomyService.getBreadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'Derivatives', path: '/derivatives' },
    { name: `${symbol} Terminal`, path: `/derivatives/${cleanHandle}` },
  ]);

  return (
    <>
      <JsonLd data={tokenJsonLd} />
      <JsonLd data={breadcrumbsJsonLd} />
      <TokenTerminalView ticker={ticker} />
    </>
  );
}
