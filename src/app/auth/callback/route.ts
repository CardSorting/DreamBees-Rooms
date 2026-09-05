import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/utils/supabase/server';

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code');
  // Fixed destination prevents open redirects and strips auth parameters.
  const destination = new URL('/profile', request.url);
  let failed = true;

  if (code) {
    try {
      const supabase = createClient(await cookies());
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      failed = Boolean(error);
    } catch {
      // A failed exchange must have a recoverable destination, even offline.
    }
  }

  if (failed) destination.searchParams.set('authError', 'link');
  const response = NextResponse.redirect(destination);
  response.headers.set('Cache-Control', 'private, no-store');
  response.headers.set('Referrer-Policy', 'no-referrer');
  return response;
}
