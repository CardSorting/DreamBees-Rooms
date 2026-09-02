import { ImageResponse } from 'next/og';
import { ROOMS } from '../../../data/roomsData';
import { TaxonomyService } from '../../../services/taxonomyService';

export const runtime = 'nodejs';
export const alt = 'DreamBees Collaborative Style Room';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export function generateStaticParams() {
  return ROOMS.map(r => ({ slug: r.id }));
}

export default async function Image({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const room = TaxonomyService.resolveRoom(slug);
  const collabCount = room.collaborators?.length || 1;
  const artCount = room.artworks?.length || 4;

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
          background: 'linear-gradient(135deg, #070a13 0%, #0f172a 60%, #020617 100%)',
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
            background: 'radial-gradient(circle, rgba(99,102,241,0.25) 0%, transparent 70%)',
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
              DreamBees AI • Collaborative Style Room
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              padding: '6px 16px',
              borderRadius: '999px',
              background: 'rgba(99,102,241,0.15)',
              border: '1px solid rgba(99,102,241,0.3)',
              fontSize: '15px',
              color: '#a5b4fc',
              fontWeight: 700,
            }}
          >
            <span>{room.isPrivate ? '🔒 PRIVATE SANDBOX' : '🌐 PUBLIC STREAM'}</span>
          </div>
        </div>

        {/* Center Info */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', position: 'relative' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
            <span style={{ fontSize: '64px' }}>{room.icon || '🌐'}</span>
            <div
              style={{
                display: 'flex',
                fontSize: '56px',
                fontWeight: 900,
                letterSpacing: '-0.02em',
                color: '#ffffff',
              }}
            >
              <span>{room.title}</span>
            </div>
          </div>
          <div style={{ display: 'flex', fontSize: '22px', color: '#cbd5e1', maxWidth: '900px', lineHeight: 1.4 }}>
            <span>{room.topic || 'Collaborative latent style synthesis canvas.'}</span>
          </div>
        </div>

        {/* Footer Metrics */}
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
          <div style={{ display: 'flex', gap: '12px' }}>
            {(room.quickTokens || ['biomorphic', 'cyberpunk', 'octane']).slice(0, 3).map((tok, i) => (
              <div
                key={i}
                style={{
                  display: 'flex',
                  padding: '8px 16px',
                  borderRadius: '999px',
                  background: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.12)',
                  fontSize: '15px',
                  color: '#e2e8f0',
                }}
              >
                <span>{`✨ ${tok}`}</span>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', gap: '24px', fontSize: '18px', color: '#94a3b8' }}>
            <span>{`👥 ${collabCount} Creators Active`}</span>
            <span>{`🎨 ${artCount} Artworks Synthesized`}</span>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
