import { notFound } from 'next/navigation';
import { solanaPreviewEnabled } from '@/lib/solana-release';
import { studioSocialImage } from '@/components/studio/StudioSocialImage';
export const alt = 'DreamBees Rooms';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export default function Image() { if (!solanaPreviewEnabled) notFound(); return studioSocialImage(); }
