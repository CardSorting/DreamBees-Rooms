import { ImageResponse } from 'next/og';
import { TaxonomyService } from '../../../services/taxonomyService';

export const runtime = 'nodejs';
export const alt = 'DreamBees Creator Profile';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export function generateStaticParams() {
  return TaxonomyService.getAllCreatorHandles().map(handle => ({ handle }));
}

export default async function Image({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  const { handle } = await params;
  const author = TaxonomyService.resolveCreator(handle);
  const cleanHandle = handle.replace(/^@/, '');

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
          background: 'linear-gradient(135deg, #030712 0%, #0f172a 50%, #080d1a 100%)',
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
            background: 'radial-gradient(circle, rgba(6,182,212,0.2) 0%, transparent 70%)',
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
            <span style={{ fontSize: '32px' }}>🐝</span>
            <span style={{ fontSize: '24px', fontWeight: 800, color: '#94a3b8' }}>
              DreamBees AI • Creator Profile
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
              color: '#fbbf24',
              fontWeight: 800,
            }}
          >
            <span>👑 SOVEREIGN CREATOR</span>
          </div>
        </div>

        {/* Center Creator Identity */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '32px', position: 'relative' }}>
          <div
            style={{
              width: '120px',
              height: '120px',
              borderRadius: '50%',
              background: 'linear-gradient(135deg, #0284c7, #6366f1)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '54px',
              border: '4px solid rgba(255,255,255,0.2)',
            }}
          >
            <span>{author.avatarEmoji || '🧑'}</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div
              style={{
                display: 'flex',
                fontSize: '56px',
                fontWeight: 900,
                letterSpacing: '-0.02em',
                color: '#ffffff',
              }}
            >
              <span>{author.name}</span>
            </div>
            <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
              <span style={{ fontSize: '24px', color: '#38bdf8', fontWeight: 700 }}>
                {`@${cleanHandle}`}
              </span>
              <span style={{ fontSize: '20px', color: '#94a3b8' }}>
                {author.role || 'Generative Artist & Sovereign Architect'}
              </span>
            </div>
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
          }}
        >
          <div style={{ display: 'flex', gap: '36px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={{ fontSize: '14px', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>Synthesized</span>
              <span style={{ fontSize: '28px', fontWeight: 800, color: '#f8fafc' }}>18 Artworks</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={{ fontSize: '14px', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>Community Favor</span>
              <span style={{ fontSize: '28px', fontWeight: 800, color: '#fbbf24' }}>890 REP</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={{ fontSize: '14px', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>Royalty Tier</span>
              <span style={{ fontSize: '28px', fontWeight: 800, color: '#34d399' }}>1.5% Active</span>
            </div>
          </div>

          <div style={{ display: 'flex', fontSize: '18px', color: '#94a3b8' }}>
            <span>dreambeesai.com/u/{cleanHandle}</span>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
