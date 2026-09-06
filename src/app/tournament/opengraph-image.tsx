import { ImageResponse } from 'next/og';

export const runtime = 'nodejs';
export const alt = 'DreamBees World Invitational — Battle Royale Arena';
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
          background: 'linear-gradient(135deg, #090306 0%, #1a0810 50%, #030712 100%)',
          color: '#ffffff',
          fontFamily: 'sans-serif',
          position: 'relative',
        }}
      >
        {/* Ambient Glow */}
        <div
          style={{
            position: 'absolute',
            top: '-20%',
            right: '-10%',
            width: '600px',
            height: '600px',
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(239,68,68,0.25) 0%, transparent 70%)',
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
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <span style={{ fontSize: '32px' }}>⚔️</span>
            <span style={{ fontSize: '24px', fontWeight: 800, color: '#f87171' }}>
              DreamBees Esports • World Invitational
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              padding: '6px 16px',
              borderRadius: '999px',
              background: 'rgba(239,68,68,0.2)',
              border: '1px solid rgba(239,68,68,0.4)',
              fontSize: '15px',
              color: '#fca5a5',
              fontWeight: 800,
            }}
          >
            <span>● LIVE ARENA • ROUND OF 8</span>
          </div>
        </div>

        {/* Center Title & Match Info */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', position: 'relative' }}>
          <div
            style={{
              display: 'flex',
              fontSize: '62px',
              fontWeight: 900,
              letterSpacing: '-0.03em',
              lineHeight: 1.1,
              color: '#ffffff',
            }}
          >
            <span>Single Elimination Battle Royale</span>
          </div>
          <div style={{ display: 'flex', fontSize: '22px', color: '#cbd5e1', maxWidth: '900px' }}>
            <span>
              Real-time APM voting, Nitro Combo Multipliers, and Parimutuel Prediction Markets.
            </span>
          </div>

          {/* Active Duel Pill */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '20px',
              marginTop: '8px',
              padding: '16px 28px',
              borderRadius: '16px',
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.12)',
            }}
          >
            <span style={{ fontSize: '22px', fontWeight: 800, color: '#38bdf8' }}>🧑 You (LeadDesigner)</span>
            <span style={{ fontSize: '18px', fontWeight: 900, color: '#ef4444' }}>VS</span>
            <span style={{ fontSize: '22px', fontWeight: 800, color: '#fbbf24' }}>🧑‍🚀 Kai Takahashi</span>
            <span style={{ fontSize: '16px', color: '#94a3b8', marginLeft: '12px' }}>Judge Controlled • Max 3m Round</span>
          </div>
        </div>

        {/* Bottom Metrics Bar */}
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
          <span>🏆 500 REP Championship Prize</span>
          <span>dreambeesai.com/tournament</span>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
