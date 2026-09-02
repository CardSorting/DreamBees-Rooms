import { ImageResponse } from 'next/og';

export const runtime = 'nodejs';
export const alt = 'DreamBees Rooms — Collaborative Latent Style Substrate';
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
          background: 'linear-gradient(135deg, #070a13 0%, #0f172a 50%, #030712 100%)',
          color: '#ffffff',
          fontFamily: 'sans-serif',
          position: 'relative',
        }}
      >
        {/* Ambient background glows */}
        <div
          style={{
            position: 'absolute',
            top: '-10%',
            left: '-10%',
            width: '600px',
            height: '600px',
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(6,182,212,0.25) 0%, transparent 70%)',
          }}
        />
        <div
          style={{
            position: 'absolute',
            bottom: '-10%',
            right: '-10%',
            width: '600px',
            height: '600px',
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(99,102,241,0.25) 0%, transparent 70%)',
          }}
        />

        {/* Top Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            position: 'relative',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '16px',
            }}
          >
            <div
              style={{
                width: '48px',
                height: '48px',
                borderRadius: '14px',
                background: 'linear-gradient(135deg, #06b6d4, #3b82f6)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '24px',
              }}
            >
              🐝
            </div>
            <span
              style={{
                fontSize: '28px',
                fontWeight: 800,
                letterSpacing: '-0.02em',
                background: 'linear-gradient(to right, #ffffff, #cbd5e1)',
                backgroundClip: 'text',
                color: 'transparent',
              }}
            >
              DreamBees AI
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '8px 20px',
              borderRadius: '999px',
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.12)',
              fontSize: '16px',
              color: '#38bdf8',
              fontWeight: 700,
            }}
          >
            <span>●</span>
            <span>42 NODES LIVE • LATENT MESH</span>
          </div>
        </div>

        {/* Main Center Callout */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
            position: 'relative',
            maxWidth: '900px',
          }}
        >
          <h1
            style={{
              fontSize: '62px',
              fontWeight: 900,
              lineHeight: 1.1,
              letterSpacing: '-0.03em',
              margin: 0,
              background: 'linear-gradient(to right, #ffffff 30%, #38bdf8 70%, #818cf8 100%)',
              backgroundClip: 'text',
              color: 'transparent',
            }}
          >
            Collaborative Style Rooms & Pump Derivatives Exchange
          </h1>
          <p
            style={{
              fontSize: '24px',
              color: '#94a3b8',
              margin: 0,
              lineHeight: 1.4,
            }}
          >
            Live generative canvas, esports single elimination battle royale tournaments, and real-time Solana bonding curves.
          </p>
        </div>

        {/* Bottom Metrics / Features Row */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '16px',
            position: 'relative',
          }}
        >
          {['⚡ Live Stream', '🏆 Battle Royale', '📈 Pump Derivatives', '💼 Studio Treasury'].map(
            (label, i) => (
              <div
                key={i}
                style={{
                  padding: '12px 24px',
                  borderRadius: '12px',
                  background: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  fontSize: '18px',
                  fontWeight: 700,
                  color: '#e2e8f0',
                }}
              >
                {label}
              </div>
            )
          )}
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
