import { ImageResponse } from 'next/og';
import { TaxonomyService } from '../../../services/taxonomyService';
import { formatDisplayTicker } from '../../../lib/routes';

export const runtime = 'nodejs';
export const alt = 'DreamBees Token Trading Terminal';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export function generateStaticParams() {
  return TaxonomyService.getAllTokenTickers().map(ticker => ({ ticker }));
}

export default async function Image({
  params,
}: {
  params: Promise<{ ticker: string }>;
}) {
  const { ticker } = await params;
  const symbol = formatDisplayTicker(ticker);
  const meta = TaxonomyService.resolveTokenMeta(ticker);

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '60px 80px',
          background: 'linear-gradient(135deg, #050811 0%, #0c1222 50%, #030712 100%)',
          color: '#ffffff',
          fontFamily: 'sans-serif',
          position: 'relative',
        }}
      >
        {/* Glow */}
        <div
          style={{
            position: 'absolute',
            top: '-20%',
            left: '-10%',
            width: '600px',
            height: '600px',
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(16,185,129,0.2) 0%, transparent 70%)',
          }}
        />

        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            position: 'relative',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <span style={{ fontSize: '32px' }}>📈</span>
            <span style={{ fontSize: '24px', fontWeight: 800, color: '#94a3b8' }}>
              DreamBees Pump Derivatives Exchange
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              padding: '6px 16px',
              borderRadius: '999px',
              background: 'rgba(16,185,129,0.15)',
              border: '1px solid rgba(16,185,129,0.3)',
              fontSize: '16px',
              color: '#34d399',
              fontWeight: 800,
            }}
          >
            <span>{`${meta.change} 24H`}</span>
          </div>
        </div>

        {/* Center Token Metrics */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', position: 'relative' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '20px' }}>
            <div
              style={{
                display: 'flex',
                fontSize: '72px',
                fontWeight: 900,
                letterSpacing: '-0.03em',
                color: '#ffffff',
              }}
            >
              <span>{symbol}</span>
            </div>
            <div style={{ display: 'flex', fontSize: '28px', color: '#94a3b8', fontWeight: 600 }}>
              <span>{meta.name}</span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '36px', marginTop: '8px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={{ fontSize: '15px', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>Price</span>
              <span style={{ fontSize: '36px', fontWeight: 800, color: '#38bdf8' }}>{meta.price}</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={{ fontSize: '15px', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>Market Cap</span>
              <span style={{ fontSize: '36px', fontWeight: 800, color: '#f8fafc' }}>{meta.mc}</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={{ fontSize: '15px', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>Bonding Progress</span>
              <span style={{ fontSize: '36px', fontWeight: 800, color: '#a78bfa' }}>68% Migrated</span>
            </div>
          </div>
        </div>

        {/* Bottom Banner */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            position: 'relative',
            paddingTop: '24px',
            borderTop: '1px solid rgba(255,255,255,0.1)',
            fontSize: '18px',
            color: '#94a3b8',
          }}
        >
          <span>⚡ Live Solana OHLCV Candlestick Terminal</span>
          <span>🔒 Decentralized Tokenized Prompt Liquidity</span>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
