import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { updateSession } from '@/utils/supabase/middleware';

export async function proxy(request: NextRequest) {
  const url = request.nextUrl.clone();
  const { pathname } = url;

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
  response.headers.set('X-Request-Id', requestId);
  response.headers.set('X-Canonical-Domain', 'dreambeesai.com');
  return response;
}

export const config = {
  matcher: [
    '/((?!_next/|assets/|favicon.ico|sw.js|manifest.webmanifest|robots.txt|sitemap|feed.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff|woff2|mp4|mp3)$).*)',
  ],
};
