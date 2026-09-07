'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { solanaPreviewEnabled } from '@/lib/solana-release';
import { formatAmount, type Asset, type Battle, type EntryReceipt } from '@/lib/money';
import { usePlayer } from '../studio/PlayerContext';
import { GameIcon } from '../studio/PlayUI';
import { readSession, writeSession } from '../studio/client';

type ConfirmedEntry = { battleId: string; entryId: string; title: string; asset: Asset };
function battlePhase(battle: Battle, now: number) {
  if (battle.state === 'settled') return 'Completed';
  if (battle.state === 'cancelled') return 'Cancelled';
  if (battle.state === 'locked') return 'Entries locked';
  if (battle.state !== 'open') return battle.state;
  if (Date.parse(battle.opens_at) > now) return 'Opening soon';
  if (Date.parse(battle.closes_at) <= now) return 'Awaiting outcome';
  if (battle.entrants >= battle.capacity) return 'Full';
  return 'Entries open';
}
function EntryOutcome({ entry }: { entry: EntryReceipt }) {
  return <div className="entry-outcome"><h3>{entry.title}</h3><p>{entry.outcome === 'pending' ? 'Outcome pending' : entry.outcome === 'refunded' ? 'Entry refunded' : entry.outcome === 'prize' ? 'Prize recorded' : 'No prize recorded'}{entry.rank !== null ? ` · Rank ${entry.rank}` : ''}</p><dl className="battle-facts"><div><dt>Entry</dt><dd>{formatAmount(entry.entry_amount, entry.asset)}</dd></div><div><dt>Returned</dt><dd>{entry.returned_amount === null ? 'Pending' : formatAmount(entry.returned_amount, entry.asset)}</dd></div><div><dt>Net credit effect</dt><dd>{entry.net_amount === null ? 'Pending' : formatAmount(entry.net_amount, entry.asset)}</dd></div></dl><p>Receipt {entry.id}</p></div>;
}
export function BattlePools() {
  const player = usePlayer();
  const uid = player.user?.id || null;
  const identity = useRef(uid); identity.current = uid;
  const router = useRouter(), pathname = usePathname(), params = useSearchParams();
  const selectedId = params.get('battle');
  const [battles, setBattles] = useState<Battle[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [pending, setPending] = useState('');
  const [feedback, setFeedback] = useState<{ message: string; error: boolean; battleId: string } | null>(null);
  const [choice, setChoice] = useState<Record<string, Asset>>({});
  const [acknowledged, setAcknowledged] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<ConfirmedEntry[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const busy = useRef(false), revision = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const refresh = useCallback(async () => {
    const current = ++revision.current;
    controller.current?.abort();
    const request = controller.current = new AbortController();
    try {
      const response = await fetch('/api/battles', { cache: 'no-store', signal: AbortSignal.any([request.signal, AbortSignal.timeout(15000)]) });
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.battles)) throw new Error();
      if (current !== revision.current) return;
      setBattles(data.battles); setState('ready');
    } catch { if (current === revision.current && !request.signal.aborted) setState('error'); }
  }, []);
  useEffect(() => {
    setBattles([]); setState('loading'); setFeedback(null); setAcknowledged(null);
    setConfirmed(uid ? readSession(`dreambees:entries:${uid}`, []) : []);
    void refresh();
    const timer = setInterval(() => { setNow(Date.now()); if (!document.hidden) void refresh(); }, 10000);
    return () => { revision.current++; controller.current?.abort(); clearInterval(timer); };
  }, [uid, refresh]);
  const showBattle = (id: string | null) => {
    const query = new URLSearchParams(params);
    if (id) query.set('battle', id); else query.delete('battle');
    setAcknowledged(null);
    router.push(`${pathname}${query.size ? `?${query}` : ''}`, { scroll: false });
  };
  async function enter(battle: Battle, asset: Asset) {
    if (busy.current || state !== 'ready' || !uid || acknowledged !== `${battle.id}:${asset}`) return;
    const accountId = uid;
    busy.current = true; setPending(battle.id); setFeedback(null);
    try {
      const response = await fetch(`/api/battles/${battle.id}/entry`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ asset }), signal: AbortSignal.timeout(15000),
      });
      const data = await response.json();
      if (identity.current !== accountId) return;
      if (!response.ok) setFeedback({ message: data.error || 'Entry was rejected. Refresh the battle and review its entry conditions.', error: true, battleId: battle.id });
      else if (typeof data.entryId !== 'string' || !data.entryId) throw new Error();
      else {
        const entry: ConfirmedEntry = { battleId: battle.id, entryId: data.entryId, title: battle.title, asset };
        setConfirmed(previous => { const next = [entry, ...previous.filter(e => e.battleId !== battle.id)]; writeSession(`dreambees:entries:${accountId}`, next); return next; });
        setFeedback({ message: 'Entry confirmed. Your place is reserved and the entry has been charged to your account.', error: false, battleId: battle.id });
      }
      await Promise.all([refresh(), player.refresh()]);
    } catch {
      if (identity.current === accountId) setFeedback({ message: 'We couldn’t confirm your entry. Refresh before trying again. An existing entry with the same asset will not be charged twice.', error: true, battleId: battle.id });
      await Promise.all([refresh(), player.refresh()]);
    } finally { busy.current = false; setPending(''); }
  }
  const receipts = player.wallet?.entries || [];
  const participating = battles.filter(b => b.entered_asset || confirmed.some(e => e.battleId === b.id));
  const missingEntries = confirmed.filter(e => !battles.some(b => b.id === e.battleId) && !receipts.some(r => r.battle_id === e.battleId));
  return <section className="battle-pools" aria-labelledby="paid-pools-heading">
    <div className="battle-intro"><div><h2 id="paid-pools-heading">Account-funded battles</h2><p>Enter available battles with app credits.</p></div><button onClick={() => { void refresh(); void player.refresh(); }} disabled={state === 'loading' || !!pending}><GameIcon name="refresh" size={16}/>Refresh pools</button></div>
    {state === 'loading' && <p role="status">Loading battle pools…</p>}
    {state === 'error' && <div className="studio-error" role="alert"><strong>Battle pools couldn’t load.</strong><p>Availability is unknown. Refresh pools to try again.</p></div>}
    {(participating.length > 0 || receipts.length > 0 || missingEntries.length > 0) && <section className="your-battles"><h2>Your participation</h2>{participating.map(battle => <div className="participation-row" key={battle.id}><GameIcon name="battle"/><div><strong>{battle.title}</strong><p>{battlePhase(battle, now)} · Entry confirmed</p></div><button onClick={() => showBattle(battle.id)}>Follow battle</button></div>)}{missingEntries.map(entry => <div className="participation-row" key={entry.battleId}><div><strong>{entry.title}</strong><p>Your entry was confirmed. This battle is no longer in the active catalog; its current outcome is unavailable.</p><small>Entry {entry.entryId}</small></div></div>)}{receipts.filter(r => !battles.some(b => b.id === r.battle_id) || r.state === 'settled' || r.state === 'cancelled').map(entry => <EntryOutcome key={entry.id} entry={entry}/>)}</section>}
    {state === 'ready' && !battles.length && <div className="battle-empty"><GameIcon name="battle" size={56}/><h2>The next battle starts here.</h2><p>No battles are available yet. Published battles will appear here when entries open.</p><Link className="play-button" href="/rooms/mainstream">Make something in Community stream <GameIcon name="arrow"/></Link></div>}
    {selectedId && state === 'ready' && !battles.some(b => b.id === selectedId) && <div className="unavailable-battle"><h3>This battle is not in the active catalog</h3><p>It may have ended or become unavailable. Its absence does not confirm a result or a refund.</p><button onClick={() => showBattle(null)}>Back to available battles</button></div>}
    {battles.map(battle => {
      const recorded = confirmed.find(e => e.battleId === battle.id);
      const selected = battle.entered_asset || recorded?.asset || choice[battle.id] || battle.pools.find(p => p.asset === 'CREDITS')?.asset || battle.pools[0]?.asset;
      const pool = battle.pools.find(p => p.asset === selected);
      if (!pool) return <div key={battle.id}><h3>{battle.title}</h3><p>Entry pool details are unavailable. Refresh pools to try again.</p></div>;
      const entered = !!battle.entered_asset || !!recorded;
      const phase = battlePhase(battle, now);
      const open = state === 'ready' && phase === 'Entries open';
      const balance = player.balanceState === 'ready' ? player.wallet?.balances.find(b => b.asset === selected) : null;
      const insufficient = balance ? BigInt(balance.available) < BigInt(pool.entry_amount) : false;
      const expanded = selectedId === battle.id;
      const receipt = receipts.find(r => r.battle_id === battle.id);
      return <article className={`battle-card${expanded ? ' expanded' : ''}`} key={battle.id}>
        <header><span className={`battle-state ${open ? 'open' : ''}`}>{phase}</span><h3>{battle.title}</h3><p>{battle.entrants} of {battle.capacity} places filled</p></header><div className="battle-card-cost"><strong>{formatAmount(pool.entry_amount, pool.asset)}</strong><span>per entry</span></div><button aria-expanded={expanded} onClick={() => showBattle(expanded ? null : battle.id)}>{expanded ? 'Close details' : entered ? 'View your battle' : 'Review battle'}<GameIcon name="arrow" size={16}/></button>
        {expanded && <div className="battle-details"><dl className="battle-facts"><div><dt>Entries open</dt><dd><time dateTime={battle.opens_at}>{new Date(battle.opens_at).toLocaleString()}</time></dd></div><div><dt>Entry deadline</dt><dd><time dateTime={battle.closes_at}>{new Date(battle.closes_at).toLocaleString()}</time></dd></div><div><dt>Entry pool</dt><dd>{formatAmount(pool.pool, pool.asset)}</dd></div><div><dt>Funded bonus</dt><dd>{formatAmount(pool.bonus, pool.asset)}</dd></div></dl>
          <h4>What an entry does</h4><p>One entry reserves a place for your account in this battle and spends {formatAmount(pool.entry_amount, pool.asset)}. Your payment asset is locked after entry. No artwork or image prompt is submitted with this entry.</p>
          <h4>How outcomes work</h4><p>The server resolves battles from recorded match actions. Battle-specific play instructions and judging rules are not available in this catalog, and a playable match is not connected to this page yet.</p>
          <details className="pool-rules"><summary>Pool allocation and refunds</summary><p>Entry fee: {pool.fee_bps / 100}%. Configured prize shares: {pool.prize_bps.map(bps => `${bps / 100}%`).join(' / ')}.</p><p>Shares use rank among entrants in this asset pool. With fewer eligible finishers, shares adjust proportionally; rounding goes to the highest eligible finisher. Bonuses have no entry fee. A cancelled battle refunds the entry in full. Results and credit effects are shown only when a receipt confirms them.</p></details>
          {solanaPreviewEnabled && battle.pools.length > 1 && <fieldset className="entry-assets" disabled={!!pending || entered}><legend>Entry asset</legend>{battle.pools.map(p => <label key={p.asset}><input type="radio" name={`asset-${battle.id}`} checked={selected === p.asset} onChange={() => { setChoice(c => ({ ...c, [battle.id]: p.asset })); setAcknowledged(null); }}/>{formatAmount(p.entry_amount, p.asset)}</label>)}</fieldset>}
          {entered ? <div className="entry-confirmed"><GameIcon name="check"/><div><strong>Entry confirmed</strong><p>{battle.state === 'locked' || !open ? 'Entries are closed. Follow this battle for a confirmed outcome.' : 'Your place is reserved. The battle is still accepting entries.'}</p>{recorded && <small>Entry {recorded.entryId}</small>}{!receipt && <p>Outcome and credit receipt unavailable. A confirmed entry does not mean the battle has settled.</p>}</div></div> : !player.user ? <Link className="play-button" href={`/profile?returnTo=${encodeURIComponent(`/tournament?battle=${battle.id}`)}`}>Sign in to enter</Link> : <div className="entry-confirmation"><h4>Confirm your entry</h4><p><strong>{battle.title} · {formatAmount(pool.entry_amount, pool.asset)}</strong></p>{!balance && <p>Your current balance is unavailable. The server will check available funds when you enter.</p>}{insufficient && <p className="studio-error">Insufficient credits. Your available balance is {formatAmount(balance!.available, selected)}.</p>}{!open && <p>{phase}. New entries cannot be submitted.</p>}{!pool.enabled && <p>Entries in this pool are paused.</p>}<label className="confirmation-check"><input type="checkbox" checked={acknowledged === `${battle.id}:${selected}`} onChange={e => setAcknowledged(e.target.checked ? `${battle.id}:${selected}` : null)}/>I understand this spends {formatAmount(pool.entry_amount, pool.asset)} to reserve a place, and gameplay is not available here yet.</label><button className="primary-button" disabled={!open || !pool.enabled || !!pending || insufficient || balance?.entry_enabled === false || acknowledged !== `${battle.id}:${selected}`} onClick={() => void enter(battle, selected)}>{pending === battle.id ? 'Confirming entry…' : `Pay ${formatAmount(pool.entry_amount, pool.asset)} and enter`}</button></div>}
          {feedback?.battleId === battle.id && <p className={feedback.error ? 'studio-error' : 'studio-notice'} role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>}
          {receipt && <EntryOutcome entry={receipt}/>}
        </div>}
      </article>;
    })}
    <div className="battle-continuation"><div><h3>Keep the ideas coming.</h3><p>Room creation is always its own activity. You don’t need an open battle to participate.</p></div><Link href="/rooms/mainstream">Back to Community stream <GameIcon name="arrow"/></Link></div>
  </section>;
}
