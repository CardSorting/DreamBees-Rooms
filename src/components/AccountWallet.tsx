'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { formatAmount, type EntryReceipt } from '@/lib/money';
import { observeWallet, type WalletState } from '@/lib/wallet-observer';
import { createClient } from '@/utils/supabase/client';
import { installedSolanaWallets } from '@/utils/supabase/solana';
import styles from './auth/account.module.css';

const outcomeLabels = { pending: 'Awaiting result', prize: 'Prize awarded', no_prize: 'No prize', refunded: 'Entry refunded' };
const netLabels = { pending: 'Result pending', gain: 'Net gain', loss: 'Net loss', break_even: 'No gain or loss' };
const activityLabels: Record<string, string> = {
  entry: 'Battle entry', prize: 'Prize received', bonus: 'Bonus received', refund: 'Entry refunded',
  bonus_funding: 'Bonus funded', bonus_refund: 'Bonus returned', credit_grant: 'Credits added', deposit: 'Deposit confirmed',
  withdrawal_reserved: 'Withdrawal reserved', withdrawal_confirmed: 'Withdrawal confirmed', withdrawal_refund: 'Withdrawal returned',
};

interface CustodyConfig {
  asset: string;
  network: string;
  genesisHash: string;
  treasury: string;
  depositsEnabled: boolean;
  withdrawalsEnabled: boolean;
}

interface OnChainDeposit {
  signature: string;
  asset: string;
  sender: string;
  amount: string;
  slot: number;
  created_at: string;
}

