/** Frontend contract v1. See docs/contracts/play-api.openapi.json. No financial rules live here. */
export type Amount = string;
export type Vision = { id: string; url: string; title: string; creator?: string; creatorId?: string; prompt?: string; artworkId?: string };
export type Wallet = { credits: Amount; honey: Amount };
export type EntryQuote = { id: string; amount: Amount; balanceAfter: Amount; expiresAt: string; eligible: boolean; reason?: 'insufficient_credits' | 'no_artwork' | 'closed' | 'sign_in' | 'creator_required'; reward?: Amount };
export type Viewer = { id: string; name: string; handle: string } | null;
export type Style = { id: string; name: string; description: string; image: string };
export type HoneyComb = { id: string; sessionId: string; title: string; mode: 'style' | 'chaos'; styleName: string | null; createdAt: string; images: Vision[]; reward: { status: 'pending' | 'settled'; amount: Amount | null; balanceAfter: Amount | null } };
export type HivePhase = 'mode' | 'generating' | 'generation_failed' | 'generation_unknown' | 'reveal' | 'choosing' | 'complete';
export type HiveSession = { id: string; phase: HivePhase; mode: 'style' | 'chaos' | null; styleId: string | null; images: Vision[]; pairs: [string, string][]; choices: { pairIndex: number; imageId: string }[]; currentPair: number; entryAmount: Amount; title: string; combId: string | null; recoverable: boolean };
export type HiveSnapshot = { kind: 'hive'; version: number; serverNow: string; viewer: Viewer; wallet: Wallet; quote: EntryQuote | null; styles: Style[]; session: HiveSession | null; collection: HoneyComb[]; capabilities: { entry: boolean; recovery: boolean } };
export type MatchPhase = 'waiting' | 'intro' | 'live' | 'closed' | 'tally' | 'judging' | 'result' | 'next';
export type Match = { id: string; phase: MatchPhase; left: Vision; right: Vision; leftVotes: number; rightVotes: number; startsAt: string; endsAt: string; nextAt: string | null; vote: 'left' | 'right' | null; canVote: boolean; votePolicy: 'locked' | 'changeable'; winner: 'left' | 'right' | 'tie' | null; finalTally: boolean; nextPair: { left: Vision; right: Vision } | null };
export type Rank = { rank: number; creatorId: string; creator: string; image: Vision; score: string | null };
export type MatchRecord = { id: string; left: Vision; right: Vision; winner: 'left' | 'right' | 'tie'; leftVotes: number; rightVotes: number };
export type BattleResult = { placement: number | null; elo: { status: 'pending' | 'settled'; before: number; after: number | null }; credits: { status: 'pending' | 'settled'; beforeEntry: Amount; entry: Amount; award: Amount | null; net: Amount | null; after: Amount | null } };
export type Tournament = { id: string; title: string; status: 'open' | 'waiting' | 'active' | 'complete' | 'cancelled'; entrants: number; capacity: number; entryFee: Amount; startsAt: string; closesAt: string; prizePool: Amount | null; rewardDescription: string | null; quote: EntryQuote | null; entry: { id: string; image: Vision | null; selectionStatus: 'pending' | 'locked' | 'failed' } | null; match: Match | null; ranking: Rank[]; history: MatchRecord[]; result: BattleResult | null };
export type BattleSnapshot = { kind: 'tournament'; version: number; serverNow: string; viewer: Viewer; wallet: Wallet; elo: number | null; events: Tournament[]; capabilities: { entry: boolean; voting: boolean } };
export type Snapshot = HiveSnapshot | BattleSnapshot;
export type Command = { id: string; expectedVersion: number; type: 'enter' | 'dream' | 'begin_choices' | 'choose' | 'recover' | 'vote'; sessionId?: string; eventId?: string; matchId?: string; quoteId?: string; mode?: 'style' | 'chaos'; styleId?: string; pairIndex?: number; imageId?: string; side?: 'left' | 'right' };
export type CommandReply = { requestId: string; status: 'accepted' | 'pending' | 'rejected'; snapshot: Snapshot; error?: { code: string; message: string } };
export type PendingCommand = { accountId: string; kind: Snapshot['kind']; command: Command };
const amount = (v: unknown) => typeof v === 'string' && /^\d{1,30}$/.test(v);
const record = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const iso = (v: unknown) => typeof v === 'string' && Number.isFinite(Date.parse(v));
export function imageURL(url: string) { if (url.includes('\\') || [...url].some(c => c.charCodeAt(0) <= 32)) return ''; return (url.startsWith('/') && !url.startsWith('//')) || /^https:\/\//.test(url) ? url : ''; }
function vision(v: unknown): v is Vision { return record(v) && typeof v.id === 'string' && typeof v.title === 'string' && typeof v.url === 'string' && !!imageURL(v.url) && ['creator','creatorId','prompt','artworkId'].every(k => v[k] === undefined || typeof v[k] === 'string'); }
const count = (v: unknown) => Number.isSafeInteger(v) && Number(v) >= 0;
function quote(v: unknown) { return v === null || record(v) && typeof v.id === 'string' && amount(v.amount) && amount(v.balanceAfter) && iso(v.expiresAt) && typeof v.eligible === 'boolean' && (v.reward === undefined || amount(v.reward)); }
/** Fail closed at the boundary: malformed balances, images or phase data cannot authorize a paid action. */
export function parseSnapshot(value: unknown, kind: Snapshot['kind']): Snapshot {
  const fail = () => { throw new Error('The game returned incomplete state. Refresh before taking another action.'); };
  if (!record(value) || value.kind !== kind || !Number.isSafeInteger(value.version) || Number(value.version) < 0 || !iso(value.serverNow) || !record(value.wallet) || !amount(value.wallet.credits) || !amount(value.wallet.honey) || !record(value.capabilities)) return fail();
  if (value.viewer !== null && (!record(value.viewer) || typeof value.viewer.id !== 'string' || typeof value.viewer.name !== 'string' || typeof value.viewer.handle !== 'string')) return fail();
  if (typeof value.capabilities.entry !== 'boolean' || typeof value.capabilities[kind === 'hive' ? 'recovery' : 'voting'] !== 'boolean') return fail();
  if (kind === 'hive') {
    if (!quote(value.quote) || !Array.isArray(value.styles) || !value.styles.every(s => record(s) && typeof s.id === 'string' && typeof s.name === 'string' && typeof s.description === 'string' && typeof s.image === 'string' && imageURL(s.image)) || !Array.isArray(value.collection)) return fail();
    for (const c of value.collection) if (!record(c) || typeof c.id !== 'string' || typeof c.sessionId !== 'string' || typeof c.title !== 'string' || !(c.styleName === null || typeof c.styleName === 'string') || !iso(c.createdAt) || !['style','chaos'].includes(String(c.mode)) || !Array.isArray(c.images) || c.images.length !== 4 || !c.images.every(vision) || !record(c.reward) || !['pending','settled'].includes(String(c.reward.status)) || (c.reward.status === 'settled' && (!amount(c.reward.amount) || !amount(c.reward.balanceAfter)))) return fail();
    const s = value.session;
    if (s !== null) {
      if (!record(s) || typeof s.id !== 'string' || typeof s.title !== 'string' || typeof s.recoverable !== 'boolean' || ![null,'style','chaos'].includes(s.mode as string|null) || !(s.styleId === null || typeof s.styleId === 'string') || !(s.combId === null || typeof s.combId === 'string') || !['mode','generating','generation_failed','generation_unknown','reveal','choosing','complete'].includes(String(s.phase)) || !amount(s.entryAmount) || !Array.isArray(s.images) || s.images.length > 8 || !s.images.every(vision) || new Set(s.images.map(i => i.id)).size !== s.images.length || !Array.isArray(s.pairs) || !Array.isArray(s.choices) || !Number.isInteger(s.currentPair) || Number(s.currentPair) < 0 || Number(s.currentPair) > 4) return fail();
      if (['reveal','choosing','complete'].includes(String(s.phase)) && (s.images.length !== 8 || s.pairs.length !== 4 || !s.pairs.every(p => Array.isArray(p) && p.length === 2 && p.every(id => s.images && (s.images as Vision[]).some(i => i.id === id))) || new Set(s.pairs.flat()).size !== 8)) return fail();
      if (s.choices.length > 4 || new Set(s.choices.map(c => record(c) ? c.pairIndex : null)).size !== s.choices.length || !s.choices.every(c => record(c) && Number.isInteger(c.pairIndex) && Number(c.pairIndex) >= 0 && Number(c.pairIndex) < (s.choices as unknown[]).length && (s.pairs as string[][])[Number(c.pairIndex)]?.includes(String(c.imageId)))) return fail();
      if (s.phase === 'choosing' && (s.currentPair !== s.choices.length || Number(s.currentPair) > 3)) return fail();
      if (s.phase === 'complete' && s.choices.length !== 4) return fail();
    }
  } else {
    if (!(value.elo === null || Number.isSafeInteger(value.elo)) || !Array.isArray(value.events)) return fail();
    for (const e of value.events) {
      if (!record(e) || typeof e.id !== 'string' || typeof e.title !== 'string' || !count(e.entrants) || !count(e.capacity) || !(e.prizePool === null || amount(e.prizePool)) || !(e.rewardDescription === null || typeof e.rewardDescription === 'string') || !['open','waiting','active','complete','cancelled'].includes(String(e.status)) || !amount(e.entryFee) || !quote(e.quote) || !iso(e.startsAt) || !iso(e.closesAt) || !Array.isArray(e.ranking) || !Array.isArray(e.history)) return fail();
      if (e.entry !== null && (!record(e.entry) || typeof e.entry.id !== 'string' || !['pending','locked','failed'].includes(String(e.entry.selectionStatus)) || (e.entry.image !== null && !vision(e.entry.image)) || (record(e.entry) && e.entry.selectionStatus === 'locked' && !vision(e.entry.image)))) return fail();
      const m = e.match;
      if (m !== null && (!record(m) || typeof m.id !== 'string' || !['waiting','intro','live','closed','tally','judging','result','next'].includes(String(m.phase)) || !vision(m.left) || !vision(m.right) || !Number.isSafeInteger(m.leftVotes) || Number(m.leftVotes)<0 || !Number.isSafeInteger(m.rightVotes) || Number(m.rightVotes)<0 || !iso(m.endsAt) || !iso(m.startsAt) || !(m.nextAt === null || iso(m.nextAt)) || typeof m.finalTally !== 'boolean' || ![null,'left','right'].includes(m.vote as string|null) || !(m.nextPair === null || record(m.nextPair) && vision(m.nextPair.left) && vision(m.nextPair.right)) || typeof m.canVote !== 'boolean' || !['locked','changeable'].includes(String(m.votePolicy)) || ![null,'left','right','tie'].includes(m.winner as string|null))) return fail();
      if (!e.ranking.every(r => record(r) && count(r.rank) && Number(r.rank)>0 && typeof r.creatorId === 'string' && (r.score === null || typeof r.score === 'string') && typeof r.creator === 'string' && vision(r.image)) || !e.history.every(h => record(h) && typeof h.id === 'string' && count(h.leftVotes) && count(h.rightVotes) && vision(h.left) && vision(h.right) && ['left','right','tie'].includes(String(h.winner)))) return fail();
      if (e.result !== null) {
        const r=e.result;
        if (!record(r) || !(r.placement === null || count(r.placement) && Number(r.placement)>0) || !record(r.elo) || !record(r.credits) || !['pending','settled'].includes(String(r.elo.status)) || !['pending','settled'].includes(String(r.credits.status)) || !Number.isFinite(r.elo.before) || (r.elo.status==='settled'&&!Number.isFinite(r.elo.after)) || !amount(r.credits.beforeEntry) || !amount(r.credits.entry) || (r.credits.status==='settled'&&(!amount(r.credits.award)||!amount(r.credits.after)||typeof r.credits.net!=='string'||!/^[-]?\d{1,30}$/.test(r.credits.net)))) return fail();
      }
    }
  }
  return value as unknown as Snapshot;
}
export function numberLabel(value: string | number | null | undefined) { try { return value == null ? 'Pending' : BigInt(value).toLocaleString(); } catch { return 'Unavailable'; } }
export function secondsUntil(date: string | null | undefined, now: number) { return date ? Math.max(0, Math.ceil((Date.parse(date) - now) / 1000)) : 0; }
export function clockLabel(seconds: number) { return `${Math.floor(seconds / 60).toString().padStart(2,'0')}:${(seconds % 60).toString().padStart(2,'0')}`; }
