'use client';
import Link from 'next/link';
import Image from 'next/image';
import { useEffect, useState } from 'react';
import { formatAmount } from '@/lib/money';
import { usePlayer } from './PlayerContext';
import { generationLabel, studioApi, type Generation, type Row } from './client';

export function GameIcon({ name, size = 20 }: { name: string; size?: number }) {
  const paths: Record<string, React.ReactNode> = {
    rooms: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M17.5 14v7M14 17.5h7"/></>,
    saved: <path d="M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4Z"/>,
    studio: <><path d="m4 15 11-11 5 5L9 20H4Z M12 7l5 5M3 22h18"/></>,
    battle: <><path d="m5 3 7 7-3 3-7-7V3ZM19 3l-7 7 3 3 7-7V3ZM7 14l-4 4m-1-2 4 4m11-6 4 4m1-2-4 4M9 13l-2 2m8-2 2 2"/></>,
    account: <><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></>,
    arrow: <path d="M4 12h16m-6-6 6 6-6 6"/>,
    refresh: <><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 7a7 7 0 0 1 12-2l2 3M4 16l2 3a7 7 0 0 0 12-2"/></>,
    image: <><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="2"/><path d="m3 18 6-6 4 4 4-6 4 5"/></>,
    check: <path d="m5 12 4 4L19 6"/>,
    credits: <><circle cx="12" cy="12" r="9"/><path d="M14.5 8H11a4 4 0 0 0 0 8h3.5M8 12h7"/></>,
    chat: <path d="M4 3h16v13H9l-5 5Z M8 7h8M8 11h5"/>,
    bee: <><path d="M9 9C1-1 0 13 9 12m6-3c8-10 9 4 0 3"/><path d="M8 8h8v7a4 4 0 0 1-8 0ZM8 11h8M8 15h8M10 5 8 3m6 2 2-2"/></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] || paths.rooms}</svg>;
}
export function CreatorIdentity({ creator, small = false }: { creator?: Row | null; small?: boolean }) {
  return <span className={`creator-identity${small ? ' compact' : ''}`}><span className="creator-avatar" aria-hidden="true">{creator?.display_name?.slice(0, 1).toUpperCase() || <GameIcon name="account"/>}</span><span><strong>{creator?.display_name || 'Guest creator'}</strong>{!small && <small>{creator ? `@${creator.handle}` : 'Your next idea starts here'}</small>}</span></span>;
}
export function ArtworkImage({ src, prompt, width = 1024, eager = false }: { src?: string; prompt: string; width?: number; eager?: boolean }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [src]);
  if (!src || failed) return <span className="artwork-image-unavailable"><GameIcon name="image" size={30}/><span>Image unavailable</span><small>Open details to check access.</small></span>;
  // Optimization does not forward authentication; keep the RLS-protected image request in the browser.
  return <Image src={src} alt={prompt} width={width} height={width} unoptimized loading={eager ? "eager" : "lazy"} onError={() => setFailed(true)}/>;
}
export function CreditDisplay({ detail = false }: { detail?: boolean }) {
  const player = usePlayer();
  const balance = player.wallet?.balances.find(b => b.asset === 'CREDITS');
  return <div className={detail ? 'credit-detail' : 'credit-display'}>
    <GameIcon name="credits"/>
    <span>{player.status === 'loading' || player.balanceState === 'loading' ? 'Checking credits…' : !player.user && player.status === 'ready' ? 'Sign in for credits' : player.balanceState === 'ready' && balance ? formatAmount(balance.available, 'CREDITS') : 'Credits unavailable'}</span>
    {detail && <><p>{player.balanceState === 'unavailable' && player.user ? 'Credit balances and receipts are currently unavailable in this release. Battle entry still checks your account balance.' : player.balanceState === 'error' ? 'Your balance could not be confirmed. An unavailable balance does not mean zero credits.' : 'Credits fund Hive visits and battle entry. Honey is earned separately by completing a Hive visit.'}</p>{player.wallet && <><p><strong>{player.wallet.honey} Honey</strong> · Earned in the Hive</p><p>{player.wallet.drip.verified ? `20 Credits refill daily while your balance is below 100. Next refill check: ${player.wallet.drip.nextAt ? new Date(player.wallet.drip.nextAt).toLocaleString() : 'on your next visit'}. Missed days do not accumulate.` : 'Verify your email to receive 100 welcome Credits and unlock the daily drip.'}</p></>}<button type="button" onClick={() => void player.refresh()}>Refresh balance</button></>}
  </div>;
}
export function ParticipationGate({ room, member, returnTo }: { room?: Row; member?: boolean; returnTo: string }) {
  const player = usePlayer();
  if (player.status === 'loading') return <p className="participation-gate" role="status">Checking participation…</p>;
  if (player.status === 'error' || player.creatorError) return <div className="participation-gate" role="alert">{player.error || player.creatorError} <button onClick={() => void player.refresh()}>Check again</button></div>;
  if (!player.user) return <div className="participation-gate"><span><strong>Make something with the room.</strong> Sign in to join, create and save.</span><Link className="play-button" href={`/profile?returnTo=${encodeURIComponent(returnTo)}`}>Sign in to participate <GameIcon name="arrow"/></Link></div>;
  if (!player.creator) return <div className="participation-gate"><span>Set up your creator profile before creating or joining rooms.</span><Link className="play-button" href={`/u/me?returnTo=${encodeURIComponent(returnTo)}`}>Set up creator profile <GameIcon name="arrow"/></Link></div>;
  if (room?.archived) return <p className="participation-gate">This room is archived. You can browse its creations; new images and messages are closed.</p>;
  if (room && !member) return <p className="participation-gate">{room.visibility === 'private' ? 'Accept an invitation to participate in this private room.' : 'Join this room to generate images and join the conversation. Joining does not spend credits.'}</p>;
  return null;
}
export function GenerationPanel({ job, room, compact = false }: { job: Generation; room?: Row; compact?: boolean }) {
  const player = usePlayer();
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<{ jobId: string; art: Row | null; error: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [copyNotice, setCopyNotice] = useState('');
  useEffect(() => {
    setResult(null); setCopyNotice('');
    if (job.status !== 'succeeded') return;
    const controller = new AbortController();
    void studioApi(`artworks?generation_id=${job.id}`, 'GET', undefined, controller.signal).then(rows => {
      if (!controller.signal.aborted) setResult({ jobId: job.id, art: rows[0] || null, error: rows.length ? '' : 'The image is not accessible yet. Check again.' });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ jobId: job.id, art: null, error: 'The image could not load. Your generation receipt is saved.' });
    });
    return () => controller.abort();
  }, [job.id, job.status, attempt]);
  // Scope reads during render too: effects run after the first paint for a new receipt.
  const currentResult = job.status === 'succeeded' && result?.jobId === job.id ? result : null;
  const art = currentResult?.art;
  const error = currentResult?.error;
  const label = generationLabel(job);
  return <article className={`generation-panel ${job.status === 'succeeded' ? 'completed' : ''} ${compact ? 'compact' : ''}`}>
    {art && <Link href={`/art/${art.id}`} className="generation-preview"><ArtworkImage src={art.image_url} prompt={job.prompt} width={160}/></Link>}
    <div className="generation-description"><div className="generation-status" role="status" aria-live="polite" aria-atomic="true"><GameIcon name={job.status === 'succeeded' ? 'check' : 'image'}/><strong>{label}</strong></div>
      <p className="prompt-excerpt">{job.prompt}</p>
      {job.status === 'succeeded' && !currentResult && <p role="status">Loading completed image…</p>}
      {job.status === 'running' && <p>{label === 'Outcome unconfirmed' ? 'This request has been running for over 10 minutes. Contact support with the request ID before trying again.' : job.claimed_at === null ? 'Your request is saved and waiting to start.' : 'The image service is processing this request. You can leave this page and return to check it.'}</p>}
      {job.status === 'unknown' && <p>The result is not confirmed. Check this request before creating another image. Contact support with the request ID if it remains unresolved.</p>}
      {(job.status === 'running' || job.status === 'unknown') && <button type="button" disabled={checking} onClick={() => { setChecking(true); void player.refreshJobs().finally(() => setChecking(false)); }}>{checking ? 'Checking status…' : 'Check status'}</button>}
      {job.error && <p className="studio-error">{job.error}</p>}
      {art && <><p>{art.publication ? 'Published to the community.' : room?.visibility === 'private' ? 'Visible in its private room. Not published to the community.' : 'Visible in its room. Not published to the community.'}</p><div className="studio-actions"><Link href={`/art/${art.id}`}>Inspect image <GameIcon name="arrow" size={16}/></Link><Link href="/u/me">Open My studio</Link></div></>}
      {error && <p>{error} <button onClick={() => setAttempt(a => a + 1)}>Check image</button></p>}
      <details className="request-reference"><summary>Request details</summary><p>{job.id}</p><button type="button" onClick={() => { if (!navigator.clipboard) { setCopyNotice('Select and copy the request ID above.'); return; } void navigator.clipboard.writeText(job.id).then(() => setCopyNotice('Request ID copied')).catch(() => setCopyNotice('Select and copy the request ID above.')); }}>Copy request ID</button><span role="status">{copyNotice}</span><time dateTime={job.created_at}>{new Date(job.created_at).toLocaleString()}</time></details>
    </div>
  </article>;
}
export function EmptyArtwork({ room, search, studio, saved }: { room?: Row; search?: string; studio?: boolean; saved?: boolean }) {
  return <div className="artwork-empty"><div className="empty-frame" aria-hidden="true"><GameIcon name={saved ? 'saved' : 'image'} size={44}/></div><div><h3>{search ? 'No matching prompts' : saved ? 'Keep a little inspiration' : studio ? 'Your next idea belongs here' : 'A room for your imagination'}</h3><p>{search ? 'Try another phrase or clear your search.' : saved ? 'Save artwork and rooms to find them here. Your own creations live in My studio.' : 'No artwork here yet.'}</p>{!search && <p>{room ? 'Describe an image above. The first creation gives everyone something to build on.' : <Link href="/rooms/mainstream">{studio ? 'Create in Community stream' : 'Explore Community stream'} <GameIcon name="arrow" size={16}/></Link>}</p>}</div></div>;
}