interface OnChainWithdrawal {
  id: string;
  asset: string;
  address: string;
  amount: string;
  state: 'queued' | 'signed' | 'confirmed' | 'cancelled';
  signature?: string;
  created_at: string;
}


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

  // Custody metadata and user wallet identities
  const [custodyConfigs, setCustodyConfigs] = useState<CustodyConfig[]>([]);
  const [verifiedAddresses, setVerifiedAddresses] = useState<string[]>([]);
  const [history, setHistory] = useState<{ deposits: OnChainDeposit[]; withdrawals: OnChainWithdrawal[] }>({
    deposits: [],
    withdrawals: [],
  });

  // Modal states
  const [depositOpen, setDepositOpen] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [selectedAsset, setSelectedAsset] = useState<'SOL_DEVNET' | 'SOL'>('SOL_DEVNET');

  // Deposit Form State
  const [depositAmountSol, setDepositAmountSol] = useState('0.1');
  const [depositSignature, setDepositSignature] = useState('');
  const [depositStatus, setDepositStatus] = useState<'idle' | 'busy' | 'success' | 'error'>('idle');
  const [depositMsg, setDepositMsg] = useState('');
  const [copiedTreasury, setCopiedTreasury] = useState(false);

  // Withdrawal Form State
  const [withdrawAmountSol, setWithdrawAmountSol] = useState('0.05');
  const [withdrawAddress, setWithdrawAddress] = useState('');
  const [withdrawStatus, setWithdrawStatus] = useState<'idle' | 'busy' | 'success' | 'error'>('idle');
  const [withdrawMsg, setWithdrawMsg] = useState('');


  // Detect installed wallets
  const [wallets, setWallets] = useState<{ name: string; provider: unknown }[]>([]);

  useEffect(() => {
    setWallets(installedSolanaWallets());

    // Fetch public custody configs
    fetch('/api/wallet/custody')
      .then(res => res.json())
      .then(data => {
        if (data?.configs && Array.isArray(data.configs)) {
          setCustodyConfigs(data.configs);
        }
      })
      .catch(() => {});

    // Fetch verified identities
    fetch('/api/auth/me')
      .then(res => res.json())
      .then(data => {
        if (data?.user?.walletAddresses && Array.isArray(data.user.walletAddresses)) {
          setVerifiedAddresses(data.user.walletAddresses);
          if (data.user.walletAddresses.length > 0) {
            setWithdrawAddress(data.user.walletAddresses[0]);
          }
        }
      })
      .catch(() => {});

    // Fetch on-chain transaction history
    fetch('/api/wallet/history')
      .then(res => res.json())
      .then(data => {
        if (data?.deposits && data?.withdrawals) {
          setHistory(data);
        }
      })
      .catch(() => {});

    // Observe active account wallet
    const active = observeWallet({
      fetcher: fetch,
      publish: setState,
      subscribe(listener) {
        const { data } = createClient().auth.onAuthStateChange((_event, session) => listener(session?.user.id ?? null));
        return () => data.subscription.unsubscribe();
      }
    });
    observer.current = active;

    const conceal = () => active.conceal();
    const show = () => { void active.refresh(); };
    const visibility = () => { if (document.hidden) conceal(); else show(); };

    window.addEventListener('pagehide', conceal);
    window.addEventListener('pageshow', show);
    document.addEventListener('visibilitychange', visibility);

    // Query param detection
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const action = params.get('action');
      if (action === 'deposit') setDepositOpen(true);
      if (action === 'send' || action === 'withdraw') setWithdrawOpen(true);
    }

    return () => {
      active.stop();
      observer.current = null;
      window.removeEventListener('pagehide', conceal);
      window.removeEventListener('pageshow', show);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, []);

  const activeCustody = custodyConfigs.find(c => c.asset === selectedAsset) || {
    asset: selectedAsset,
    network: selectedAsset === 'SOL_DEVNET' ? 'solana-devnet' : 'solana-mainnet',
    genesisHash: '',
    treasury: '41111111111111111111111111111111111111111111',
    depositsEnabled: true,
    withdrawalsEnabled: true,
  };

  const activeBalance = wallet?.balances.find(b => b.asset === selectedAsset);
  const availableSol = activeBalance ? (Number(activeBalance.available) / 1e9).toFixed(4) : '0.0000';

  const refreshHistory = () => {
    fetch('/api/wallet/history')
      .then(res => res.json())
      .then(data => {
        if (data?.deposits && data?.withdrawals) setHistory(data);
      })
      .catch(() => {});
  };

  // Submit on-chain deposit signature to ledger
  const handleDepositSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!depositSignature.trim()) {
      setDepositStatus('error');
      setDepositMsg('Please enter a valid Solana transaction signature.');
      return;
    }
    const sender = verifiedAddresses[0] || (wallets[0]?.provider as any)?.publicKey?.toBase58();
    if (!sender) {
      setDepositStatus('error');
      setDepositMsg('No verified Solana identity found. Please sign in with your Solana wallet first.');
      return;
    }

    setDepositStatus('busy');
    setDepositMsg('Verifying dual RPC witness finality and crediting ledger...');

    try {
      const res = await fetch('/api/wallet/deposit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          signature: depositSignature.trim(),
          sender,
          asset: selectedAsset,
        }),
      });
      const result = await res.json();
      if (!res.ok) {
        setDepositStatus('error');
        setDepositMsg(result.error || 'Deposit recording failed.');
        return;
      }
      setDepositStatus('success');
      const solAmount = (Number(result.amount) / 1e9).toFixed(4);
      setDepositMsg(`Deposit confirmed! Added ${solAmount} SOL to your available balance.`);
      setDepositSignature('');
      void observer.current?.refresh();
      refreshHistory();
    } catch {
      setDepositStatus('error');
      setDepositMsg('Network error connecting to deposit service.');
    }
  };

  // Submit withdrawal request to ledger
  const handleWithdrawalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const destination = withdrawAddress.trim() || verifiedAddresses[0];
    if (!destination) {
      setWithdrawStatus('error');
      setWithdrawMsg('Destination wallet address is required.');
      return;
    }
    const amountNum = parseFloat(withdrawAmountSol);
    if (isNaN(amountNum) || amountNum <= 0) {
      setWithdrawStatus('error');
      setWithdrawMsg('Please enter a valid positive withdrawal amount.');
      return;
    }

    const lamports = Math.round(amountNum * 1e9).toString();
    setWithdrawStatus('busy');
    setWithdrawMsg('Reserving funds in custodial ledger...');

    try {
      const res = await fetch('/api/wallet/withdraw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          address: destination,
          amount: lamports,
          asset: selectedAsset,
        }),
      });
      const result = await res.json();
      if (!res.ok) {
        setWithdrawStatus('error');
        setWithdrawMsg(result.error || 'Withdrawal request failed.');
        return;
      }
      setWithdrawStatus('success');
      setWithdrawMsg(`Withdrawal reserved! ID: ${result.withdrawalId.slice(0, 8)}... Outbox worker will sign and broadcast shortly.`);
      void observer.current?.refresh();
      refreshHistory();
    } catch {
      setWithdrawStatus('error');
      setWithdrawMsg('Network error connecting to withdrawal service.');
    }
  };

  const copyTreasuryAddress = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(activeCustody.treasury);
      setCopiedTreasury(true);
      setTimeout(() => setCopiedTreasury(false), 2000);
    }
  };

  return <main className={styles.account}>
    <h1>Your wallet</h1>
    <p className={styles.intro}>Credits and SOL stay separate. Prizes are paid in the asset used to enter.</p>

    {status === 'loading' && <p className={styles.section} role="status">Loading your wallet…</p>}
    {status === 'guest' && <section className={styles.section}>
      <h2>Sign in to see your balances</h2>
      <p>Use email or a Solana wallet. Connecting a wallet does not transfer funds.</p>
      <div className={styles.links}><Link href="/profile">Sign in</Link></div>
    </section>}
    {status === 'error' && <section className={styles.section} role="alert">
      <p>Your wallet couldn’t load. Please try again.</p>
      <button className={styles.primary} onClick={() => void observer.current?.refresh()}>Try again</button>
    </section>}

    {status === 'ready' && wallet && <>
      <section className={styles.section} aria-labelledby="balances-heading">
        <h2 id="balances-heading">Available balances</h2>
        <dl className={styles.balances}>{wallet.balances.map(balance => <div key={balance.asset}>
          <dt>{balance.asset === 'CREDITS' ? 'App credits' : balance.asset === 'SOL_DEVNET' ? 'Solana devnet · test funds' : 'Solana mainnet'}</dt>
          <dd>{formatAmount(balance.available, balance.asset)}</dd>
          {!balance.entry_enabled && <p>Paid entries are closed for this asset.</p>}
        </div>)}</dl>

        {/* Web3 Action Bar */}
        <div className={styles.web3Actions}>
          <button className={styles.depositBtn} onClick={() => setDepositOpen(true)}>
            <span>⚡</span> Deposit SOL
          </button>
          <button className={styles.withdrawBtn} onClick={() => setWithdrawOpen(true)}>
            <span>↗</span> Withdraw SOL
          </button>

          {verifiedAddresses.length > 0 ? (
            <div className={styles.walletBadge} title={`Verified: ${verifiedAddresses[0]}`}>
              <span className={styles.dotLive}></span>
              <span>{verifiedAddresses[0].slice(0, 4)}...{verifiedAddresses[0].slice(-4)}</span>
            </div>
          ) : wallets.length > 0 ? (
            <div className={styles.walletBadge}>
              <span className={styles.dotLive}></span>
              <span>{wallets[0].name} detected</span>
            </div>
          ) : null}
        </div>

        <p className={styles.intro}>SOL shown here is your app balance, backed by our segregated treasury. Credits cannot be withdrawn as SOL.</p>


      </section>

      {/* On-Chain Deposits & Withdrawals History */}
      {(history.deposits.length > 0 || history.withdrawals.length > 0) && (
        <section className={styles.section} aria-labelledby="custody-history-heading">
          <h2 id="custody-history-heading">On-chain transaction ledger</h2>
          <p className={styles.intro}>Verified Solana deposits and custodial withdrawals.</p>
          <ul className={styles.activity}>
            {history.deposits.map(dep => (
              <li key={dep.signature}>
                <div>
                  <span className={`${styles.historyBadge} ${styles.badgeConfirmed}`}>Deposit Confirmed</span>
                  <time dateTime={dep.created_at}>{new Date(dep.created_at).toLocaleString()}</time>
                  <a
                    href={`https://explorer.solana.com/tx/${dep.signature}${dep.asset === 'SOL_DEVNET' ? '?cluster=devnet' : ''}`}
                    target="_blank"
                    rel="noreferrer"
                    style={{ fontSize: 12, color: 'var(--text-accent)', textDecoration: 'underline' }}
                  >
                    Signature: {dep.signature.slice(0, 8)}...{dep.signature.slice(-6)} ↗
                  </a>
                </div>
                <strong>+{(Number(dep.amount) / 1e9).toFixed(4)} {dep.asset === 'SOL_DEVNET' ? 'DEV-SOL' : 'SOL'}</strong>
              </li>
            ))}
            {history.withdrawals.map(wit => (
              <li key={wit.id}>
                <div>
                  <span className={`${styles.historyBadge} ${
                    wit.state === 'confirmed' ? styles.badgeConfirmed :
                    wit.state === 'signed' ? styles.badgeSigned : styles.badgeQueued
                  }`}>
                    Withdrawal {wit.state}
                  </span>
                  <time dateTime={wit.created_at}>{new Date(wit.created_at).toLocaleString()}</time>
                  {wit.signature && (
                    <a
                      href={`https://explorer.solana.com/tx/${wit.signature}${wit.asset === 'SOL_DEVNET' ? '?cluster=devnet' : ''}`}
                      target="_blank"
                      rel="noreferrer"
                      style={{ fontSize: 12, color: 'var(--text-accent)', textDecoration: 'underline' }}
                    >
                      Tx: {wit.signature.slice(0, 8)}...{wit.signature.slice(-6)} ↗
                    </a>
                  )}
                </div>
                <strong style={{ color: '#f87171' }}>-{(Number(wit.amount) / 1e9).toFixed(4)} {wit.asset === 'SOL_DEVNET' ? 'DEV-SOL' : 'SOL'}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}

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

    <div className={styles.links}>
      <Link href="/tournament/ranked">Browse battle pools</Link>
      <Link href="/profile">Manage sign-in</Link>
    </div>

    {/* DEPOSIT MODAL */}
    {depositOpen && (
      <div className={styles.modalBackdrop} onClick={() => setDepositOpen(false)}>
        <div className={styles.modalCard} onClick={e => e.stopPropagation()}>
          <div className={styles.modalHeader}>
            <h2><span>⚡</span> Deposit SOL to Vault</h2>
            <button className={styles.modalClose} onClick={() => setDepositOpen(false)}>✕</button>
          </div>

          <div style={{ display: 'flex', gap: 12 }}>
            <button
              className={`${styles.chip} ${selectedAsset === 'SOL_DEVNET' ? styles.chipActive : ''}`}
              onClick={() => setSelectedAsset('SOL_DEVNET')}
            >
              Devnet (Testnet SOL)
            </button>
            <button
              className={`${styles.chip} ${selectedAsset === 'SOL' ? styles.chipActive : ''}`}
              onClick={() => setSelectedAsset('SOL')}
            >
              Mainnet SOL
            </button>
          </div>

          <div>
            <label style={{ fontSize: 13, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>
              Treasury Address ({activeCustody.network}):
            </label>
            <div className={styles.codeBox}>
              <span>{activeCustody.treasury}</span>
              <button className={styles.copyBtn} onClick={copyTreasuryAddress}>
                {copiedTreasury ? '✓ Copied' : '📋 Copy'}
              </button>
            </div>
          </div>

          <div>
            <label style={{ fontSize: 13, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>
              Amount (SOL):
            </label>
            <div className={styles.chipGroup}>
              {['0.05', '0.1', '0.25', '0.5', '1.0'].map(amt => (
                <button
                  key={amt}
                  type="button"
                  className={`${styles.chip} ${depositAmountSol === amt ? styles.chipActive : ''}`}
                  onClick={() => setDepositAmountSol(amt)}
                >
                  +{amt} SOL
                </button>
              ))}
            </div>
            <input
              type="number"
              className={styles.form}
              style={{ width: '100%', minHeight: 44, padding: '10px 14px', borderRadius: 8, background: '#1e293b', color: '#fff', border: '1px solid rgba(255,255,255,0.1)' }}
              value={depositAmountSol}
              step="0.01"
              min="0.01"
              onChange={e => setDepositAmountSol(e.target.value)}
            />
            <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
              ≈ {Math.round(parseFloat(depositAmountSol || '0') * 1e9).toLocaleString()} lamports
            </p>
          </div>

          <form onSubmit={handleDepositSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              Transaction Signature (from your wallet transfer):
            </label>
            <input
              type="text"
              placeholder="Paste 64-88 char base58 transaction signature..."
              value={depositSignature}
              onChange={e => setDepositSignature(e.target.value)}
              style={{ width: '100%', minHeight: 44, padding: '10px 14px', borderRadius: 8, background: '#1e293b', color: '#fff', border: '1px solid rgba(255,255,255,0.1)', fontFamily: 'var(--font-mono)', fontSize: 13 }}
            />

            {depositMsg && (
              <div className={`${styles.statusNotice} ${
                depositStatus === 'success' ? styles.statusSuccess :
                depositStatus === 'error' ? styles.statusError : styles.statusPending
              }`}>
                {depositMsg}
              </div>
            )}

            <button
              type="submit"
              className={styles.depositBtn}
              disabled={depositStatus === 'busy'}
              style={{ width: '100%', justifyContent: 'center', minHeight: 48 }}
            >
              {depositStatus === 'busy' ? 'Verifying on Solana…' : 'Credit Deposit to Ledger'}
            </button>
          </form>
        </div>
      </div>
    )}

    {/* WITHDRAWAL MODAL */}
    {withdrawOpen && (
      <div className={styles.modalBackdrop} onClick={() => setWithdrawOpen(false)}>
        <div className={styles.modalCard} onClick={e => e.stopPropagation()}>
          <div className={styles.modalHeader}>
            <h2><span>↗</span> Withdraw SOL to Wallet</h2>
            <button className={styles.modalClose} onClick={() => setWithdrawOpen(false)}>✕</button>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', gap: 12 }}>
              <button
                className={`${styles.chip} ${selectedAsset === 'SOL_DEVNET' ? styles.chipActive : ''}`}
                onClick={() => setSelectedAsset('SOL_DEVNET')}
              >
                Devnet
              </button>
              <button
                className={`${styles.chip} ${selectedAsset === 'SOL' ? styles.chipActive : ''}`}
                onClick={() => setSelectedAsset('SOL')}
              >
                Mainnet
              </button>
            </div>
            <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              Available: <b>{availableSol} SOL</b>
            </span>
          </div>

          <form onSubmit={handleWithdrawalSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label style={{ fontSize: 13, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>
                Recipient Solana Address:
              </label>
              <input
                type="text"
                value={withdrawAddress}
                placeholder="Solana wallet public key (base58)..."
                onChange={e => setWithdrawAddress(e.target.value)}
                style={{ width: '100%', minHeight: 44, padding: '10px 14px', borderRadius: 8, background: '#1e293b', color: '#fff', border: '1px solid rgba(255,255,255,0.1)', fontFamily: 'var(--font-mono)', fontSize: 13 }}
              />
              {verifiedAddresses.length > 0 && (
                <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                  {verifiedAddresses.map(addr => (
                    <button
                      key={addr}
                      type="button"
                      className={styles.copyBtn}
                      onClick={() => setWithdrawAddress(addr)}
                      style={{ fontSize: 11 }}
                    >
                      Use {addr.slice(0, 4)}...{addr.slice(-4)}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <label style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Amount (SOL):</label>
                <button
                  type="button"
                  className={styles.copyBtn}
                  onClick={() => setWithdrawAmountSol(availableSol)}
                  style={{ fontSize: 11 }}
                >
                  Max
                </button>
              </div>
              <input
                type="number"
                value={withdrawAmountSol}
                step="0.001"
                min="0.001"
                max={availableSol}
                onChange={e => setWithdrawAmountSol(e.target.value)}
                style={{ width: '100%', minHeight: 44, padding: '10px 14px', borderRadius: 8, background: '#1e293b', color: '#fff', border: '1px solid rgba(255,255,255,0.1)' }}
              />
              <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                Standard network fee of 0.000005 SOL (5,000 lamports) paid by treasury gas reserve.
              </p>
            </div>

            {withdrawMsg && (
              <div className={`${styles.statusNotice} ${
                withdrawStatus === 'success' ? styles.statusSuccess :
                withdrawStatus === 'error' ? styles.statusError : styles.statusPending
              }`}>
                {withdrawMsg}
              </div>
            )}

            <button
              type="submit"
              className={styles.depositBtn}
              disabled={withdrawStatus === 'busy'}
              style={{ width: '100%', justifyContent: 'center', minHeight: 48, background: '#6366f1' }}
            >
              {withdrawStatus === 'busy' ? 'Reserving in Ledger…' : 'Confirm Withdrawal'}
            </button>
          </form>
        </div>
      </div>
    )}
  </main>;
}
