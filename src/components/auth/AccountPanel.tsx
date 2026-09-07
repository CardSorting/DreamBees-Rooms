'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/utils/supabase/client';
import styles from './account.module.css';
import { solanaPreviewEnabled } from '@/lib/solana-release';
import { Captcha } from './Captcha';
import { connectSolanaWallet, installedSolanaWallets } from '@/utils/supabase/solana';
import { CreditDisplay, CreatorIdentity, GameIcon } from '../studio/PlayUI';
import { usePlayer } from '../studio/PlayerContext';
import { readSession, safeReturn, writeSession } from '../studio/client';

type Account = { id: string; email?: string; walletAddresses?: string[] };

export function AccountPanel() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const player = usePlayer();
  const [returnTo, setReturnTo] = useState('/rooms/mainstream');
  useEffect(() => {
    const destination = safeReturn(searchParams.get('returnTo') || readSession<string>('dreambees:returnTo', '/rooms/mainstream'));
    setReturnTo(destination); writeSession('dreambees:returnTo', destination);
  }, [searchParams]);
  const [user, setUser] = useState<Account | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [pending, setPending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState('');
  const busy = useRef(false);
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaReset, setCaptchaReset] = useState(0);
  const [wallets, setWallets] = useState<ReturnType<typeof installedSolanaWallets>>([]);
  const [walletName, setWalletName] = useState('');
  const captchaReady = !process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || Boolean(captchaToken);

  useEffect(() => {
    if (!solanaPreviewEnabled) return;
    const discover = () => setWallets(installedSolanaWallets());
    discover();
    window.addEventListener('focus', discover);
    return () => window.removeEventListener('focus', discover);
  }, []);

  useEffect(() => {
    let active = true;
    let controller: AbortController | undefined;
    setLoading(true);
    setLoadError(false);
    const loadAccount = async () => {
      controller?.abort();
      const current = new AbortController();
      controller = current;
      try {
        const response = await fetch('/api/auth/me', {
          cache: 'no-store', signal: AbortSignal.any([current.signal, AbortSignal.timeout(15000)]),
        });
        if (!response.ok && response.status !== 401) throw new Error('Account unavailable');
        const data = await response.json();
        if (active && !current.signal.aborted) {
          setUser(data.user);
          setLoadError(false);
        }
      } catch {
        if (active && !current.signal.aborted) setLoadError(true);
      } finally {
        if (active && !current.signal.aborted) setLoading(false);
      }
    };
    let unsubscribe = () => {};
    try {
      const { data } = createClient().auth.onAuthStateChange(() => {
        // Keep Supabase calls out of the auth callback's lock.
        void loadAccount();
      });
      unsubscribe = () => data.subscription.unsubscribe();
      void loadAccount();
    } catch {
      setLoadError(true);
      setLoading(false);
    }
    return () => { active = false; controller?.abort(); unsubscribe(); };
  }, [attempt]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown(value => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  async function sendLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || cooldown > 0 || !captchaReady) return;
    busy.current = true;
    setPending(true);
    setError('');
    try {
      const address = email.trim();
      const { error: authError } = await createClient().auth.signInWithOtp({
        email: address,
        options: { emailRedirectTo: `${window.location.origin}/auth/callback`, captchaToken },
      });
      if (authError) {
        if (authError.status === 429) {
          setCooldown(60);
          setError('Too many requests. Wait a minute, then send another link.');
        } else {
          setError('We couldn’t send your sign-in link. Check your email address and try again.');
        }
        return;
      }
      setSentTo(address);
      setCooldown(60);
      router.replace('/profile');
    } catch {
      setError('Couldn’t connect. Check your internet connection and try again.');
    } finally {
      busy.current = false;
      setPending(false);
      setCaptchaToken('');
      setCaptchaReset(value => value + 1);
    }
  }

  async function signInWithSolana(name: string) {
    if (!solanaPreviewEnabled) return;
    if (busy.current || !captchaReady) return;
    const choice = wallets.find(wallet => wallet.name === name);
    if (!choice) return;
    busy.current = true;
    setPending(true);
    setWalletName(name);
    setError('');
    try {
      const wallet = await connectSolanaWallet(choice.provider);
      const { error: authError } = await createClient().auth.signInWithWeb3({
        chain: 'solana', wallet,
        statement: 'Sign in to DreamBees. This signature does not authorize a payment or transfer.',
        options: { url: `${window.location.origin}/profile`, captchaToken,
          signInWithSolana: { nonce: crypto.randomUUID().replaceAll('-', ''), expirationTime: new Date(Date.now() + 5 * 60_000).toISOString() } },
      });
      if (authError) {
        setError(authError.status === 429 ? 'Too many sign-in attempts. Wait a few minutes and try again.' : 'Wallet sign-in couldn’t be verified. Please try again.');
        return;
      }
      setAttempt(value => value + 1);
      router.replace('/profile');
      router.refresh();
    } catch (cause) {
      const rejected = typeof cause === 'object' && cause !== null && 'code' in cause && cause.code === 4001;
      setError(rejected ? 'Sign-in cancelled. Your wallet has not been charged.' : 'Couldn’t connect to your wallet. Unlock it and try again.');
    } finally {
      busy.current = false;
      setPending(false);
      setWalletName('');
      setCaptchaToken('');
      setCaptchaReset(value => value + 1);
    }
  }

  async function signOut() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError('');
    try {
      const { error: authError } = await createClient().auth.signOut({ scope: 'local' });
      if (authError) throw authError;
      setUser(null);
      setSentTo('');
      setEmail('');
      router.refresh();
    } catch {
      setError('Couldn’t sign out. Check your connection and try again.');
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <main className={`${styles.account} studio-workspace account-workspace`}>
      <header className="studio-heading"><div className="destination-heading"><span className="destination-mark"><GameIcon name="account" size={28}/></span><div><h1>Your account</h1><p className={styles.intro}>One account. Your rooms, creations and competitions.</p></div></div></header>
      <section className={styles.section} aria-labelledby="account-heading" aria-busy={loading || pending}>
        <h2 id="account-heading">{user ? 'Signed in' : 'Sign in to DreamBees'}</h2>
        {loading ? <p role="status">Checking your account…</p> : loadError ? (
          <div role="alert">
            <p>We couldn’t load your account. Check your connection and try again.</p>
            <button className={styles.primary} onClick={() => setAttempt(value => value + 1)}>Try again</button>
          </div>
        ) : user ? (
          <>
            <p className={styles.address}>{user.email || 'Your account is connected.'}</p>
            <p>Your account handles sign-in and credits. Your creator profile is the public identity attached to your images and messages.</p>
            <Link className="play-button" href={returnTo}>Continue to {returnTo.startsWith('/rooms/') ? 'your room' : returnTo.startsWith('/tournament') ? 'your battle' : returnTo.startsWith('/dream-hive') ? 'the Hive' : 'your activity'} <GameIcon name="arrow"/></Link>
            {solanaPreviewEnabled && user.walletAddresses?.map(address => <p className={styles.address} key={address}>Solana: {address}</p>)}
            <button className={styles.secondary} disabled={pending} onClick={signOut}>
              {pending ? 'Signing out…' : 'Sign out on this device'}
            </button>
          </>
        ) : (
          <>
          <div className={styles.form}>
            <p>Sign in with an email link.</p>
            <Captcha onToken={setCaptchaToken} reset={captchaReset} />
            {solanaPreviewEnabled && wallets.map(wallet => <button key={wallet.name} className={styles.secondary}
              disabled={pending || !captchaReady} onClick={() => signInWithSolana(wallet.name)}>
              {walletName === wallet.name ? 'Approve sign-in in your wallet…' : `Continue with ${wallet.name}`}
            </button>)}
            {solanaPreviewEnabled && !wallets.length && <p>No Solana wallet detected. Open this page in your wallet’s browser, or use email below.</p>}
          </div>
          <form onSubmit={sendLink} className={styles.form}>
            <p id="email-hint">We’ll email you a sign-in link. New here? The same link creates your account.</p>
            <label htmlFor="account-email">Email address</label>
            <input id="account-email" type="email" autoComplete="email" inputMode="email"
              required maxLength={254} value={email} disabled={pending}
              aria-describedby="email-hint account-feedback"
              onChange={event => { setEmail(event.target.value); setSentTo(''); setError(''); }} />
            <button className={styles.primary} disabled={pending || cooldown > 0 || !captchaReady} type="submit">
              {walletName ? 'Finish wallet sign-in…' : pending ? 'Sending link…' : cooldown > 0 ? `Send again in ${cooldown}s` : sentTo ? 'Resend sign-in link' : 'Email me a sign-in link'}
            </button>
            <div id="account-feedback" role="status" aria-live="polite">
              {sentTo && <p>Check your inbox at <strong>{sentTo}</strong>. Open the newest link in this browser to finish signing in. If it hasn’t arrived, check spam.</p>}
            </div>
          </form>
          </>
        )}
        {(error || (!user && searchParams.get('authError') === 'link')) && (
          <p className={styles.error} role="alert">{error || 'This sign-in link couldn’t be used. Request a new link and open it in the same browser.'}</p>
        )}
      </section>
      {user && <section className={styles.section}><h2>App credits</h2><CreditDisplay detail/>{player.wallet && <div className="credit-activity"><h3>Recent credit activity</h3>{!player.wallet.activity.filter(a => a.asset === 'CREDITS').length && <p>No credit activity yet.</p>}{player.wallet.activity.filter(a => a.asset === 'CREDITS').map(a => <div className="credit-activity-row" key={a.id}><span>{a.kind.replaceAll('_', ' ')}<time dateTime={a.created_at}>{new Date(a.created_at).toLocaleString()}</time></span><strong>{a.incoming ? '+' : '−'}{BigInt(a.amount).toLocaleString()} credits</strong></div>)}</div>}</section>}
      <section className={styles.section} aria-labelledby="preview-heading">
        <h2 id="preview-heading">Your creator identity</h2>
        {player.creator ? <CreatorIdentity creator={player.creator}/> : <p>Choose the name people see in rooms. Setting up your creator profile is separate from signing in.</p>}
        <div className={styles.links}>
          <Link href="/rooms/mainstream">Browse rooms</Link>
          {solanaPreviewEnabled && <Link href="/wallet">Open wallet</Link>}
          <Link href={`/u/me?returnTo=${encodeURIComponent(returnTo)}`}>{player.creator ? 'Open My studio' : 'Set up creator profile'}</Link>
        </div>
      </section>
    </main>
  );
}
