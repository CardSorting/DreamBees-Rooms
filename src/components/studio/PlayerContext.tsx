'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { readBoundedJson } from '@/lib/bounded-json';
import { createClient } from '@/utils/supabase/client';
import { parseAccountWallet, type AccountWallet } from '@/lib/account-wallet';
import { studioApi, readSession, writeSession, type Generation, type Row } from './client';

type Account = { id: string; email?: string };
type Attempt = { id: string; room_id: string; prompt: string; parent_id: string | null; user_id: string; created_at: string };
type Player = {
  user: Account | null; creator: Row | null; status: 'loading' | 'ready' | 'error'; error: string;
  creatorError: string; jobs: Generation[]; jobsError: string; wallet: AccountWallet | null;
  balanceState: 'loading' | 'ready' | 'unavailable' | 'error'; revision: number;
  attempt: Attempt | null; submitting: boolean; generationError: string;
  refresh: () => Promise<void>; refreshJobs: () => Promise<void>;
  generate: (roomId: string, prompt: string, parent: string | null) => Promise<boolean>;
  acknowledgeAttempt: () => void;
};
const PlayerContext = createContext<Player | null>(null);
export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<Account | null>(null);
  const [creator, setCreator] = useState<Row | null>(null);
  const [status, setStatus] = useState<Player['status']>('loading');
  const [error, setError] = useState('');
  const [creatorError, setCreatorError] = useState('');
  const [jobs, setJobs] = useState<Generation[]>([]);
  const [jobsError, setJobsError] = useState('');
  const [wallet, setWallet] = useState<AccountWallet | null>(null);
  const [balanceState, setBalanceState] = useState<Player['balanceState']>('loading');
  const [revision, setRevision] = useState(0);
  const [attempt, setAttemptState] = useState<Attempt | null>(null);
  const attemptRef = useRef<Attempt | null>(null);
  const setAttempt = useCallback((value: Attempt | null) => { attemptRef.current = value; setAttemptState(value); }, []);
  const [submitting, setSubmitting] = useState(false);
  const [generationError, setGenerationError] = useState('');
  const identity = useRef<string | null>(null);
  const loadId = useRef(0);
  const jobsId = useRef(0);
  const locked = useRef(false);
  const mounted = useRef(true);
  const controller = useRef<AbortController | null>(null);
  const jobsController = useRef<AbortController | null>(null);
  const jobsFlight = useRef<Promise<void> | null>(null);

  const refreshJobs = useCallback((): Promise<void> => {
    // Focus, polling and manual checks share an in-flight read; never starve a slow connection.
    if (jobsFlight.current && !jobsController.current?.signal.aborted) return jobsFlight.current;
    const run = async () => {
      const uid = identity.current;
      if (!uid) return;
      const current = ++jobsId.current;
      jobsController.current?.abort();
      const request = jobsController.current = new AbortController();
      try {
        const records = await studioApi(`generations?user_id=${uid}`, 'GET', undefined, request.signal);
        const savedAttempt = readSession<Attempt | null>(`dreambees:attempt:${uid}`, attemptRef.current?.user_id === uid ? attemptRef.current : null);
        if (savedAttempt && !records.some((g: Generation) => g.id === savedAttempt.id)) records.push(...await studioApi(`generations?id=${savedAttempt.id}`, 'GET', undefined, request.signal));
        if (mounted.current && identity.current === uid && current === jobsId.current) {
          setJobs(records); setJobsError('');
          // Receipts survive navigation; resolving them never repeats a POST.
          const pending = readSession<Attempt | null>(`dreambees:attempt:${uid}`, attemptRef.current?.user_id === uid ? attemptRef.current : null);
          if (pending) {
            const known = records.find((g: Generation) => g.id === pending.id);
            if (known?.status === 'succeeded') {
              writeSession(`dreambees:attempt:${uid}`, null); setAttempt(null); setGenerationError('');
            }
          }
          setRevision(value => value + 1);
        }
      } catch (e) {
        if (mounted.current && identity.current === uid && current === jobsId.current && !request.signal.aborted) setJobsError(e instanceof Error ? e.message : 'Generation status unavailable.');
      }
    };
    const flight = run().finally(() => { if (jobsFlight.current === flight) jobsFlight.current = null; });
    jobsFlight.current = flight;
    return flight;
  }, [setAttempt]);

  const refresh = useCallback(async () => {
    if (controller.current && !controller.current.signal.aborted) return;
    const current = ++loadId.current;
    controller.current?.abort();
    const request = controller.current = new AbortController();
    try {
      const accountSignal = AbortSignal.any([request.signal, AbortSignal.timeout(15000)]);
      const response = await fetch('/api/auth/me', { cache: 'no-store', signal: accountSignal });
      if (!response.ok && response.status !== 401) throw new Error('Account service unavailable. Try again.');
      const data = await readBoundedJson(response, 65536, accountSignal) as { user?: Account | null };
      if (!data || typeof data !== 'object' || (data.user && (typeof data.user.id !== 'string' || !data.user.id))) throw new Error('Account response could not be verified. Refresh to try again.');
      if (!mounted.current || current !== loadId.current) return;
      const next: Account | null = response.status === 401 ? null : data.user || null;
      if (identity.current !== next?.id) {
        setCreator(null); setJobs([]); setWallet(null); setAttempt(null); setGenerationError('');
      }
      identity.current = next?.id || null; setUser(next); setStatus('ready'); setError('');
      if (!next) {
        setBalanceState('unavailable'); setCreatorError(''); setJobsError(''); setRevision(v => v + 1); return;
      }
      setAttempt(readSession(`dreambees:attempt:${next.id}`, attemptRef.current?.user_id === next.id ? attemptRef.current : null));
      setBalanceState(previous => previous === 'ready' ? previous : 'loading');
      const results = await Promise.allSettled([
        studioApi(`profiles?id=${next.id}`, 'GET', undefined, request.signal),
        (async () => {
          const balanceSignal = AbortSignal.any([request.signal, AbortSignal.timeout(15000)]);
          const r = await fetch('/api/credits', { cache: 'no-store', signal: balanceSignal });
          if (!r.ok) throw new Error('Credit balance unavailable');
          return parseAccountWallet(await readBoundedJson(r, 1048576, balanceSignal), next.id);
        })(),
        refreshJobs(),
      ]);
      if (!mounted.current || current !== loadId.current) return;
      if (results[0].status === 'fulfilled') { setCreator(results[0].value[0] || null); setCreatorError(''); }
      else { setCreator(null); setCreatorError('Your creator profile could not be checked. Refresh to try again.'); }
      if (results[1].status === 'fulfilled') { setWallet(results[1].value); setBalanceState(results[1].value ? 'ready' : 'unavailable'); }
      else { setWallet(null); setBalanceState('error'); }
      setRevision(v => v + 1);
    } catch {
      if (!mounted.current || current !== loadId.current || request.signal.aborted) return;
      identity.current = null; setUser(null); setCreator(null); setJobs([]); setWallet(null); setAttempt(null);
      setStatus('error'); setBalanceState('error'); setError('Your account could not be checked. Refresh to try again.');
    } finally {
      if (controller.current === request) controller.current = null;
    }
  }, [refreshJobs, setAttempt]);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    let unsubscribe = () => {};
    try {
      const { data } = createClient().auth.onAuthStateChange((event) => {
        if (event === 'INITIAL_SESSION') return;
        loadId.current++; jobsId.current++; controller.current?.abort(); jobsController.current?.abort();
        identity.current = null; setUser(null); setCreator(null); setJobs([]); setWallet(null); setAttempt(null); setStatus('loading');
        queueMicrotask(() => { if (mounted.current) void refresh(); });
      });
      unsubscribe = () => data.subscription.unsubscribe();
    } catch { /* The HTTP account endpoint still provides a recoverable state. */ }
    const focus = () => { if (!document.hidden) void refresh(); };
    window.addEventListener('focus', focus);
    window.addEventListener('online', focus);
    document.addEventListener('visibilitychange', focus);
    const walletChanged = (e: Event) => { if ((e as CustomEvent).detail?.accountId === identity.current) void refresh(); };
    window.addEventListener('dreambees:wallet-changed', walletChanged);
    const timer = setInterval(() => { if (!document.hidden) void refresh(); }, 15000);
    return () => { mounted.current = false; loadId.current++; jobsId.current++; controller.current?.abort(); jobsController.current?.abort(); unsubscribe(); clearInterval(timer); window.removeEventListener('focus', focus); window.removeEventListener('online', focus); document.removeEventListener('visibilitychange', focus); window.removeEventListener('dreambees:wallet-changed', walletChanged); };
  }, [refresh, refreshJobs]);

  async function generate(roomId: string, prompt: string, parent: string | null) {
    const uid = identity.current;
    if (!uid || locked.current || attempt || jobsError || jobs.some(g => g.status === 'running' && Date.now() - Date.parse(g.created_at) < 600000)) return false;
    if (!navigator.onLine) { setGenerationError('You are offline. Your draft is kept. Reconnect before creating an image.'); return false; }
    locked.current = true; setSubmitting(true); setGenerationError('');
    const receipt: Attempt = { id: crypto.randomUUID(), room_id: roomId, prompt: prompt.trim(), parent_id: parent, user_id: uid, created_at: new Date().toISOString() };
    writeSession(`dreambees:attempt:${uid}`, receipt); setAttempt(receipt);
    try {
      const result = await studioApi('generate', 'POST', { id: receipt.id, room_id: roomId, prompt: receipt.prompt, parent_id: parent });
      if (identity.current !== uid) return false;
      jobsId.current++; jobsController.current?.abort();
      const record = { ...receipt, ...result } as Generation;
      if (!['running', 'succeeded', 'failed', 'unknown'].includes(record.status)) throw new Error('Generation response was incomplete. Check its status before creating again.');
      setJobs(previous => [record, ...previous.filter(g => g.id !== record.id)]);
      setRevision(v => v + 1);
      if (record.status === 'succeeded') {
        writeSession(`dreambees:attempt:${uid}`, null); setAttempt(null);
        return true;
      }
      if (record.status === 'failed' || record.status === 'unknown') setGenerationError(record.error || 'Generation needs review.');
      void refreshJobs();
      return false;
    } catch (e) {
      if (identity.current === uid) {
        setGenerationError(e instanceof Error ? e.message : 'The generation could not be confirmed. Check its status before creating again.');
        await refreshJobs();
      }
      return false;
    } finally { locked.current = false; if (mounted.current) setSubmitting(false); }
  }
  function acknowledgeAttempt() {
    if (submitting) return;
    if (identity.current) writeSession(`dreambees:attempt:${identity.current}`, null);
    setAttempt(null); setGenerationError('');
  }
  return <PlayerContext.Provider value={{ user, creator, status, error, creatorError, jobs, jobsError, wallet, balanceState, revision, attempt, submitting, generationError, refresh, refreshJobs, generate, acknowledgeAttempt }}>{children}</PlayerContext.Provider>;
}
export function usePlayer() {
  const player = useContext(PlayerContext);
  if (!player) throw new Error('PlayerProvider is required');
  return player;
}
