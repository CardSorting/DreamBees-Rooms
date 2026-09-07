/** Frozen until operational testing is complete. Production cannot opt in. */
export const solanaPreviewEnabled =
  process.env.NODE_ENV !== 'production' &&
  process.env.NEXT_PUBLIC_ENABLE_SOLANA_PREVIEW === 'true';

export function frozenSolanaResponse() {
  return Response.json({ error: 'Not found.' }, {
    status: 404,
    headers: { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' },
  });
}

export function isFrozenSolanaPath(pathname: string) {
  return /^\/(?:wallet|api\/wallet|api\/admin\/treasury)(?:\/|$)/.test(pathname)
    || /^\/api\/battles\/[^/]+\/wagers(?:\/|$)/.test(pathname);
}
