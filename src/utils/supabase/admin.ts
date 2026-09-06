import { createClient } from '@supabase/supabase-js';

/**
 * Creates an admin Supabase client authenticated with the service role key.
 * Strictly used for server-side verification and privileged ledger operations.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL is missing');
  }
  if (!secretKey) {
    throw new Error('SUPABASE_SECRET_KEY is missing for administrative operations');
  }

  return createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
