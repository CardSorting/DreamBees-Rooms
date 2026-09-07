'use client';
import { useEffect, useRef, useState } from 'react';
import { readSession, writeSession } from './client';
type Draft = { prompt: string; parent: string | null; message: string };
const empty: Draft = { prompt: '', parent: null, message: '' };
export function useDraft(slug: string | undefined, userId: string | null, ready: boolean) {
  const key = `dreambees:draft:${userId || 'guest'}:${slug || 'none'}`;
  const [value, setValue] = useState<{ key: string; draft: Draft }>({ key: '', draft: empty });
  const draftRef = useRef(value);
  useEffect(() => {
    if (!ready || !slug) return;
    let draft = readSession<Draft>(key, empty);
    if (userId && draft === empty) {
      const guestKey = `dreambees:draft:guest:${slug}`;
      draft = readSession<Draft>(guestKey, empty);
      if (draft !== empty) { writeSession(key, draft); writeSession(guestKey, null); }
    }
    const next = { key, draft };
    draftRef.current = next; setValue(next);
  }, [key, ready, slug, userId]);
  function update(patch: Partial<Draft>) {
    const previous = draftRef.current.key === key ? draftRef.current.draft : readSession<Draft>(key, empty);
    const next = { key, draft: { ...previous, ...patch } };
    draftRef.current = next; setValue(next); writeSession(key, next.draft);
  }
  return { ...(value.key === key ? value.draft : empty), update };
}
