import { ImageResponse } from 'next/og';
import { ROOMS } from '../../../data/roomsData';
import { INITIAL_ART_CATALOG } from '../../../data/artAssets';
import { TaxonomyService } from '../../../services/taxonomyService';

export const runtime = 'nodejs';
export const alt = 'DreamBees Synthesized Artwork';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export function generateStaticParams() {
  const allArts = [
    ...ROOMS.flatMap(r => r.artworks || []),
    ...INITIAL_ART_CATALOG,
  ];
  const uniqueIds = Array.from(new Set(allArts.map(a => String(a.id))));
  return uniqueIds.map(id => ({ id }));
}

export default async function Image({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const resolved = TaxonomyService.resolveArtwork(id);
  const artwork = resolved?.artwork;
  const prompt = artwork?.prompt || 'Collaborative latent style tensor visual';
  const author = artwork?.author?.name || 'Lead Designer';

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
          background: 'linear-gradient(135deg, #020617 0%, #0f172a 60%, #000000 100%)',
          color: '#ffffff',
          fontFamily: 'sans-serif',
          position: 'relative',
        }}
      >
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
            <span style={{ fontSize: '32px' }}>🎨</span>
            <span style={{ fontSize: '24px', fontWeight: 800, color: '#94a3b8' }}>
              {`DreamBees Latent Visual Artwork #${id}`}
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
            <span>⭐ S-TIER SYNTHESIS</span>
          </div>
        </div>

        {/* Center Prompt */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', position: 'relative' }}>
          <span style={{ fontSize: '16px', textTransform: 'uppercase', color: '#38bdf8', fontWeight: 800, letterSpacing: '0.08em' }}>
            Prompt DNA
          </span>
          <div
            style={{
              display: 'flex',
              fontSize: '34px',
              fontWeight: 700,
              lineHeight: 1.3,
              color: '#f8fafc',
              fontStyle: 'italic',
            }}
          >
            <span>{`"${prompt.length > 120 ? `${prompt.slice(0, 115)}...` : prompt}"`}</span>
          </div>
          <div style={{ display: 'flex', fontSize: '20px', color: '#94a3b8' }}>
            <span>{`Synthesized by ${author} on DreamBees Latent Mesh`}</span>
          </div>
        </div>

        {/* Bottom Parameters Matrix */}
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
          <span>DPM++ 2M Karras • CFG 7.5 • 25 Steps</span>
          <span>4K Resolution • Inspect Permalinks on dreambeesai.com</span>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
