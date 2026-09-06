'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { formatAmount, type EntryReceipt } from '@/lib/money';
import { observeWallet, type WalletState } from '@/lib/wallet-observer';
import { createClient } from '@/utils/supabase/client';
import styles from './auth/account.module.css';

const outcomeLabels = { pending: 'Awaiting result', prize: 'Prize awarded', no_prize: 'No prize', refunded: 'Entry refunded' };
const netLabels = { pending: 'Result pending', gain: 'Net gain', loss: 'Net loss', break_even: 'No gain or loss' };
const activityLabels: Record<string, string> = {
  entry: 'Battle entry', prize: 'Prize received', bonus: 'Bonus received', refund: 'Entry refunded',
  bonus_funding: 'Bonus funded', bonus_refund: 'Bonus returned', credit_grant: 'Credits added', deposit: 'Deposit confirmed',
  withdrawal_reserved: 'Withdrawal reserved', withdrawal_confirmed: 'Withdrawal confirmed', withdrawal_refund: 'Withdrawal returned',
};
function Receipt({ receipt: r }: { receipt: EntryReceipt }) {
  return <li><details className={styles.receipt}>
    <summary>
      <span className={styles.receiptTitle}><strong><bdi>{r.title}</bdi></strong><span>{outcomeLabels[r.outcome]}</span></span>
      <span className={styles.receiptNet}><span>{netLabels[r.financial_result]}</span><strong>{r.net_amount === null ? '—' : formatAmount(r.net_amount, r.asset)}</strong></span>
    </summary>
    <div className={styles.receiptBody}>
      <p>Entered <time dateTime={r.created_at}>{new Date(r.created_at).toLocaleString()}</time>{r.asset_rank !== null && <> · Place {r.asset_rank} in this asset pool</>}</p>
      <dl className={styles.receiptAmounts}>
        <div><dt>Entry cost</dt><dd>{formatAmount(r.entry_amount, r.asset)}</dd></div>
        <div><dt>Prize</dt><dd>{formatAmount(r.base_amount, r.asset)}</dd></div>
        <div><dt>Bonus</dt><dd>{formatAmount(r.bonus_amount, r.asset)}</dd></div>
        <div><dt>Refund</dt><dd>{formatAmount(r.refund_amount, r.asset)}</dd></div>
        <div><dt>Returned to app balance</dt><dd>{r.returned_amount === null ? 'Pending' : formatAmount(r.returned_amount, r.asset)}</dd></div>
      </dl>
      {r.outcome === 'no_prize' && <p>Your entry cost was included in the pool distribution. There is no additional charge for this result.</p>}
      {r.outcome === 'prize' && r.financial_result === 'loss' && <p>Your prize and bonus were less than your entry cost.</p>}
      {r.outcome === 'pending' && <p>Your entry is recorded. Your net result will appear after settlement or a refund.</p>}
      {r.asset !== 'CREDITS' && <p>This receipt records your app balance. An external wallet withdrawal is a separate transaction.</p>}
      <p className={styles.receiptReference}>Receipt <span>{r.id}</span></p>
    </div>
  </details></li>;
}

export function AccountWallet() {
  const [{ wallet, status }, setState] = useState<WalletState>({ status: 'loading', wallet: null });
  const observer = useRef<ReturnType<typeof observeWallet> | null>(null);
  useEffect(() => {
    const active = observeWallet({ fetcher: fetch, publish: setState, subscribe(listener) {
      const { data } = createClient().auth.onAuthStateChange((_event, session) => listener(session?.user.id ?? null));
      return () => data.subscription.unsubscribe();
    } });
    observer.current = active;
    const conceal = () => active.conceal();
    const show = () => { void active.refresh(); };
    const visibility = () => { if (document.hidden) conceal(); else show(); };
    window.addEventListener('pagehide', conceal);
    window.addEventListener('pageshow', show);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      active.stop(); observer.current = null;
      window.removeEventListener('pagehide', conceal); window.removeEventListener('pageshow', show);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, []);
  return <main className={styles.account}>
    <h1>Your wallet</h1>
    <p className={styles.intro}>Credits and SOL stay separate. Prizes are paid in the asset used to enter.</p>
    {status === 'loading' && <p className={styles.section} role="status">Loading your wallet…</p>}
    {status === 'guest' && <section className={styles.section}><h2>Sign in to see your balances</h2><p>Use email or a Solana wallet. Connecting a wallet does not transfer funds.</p><div className={styles.links}><Link href="/profile">Sign in</Link></div></section>}
    {status === 'error' && <section className={styles.section} role="alert"><p>Your wallet couldn’t load. Please try again.</p><button className={styles.primary} onClick={() => void observer.current?.refresh()}>Try again</button></section>}
    {status === 'ready' && wallet && <>
      <section className={styles.section} aria-labelledby="balances-heading">
        <h2 id="balances-heading">Available balances</h2>
        <dl className={styles.balances}>{wallet.balances.map(balance => <div key={balance.asset}>
          <dt>{balance.asset === 'CREDITS' ? 'App credits' : balance.asset === 'SOL_DEVNET' ? 'Solana devnet · test funds' : 'Solana mainnet'}</dt>
          <dd>{formatAmount(balance.available, balance.asset)}</dd>
          {!balance.entry_enabled && <p>Paid entries are closed for this asset.</p>}
        </div>)}</dl>
        <p className={styles.intro}>SOL shown here is your app balance, not the balance in your connected wallet. Credits cannot be withdrawn as SOL.</p>
      </section>
      <section className={styles.section} aria-labelledby="receipts-heading">
        <h2 id="receipts-heading">Entry receipts</h2>
        <p className={styles.intro}>Your latest 50 entries. Net result is the amount returned minus your entry cost.</p>
        {!wallet.entries.length ? <p className={styles.receiptEmpty}>No entries yet. Your prizes, net results, and entry refunds will appear here.</p> :
          <ul className={styles.receipts}>{wallet.entries.map(receipt => <Receipt key={receipt.id} receipt={receipt} />)}</ul>}
      </section>
      <section className={styles.section} aria-labelledby="activity-heading">
        <h2 id="activity-heading">Recent activity</h2>
        {!wallet.activity.length ? <p>No activity yet. Confirmed entries, prizes, bonuses, and refunds will appear here.</p> :
          <ul className={styles.activity}>{wallet.activity.map(item => <li key={item.id}>
            <div><span>{Object.hasOwn(activityLabels, item.kind) ? activityLabels[item.kind] : 'Account activity'}</span><time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString()}</time></div>
            <strong>{item.incoming ? '+' : '−'}{formatAmount(item.amount, item.asset)}</strong>
          </li>)}</ul>}
      </section>
    </>}
    <div className={styles.links}><Link href="/tournament/ranked">Browse battle pools</Link><Link href="/profile">Manage sign-in</Link></div>
  </main>;
}
