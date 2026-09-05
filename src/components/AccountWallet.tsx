'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { formatAmount, type WalletSummary } from '@/lib/money';
import { createClient } from '@/utils/supabase/client';
import styles from './auth/account.module.css';

export function AccountWallet() {
  const [wallet, setWallet] = useState<WalletSummary | null>(null);
  const [status, setStatus] = useState<'loading' | 'guest' | 'error' | 'ready'>('loading');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading'); setWallet(null);
    fetch('/api/wallet', { cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) })
      .then(async response => {
        if (controller.signal.aborted) return;
        if (response.status === 401) { setStatus('guest'); return; }
        if (!response.ok) throw new Error('Unavailable');
        const data = await response.json();
        if (!controller.signal.aborted) { setWallet(data); setStatus('ready'); }
      }).catch(() => { if (!controller.signal.aborted) setStatus('error'); });
    const { data } = createClient().auth.onAuthStateChange(event => {
      if (event === 'SIGNED_OUT') { controller.abort(); setWallet(null); setStatus('guest'); }
      if (event === 'SIGNED_IN') setAttempt(value => value + 1);
    });
    return () => { controller.abort(); data.subscription.unsubscribe(); };
  }, [attempt]);
  return <main className={styles.account}>
    <h1>Your wallet</h1>
    <p className={styles.intro}>Credits and SOL stay separate. Prizes are paid in the asset used to enter.</p>
    {status === 'loading' && <p className={styles.section} role="status">Loading your balances…</p>}
    {status === 'guest' && <section className={styles.section}><h2>Sign in to see your balances</h2><p>Use email or a Solana wallet. Connecting a wallet does not transfer funds.</p><div className={styles.links}><Link href="/profile">Sign in</Link></div></section>}
    {status === 'error' && <section className={styles.section} role="alert"><p>Your balances couldn’t load. Please try again.</p><button className={styles.primary} onClick={() => setAttempt(value => value + 1)}>Try again</button></section>}
    {status === 'ready' && wallet && <>
      <section className={styles.section} aria-labelledby="balances-heading">
        <h2 id="balances-heading">Available balances</h2>
        <dl className={styles.balances}>{wallet.balances.map(balance => <div key={balance.asset}>
          <dt>{balance.asset === 'CREDITS' ? 'App credits' : balance.asset === 'SOL_DEVNET' ? 'Solana devnet · test funds' : 'Solana mainnet'}</dt>
          <dd>{formatAmount(balance.available, balance.asset)}</dd>
          {!balance.entry_enabled && <p>Deposits and paid entries are not open for this asset.</p>}
        </div>)}</dl>
        <p className={styles.intro}>SOL shown here is your app balance, not the balance in your connected wallet. Credits cannot be withdrawn as SOL.</p>
      </section>
      <section className={styles.section} aria-labelledby="activity-heading">
        <h2 id="activity-heading">Recent activity</h2>
        {!wallet.activity.length ? <p>No activity yet. Confirmed entries, prizes, bonuses, and refunds will appear here.</p> :
          <ul className={styles.activity}>{wallet.activity.map(item => <li key={item.id}>
            <div><span>{item.kind.replaceAll('_', ' ')}</span><time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString()}</time></div>
            <strong>{item.incoming ? '+' : '−'}{formatAmount(item.amount, item.asset)}</strong>
          </li>)}</ul>}
      </section>
    </>}
    <div className={styles.links}><Link href="/tournament/ranked">Browse battle pools</Link><Link href="/profile">Manage sign-in</Link></div>
  </main>;
}
