import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function proxy(request: NextRequest) {
  const url = request.nextUrl.clone();
  const { pathname } = url;

  let needsRedirect = false;
  let cleanPath = pathname;

  // 1. Strip trailing slash (unless root /)
  if (cleanPath.length > 1 && cleanPath.endsWith('/')) {
    cleanPath = cleanPath.slice(0, -1);
    needsRedirect = true;
  }

  // 2. Canonicalize Creator Handle (/u/@LeadDesigner -> /u/LeadDesigner)
  if (cleanPath.startsWith('/u/@')) {
    cleanPath = `/u/${cleanPath.slice(4)}`;
    needsRedirect = true;
  }

  // 3. Canonicalize Derivatives Ticker (/derivatives/$QCAT or /derivatives/QCAT -> /derivatives/qcat)
  if (cleanPath.startsWith('/derivatives/')) {
    const segments = cleanPath.split('/');
    if (segments.length >= 3) {
      const rawTicker = segments[2];
      const normalizedTicker = rawTicker.replace(/^\$/, '').toLowerCase();
      if (rawTicker !== normalizedTicker) {
        segments[2] = normalizedTicker;
        cleanPath = segments.join('/');
        needsRedirect = true;
      }
    }
  }

  // 4. Lowercase Room Slugs (/rooms/Group-Alpha -> /rooms/group-alpha)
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

  // If URL was non-canonical, issue a 308 Permanent Redirect
  if (needsRedirect) {
    url.pathname = cleanPath;
    return NextResponse.redirect(url, 308);
  }

  // Standard response with security and observability headers
  const response = NextResponse.next();
  const requestId = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
  response.headers.set('X-Request-Id', requestId);
  response.headers.set('X-Canonical-Domain', 'dreambeesai.com');

  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|assets|favicon.ico).*)',
  ],
};
