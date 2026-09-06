import type { SupabaseClient, User } from '@supabase/supabase-js';

export class AccountSessionError extends Error {
  readonly status: 401 | 503;
  constructor(status: 401 | 503) {
    super(status === 401 ? 'Sign in to continue.' : 'Account service unavailable. Try again.');
    this.status = status;
  }
}

// Resolve each request independently. An outage or upstream throttle must not
// be reported as a missing session, and no identity is accepted alongside an error.
export async function requireAccount(auth: Pick<SupabaseClient['auth'], 'getUser'>): Promise<User> {
  let result: Awaited<ReturnType<typeof auth.getUser>>;
  try { result = await auth.getUser(); } catch { throw new AccountSessionError(503); }
  if (result.error) {
    throw new AccountSessionError([400, 401, 403].includes(result.error.status ?? 0) ? 401 : 503);
  }
  if (!result.data.user) throw new AccountSessionError(401);
  return result.data.user;
}
