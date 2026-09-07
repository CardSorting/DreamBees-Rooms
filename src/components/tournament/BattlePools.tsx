'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { solanaPreviewEnabled } from '@/lib/solana-release';
import { formatAmount, type Asset, type Battle } from '@/lib/money';
import styles from '../auth/account.module.css';

export function BattlePools() {
  const [battles, setBattles] = useState<Battle[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState('');
  const [feedback, setFeedback] = useState('');
  const [choice, setChoice] = useState<Record<string, Asset>>({});
  const busy = useRef(false);
  useEffect(() => {
    const controller = new AbortController(); setState('loading');
    fetch('/api/battles', { cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) })
      .then(async response => { if (!response.ok) throw new Error(); const data = await response.json(); if (!controller.signal.aborted) { setBattles(data.battles); setState('ready'); } })
      .catch(() => { if (!controller.signal.aborted) setState('error'); });
    return () => controller.abort();
  }, [attempt]);
  async function enter(battle: Battle, asset: Asset) {
    if (busy.current) return;
    busy.current = true; setPending(battle.id); setFeedback('');
    try {
      const response = await fetch(`/api/battles/${battle.id}/entry`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ asset }), signal: AbortSignal.timeout(15000),
      });
      const data = await response.json();
      setFeedback(response.ok ? 'Entry confirmed. Your payment asset is locked for this battle.' : data.error);
      if (response.ok) setAttempt(value => value + 1);
    } catch { setFeedback('We couldn’t confirm your entry. Refresh before trying again; a completed entry will not be charged twice.'); }
    finally { busy.current = false; setPending(''); }
  }
  return <section className={`${styles.account} ${styles.poolSection}`} aria-labelledby="paid-pools-heading">
    <h2 id="paid-pools-heading">Account-funded battles</h2>
    <p>{solanaPreviewEnabled ? "Choose your entry asset. Each pool pays its own eligible finishers; credits never convert to SOL." : "Enter available battles with app credits."}</p>
    {state === 'loading' && <p role="status">Loading battle pools…</p>}
    {state === 'error' && <p role="alert">Battle pools couldn’t load.</p>}
    <button className={styles.secondary} onClick={() => setAttempt(value => value + 1)} disabled={state === 'loading' || Boolean(pending)}>Refresh pools</button>
    {state === 'ready' && !battles.length && <p>No battles are available yet. Published battles will appear here when entries open.</p>}
    {state === 'ready' && battles.filter(battle => battle.pools.length > 0).map(battle => {
      const selected = battle.entered_asset || choice[battle.id] || battle.pools[0].asset;
      const pool = battle.pools.find(p => p.asset === selected)!;
      const open = battle.state === 'open' && Date.now() >= Date.parse(battle.opens_at) && Date.now() < Date.parse(battle.closes_at) && battle.entrants < battle.capacity;
      return <div key={battle.id} className={styles.section}>
        <h3>{battle.title}</h3><p>{battle.entrants} of {battle.capacity} places filled</p>
        <fieldset className={styles.assetChoice} disabled={Boolean(pending) || Boolean(battle.entered_asset)}>
          <legend>Pay entry with</legend>
          {battle.pools.map(p => <label key={p.asset}><input type="radio" name={battle.id} value={p.asset} checked={selected === p.asset} onChange={() => setChoice(c => ({ ...c, [battle.id]: p.asset }))} />{formatAmount(p.entry_amount,p.asset)}</label>)}
        </fieldset>
        <p>Pool: {formatAmount(pool.pool,pool.asset)} · Funded bonus: {formatAmount(pool.bonus,pool.asset)}</p>
        <p>Prize shares: {pool.prize_bps.map(bps => `${bps / 100}%`).join(' / ')}. Entry fee: {pool.fee_bps / 100}%. Bonuses have no fee.</p>
        <p>Shares follow rank among players who paid with this asset. A smaller field adjusts shares proportionally. Rounding goes to the highest eligible finisher. Cancelled battles refund the full entry.</p>
        <button className={styles.primary} disabled={!open || !pool.enabled || Boolean(pending) || Boolean(battle.entered_asset)} onClick={() => enter(battle,pool.asset)}>
          {pending === battle.id ? 'Confirming entry…' : battle.entered_asset ? `Entered with ${battle.entered_asset}` : !open ? 'Entries closed' : `Pay ${formatAmount(pool.entry_amount,pool.asset)} and enter`}
        </button>
      </div>;
    })}
    <p role="status" aria-live="polite">{feedback}</p>
    <div className={styles.links}>{solanaPreviewEnabled && <Link href="/wallet">View balances and activity</Link>}<Link href="/profile">Sign in</Link></div>
  </section>;
}
