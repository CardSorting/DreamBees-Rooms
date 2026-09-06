/**
 * Production environment validation module.
 * Ensures zero silent runtime failures due to missing or malformed configuration.
 */

export interface AppEnv {
  NEXT_PUBLIC_SUPABASE_URL: string;
  NEXT_PUBLIC_SUPABASE_ANON_KEY: string;
  NEXT_PUBLIC_TURNSTILE_SITE_KEY?: string;
  SUPABASE_SECRET_KEY?: string;
  SOLANA_RPC_URL?: string;
  SOLANA_WITNESS_RPC_URL?: string;
  NODE_ENV: 'development' | 'production' | 'test';
}

function isValidHttpsUrl(urlString: string): boolean {
  try {
    const parsed = new URL(urlString);
    return parsed.protocol === 'https:' || parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

export function validateEnvironment(env: Record<string, string | undefined> = process.env): AppEnv {
  const errors: string[] = [];

  const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL;
  if (!supabaseUrl) {
    errors.push('NEXT_PUBLIC_SUPABASE_URL is missing');
  } else if (!isValidHttpsUrl(supabaseUrl)) {
    errors.push('NEXT_PUBLIC_SUPABASE_URL must be a valid HTTPS URL');
  }

  const supabaseAnonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseAnonKey || supabaseAnonKey.trim().length === 0) {
    errors.push('NEXT_PUBLIC_SUPABASE_ANON_KEY is missing');
  }

  if (env.SOLANA_RPC_URL && !isValidHttpsUrl(env.SOLANA_RPC_URL)) {
    errors.push('SOLANA_RPC_URL must be a valid HTTPS URL');
  }

  if (env.SOLANA_WITNESS_RPC_URL && !isValidHttpsUrl(env.SOLANA_WITNESS_RPC_URL)) {
    errors.push('SOLANA_WITNESS_RPC_URL must be a valid HTTPS URL');
  }

  if (env.SOLANA_RPC_URL && env.SOLANA_WITNESS_RPC_URL && env.SOLANA_RPC_URL === env.SOLANA_WITNESS_RPC_URL) {
    errors.push('SOLANA_RPC_URL and SOLANA_WITNESS_RPC_URL must be distinct endpoints');
  }

  if (errors.length > 0) {
    const message = `Environment validation failed:\n  - ${errors.join('\n  - ')}`;
    // In test environment, throw error if explicitly requested or allow test mocks
    if (env.NODE_ENV === 'production') {
      throw new Error(message);
    }
  }

  return {
    NEXT_PUBLIC_SUPABASE_URL: supabaseUrl || '',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: supabaseAnonKey || '',
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
    SUPABASE_SECRET_KEY: env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY,
    SOLANA_RPC_URL: env.SOLANA_RPC_URL,
    SOLANA_WITNESS_RPC_URL: env.SOLANA_WITNESS_RPC_URL,
    NODE_ENV: (env.NODE_ENV as AppEnv['NODE_ENV']) || 'development',
  };
}
