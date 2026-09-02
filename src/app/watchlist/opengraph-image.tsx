import { ImageResponse } from 'next/og';

export const runtime = 'nodejs';
export const alt = 'DreamBees Watchlist & Bookmarks';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function Image() {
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
          background: 'linear-gradient(135deg, #0d0a03 0%, #1c1404 50%, #030712 100%)',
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
            right: '-10%',
            width: '600px',
            height: '600px',
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(245,158,11,0.22) 0%, transparent 70%)',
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
            <span style={{ fontSize: '32px' }}>🔖</span>
            <span style={{ fontSize: '24px', fontWeight: 800, color: '#fbbf24' }}>
              DreamBees AI • Watchlist
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              padding: '6px 16px',
              borderRadius: '999px',
              background: 'rgba(245,158,11,0.15)',
              border: '1px solid rgba(245,158,11,0.3)',
              fontSize: '15px',
              color: '#fde047',
              fontWeight: 800,
            }}
          >
            <span>⭐ LIVE REAL-TIME FEEDS</span>
          </div>
        </div>

        {/* Center */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', position: 'relative' }}>
          <div
            style={{
              display: 'flex',
              fontSize: '58px',
              fontWeight: 900,
              letterSpacing: '-0.03em',
              lineHeight: 1.1,
              color: '#ffffff',
            }}
          >
            <span>Watched Tokens & Saved Artworks</span>
          </div>
          <div style={{ display: 'flex', fontSize: '22px', color: '#cbd5e1', maxWidth: '900px' }}>
            <span>
              Real-time portfolio tracking, starred bonding curve tokens, prompt bookmarks, and latent visual favorites.
            </span>
          </div>

          {/* Metrics Pill */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '24px',
              marginTop: '8px',
              padding: '16px 28px',
              borderRadius: '16px',
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.12)',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={{ fontSize: '13px', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 700 }}>Monitored Assets</span>
              <span style={{ fontSize: '36px', fontWeight: 900, color: '#fbbf24' }}>14 Tokens</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', borderLeft: '1px solid rgba(255,255,255,0.1)', paddingLeft: '24px' }}>
              <span style={{ fontSize: '13px', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 700 }}>Saved Artworks</span>
              <span style={{ fontSize: '36px', fontWeight: 900, color: '#38bdf8' }}>8 Bookmarks</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', borderLeft: '1px solid rgba(255,255,255,0.1)', paddingLeft: '24px' }}>
              <span style={{ fontSize: '13px', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 700 }}>Curve Progress</span>
              <span style={{ fontSize: '36px', fontWeight: 900, color: '#34d399' }}>68% Avg</span>
            </div>
          </div>
        </div>

        {/* Bottom Bar */}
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
          <span>⭐ Instant 1-Click Star & Remix</span>
          <span>dreambeesai.com/watchlist</span>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
