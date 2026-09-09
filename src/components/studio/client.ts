import { readBoundedJson } from '@/lib/bounded-json';
// Browser integration only. Server contracts and financial rules live unchanged.
export type Row = { id: string; [key: string]: any };
export type Generation = Row & {
  user_id: string; room_id: string; prompt: string; created_at: string;
  status: 'running' | 'succeeded' | 'failed' | 'unknown';
  claimed_at?: string | null; artwork_id?: string; error?: string;
};
export class StudioError extends Error {
  constructor(message: string, public status: number) { super(message); }
}
export async function studioApi(resource: string, method = 'GET', values?: unknown, signal?: AbortSignal): Promise<any> {
  const timeout = AbortSignal.timeout(resource === 'generate' ? 300000 : 20000);
  const boundedSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const response = await fetch(`/api/studio/${resource}`, {
    method, cache: 'no-store',
    headers: values === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: values === undefined ? undefined : JSON.stringify(values),
    signal: boundedSignal,
  });
  const result = await readBoundedJson(response, 1048576, boundedSignal).catch(() => null) as { error?: unknown; data?: unknown } | null;
  if (!response.ok) throw new StudioError(typeof result?.error === 'string' ? result.error : 'The request could not be confirmed. Check its status before trying again.', response.status);
  if (!result || typeof result !== 'object' || Array.isArray(result) || !('data' in result)) throw new Error('The service returned an incomplete response. Refresh to check its state.');
  return result.data;
}
export function safeReturn(value: string | null | undefined) {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\') || [...value].some(character => character.charCodeAt(0) < 32)) return '/rooms/mainstream';
  try {
    const url = new URL(value, 'https://dreambees.invalid');
    return url.origin === 'https://dreambees.invalid' && /^\/(rooms(?:\/|$)|u(?:\/|$)|art(?:\/|$)|watchlist(?:\?|$)|tournament(?:\/|\?|$)|dream-hive(?:\/|\?|$))/.test(value)
      ? url.pathname + url.search : '/rooms/mainstream';
  } catch { return '/rooms/mainstream'; }
}
export function readSession<T>(key: string, fallback: T): T {
  try { const raw = sessionStorage.getItem(key); return raw ? JSON.parse(raw) as T : fallback; } catch { return fallback; }
}
export function writeSession(key: string, value: unknown) {
  try { if (value === null) sessionStorage.removeItem(key); else sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* Browsing still works when storage is unavailable. */ }
}
export function generationLabel(g: Generation) {
  if (g.status === 'succeeded') return 'Image ready';
  if (g.status === 'failed') return 'Generation failed';
  if (g.status === 'unknown' || Date.now() - Date.parse(g.created_at) > 600000) return 'Outcome unconfirmed';
  return g.claimed_at === null ? 'Request accepted' : 'Generating image';
}
