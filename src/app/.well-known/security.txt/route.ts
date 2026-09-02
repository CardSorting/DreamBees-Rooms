import { NextResponse } from 'next/server';

export const dynamic = 'force-static';

export async function GET() {
  const content = [
    '# DreamBees AI Security Policy & Vulnerability Disclosure',
    '# RFC 9116 Compliance',
    'Contact: mailto:security@dreambeesai.com',
    'Expires: 2027-12-31T23:59:59.000Z',
    'Preferred-Languages: en',
    'Canonical: https://dreambeesai.com/.well-known/security.txt',
    'Policy: https://dreambeesai.com/security',
    'Acknowledgments: https://dreambeesai.com/security/hall-of-fame',
    'Hiring: https://dreambeesai.com/careers',
  ].join('\n');

  return new NextResponse(content, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
    },
  });
}
