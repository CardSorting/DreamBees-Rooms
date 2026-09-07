import { solanaPreviewEnabled, frozenSolanaResponse, isFrozenSolanaPath } from '@/lib/solana-release';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { updateSession } from '@/utils/supabase/middleware';

export async function proxy(request: NextRequest) {
  const url = request.nextUrl.clone();
  const { pathname } = url;
  if (!solanaPreviewEnabled && isFrozenSolanaPath(pathname)) return frozenSolanaResponse();

  let needsRedirect = false;
  let cleanPath = pathname;

  // Canonical redirects happen before auth; the destination refreshes sessions.
  if (cleanPath.length > 1 && cleanPath.endsWith('/')) {
    cleanPath = cleanPath.slice(0, -1);
    needsRedirect = true;
  }

  if (cleanPath.startsWith('/u/@')) {
    cleanPath = `/u/${cleanPath.slice(4)}`;
    needsRedirect = true;
  }

  if (cleanPath === '/derivatives' || cleanPath.startsWith('/derivatives/')) {
    url.pathname = '/rooms/mainstream';
    return NextResponse.redirect(url, 308);
  }

  if (/^\/u\/[^/]+\/tokens\/?$/.test(cleanPath)) {
    const handle = cleanPath.split('/')[2];
    url.pathname = `/u/${handle}/artworks`;
    return NextResponse.redirect(url, 308);
  }

  if (cleanPath.startsWith('/rooms/')) {
    const segments = cleanPath.split('/');
    if (segments.length >= 3) {
      const rawSlug = segments[2];
      const normalizedSlug = rawSlug.toLowerCase();
      if (rawSlug !== normalizedSlug) {
        segments[2] = normalizedSlug;
        cleanPath = segments.join('/');
        needsRedirect = true;
      }
    }
  }

  if (needsRedirect) {
    url.pathname = cleanPath;
    return NextResponse.redirect(url, 308);
  }

  const response = await updateSession(request);
  const requestId = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
  const nonce = typeof crypto !== 'undefined' && crypto.randomUUID ? Buffer.from(crypto.randomUUID()).toString('base64') : 'default-nonce';

  const csp = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-eval' 'unsafe-inline' https://challenges.cloudflare.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://challenges.cloudflare.com",
    "frame-src 'self' https://challenges.cloudflare.com",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');

  response.headers.set('X-Request-Id', requestId);
  response.headers.set('X-Nonce', nonce);
  response.headers.set('Content-Security-Policy', csp);
  response.headers.set('X-Canonical-Domain', 'dreambeesai.com');
  return response;
}

export const config = {
  matcher: [
    '/((?!_next/|assets/|favicon.ico|sw.js|manifest.webmanifest|robots.txt|sitemap|feed.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff|woff2|mp4|mp3)$).*)',
  ],
};
