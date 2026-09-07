'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { solanaPreviewEnabled } from '@/lib/solana-release';
import { PlayerProvider, usePlayer } from './PlayerContext';
import { CreditDisplay, CreatorIdentity, GameIcon } from './PlayUI';
import { generationLabel } from './client';
import './studio.css';
import './living-room.css';

function Navigation({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const player = usePlayer();
  const links = [
    ['/rooms/mainstream', 'Rooms', 'rooms'], ['/watchlist', 'Saved', 'saved'],
    ['/u/me', 'My studio', 'studio'], ['/tournament', 'Battle royale', 'battle'],
    ['/dream-hive', 'Dream Hive', 'bee'],
    ['/profile', 'Account', 'account'], ...(solanaPreviewEnabled ? [['/wallet', 'Wallet', 'credits']] : []),
  ];
  const active = player.jobs.find(g => g.status === 'running');
  return <div className={`studio-root living-room ${pathname.startsWith('/dream-hive') || pathname.startsWith('/tournament') ? 'immersive-game' : ''}`} data-design-direction="living-room">
    <a className="studio-skip" href="#workspace-content">Skip to content</a>
    <header className="living-navigation">
      <Link className="studio-brand" href="/rooms/mainstream"><span className="brand-mark"><GameIcon name="bee" size={28}/></span>DreamBees</Link>
      <nav aria-label="Main navigation">{links.map(([href, label, icon]) => <Link key={href} href={href} aria-current={pathname === href || (href === '/rooms/mainstream' && pathname.startsWith('/rooms/')) || (href === '/dream-hive' && pathname.startsWith('/dream-hive/')) ? 'page' : undefined}><GameIcon name={icon}/><span>{label}</span></Link>)}</nav>
      
    </header>
    <div className="studio-content" id="workspace-content" tabIndex={-1}>
      <div className="player-strip"><div className="player-tools"><Link href={player.user ? '/profile' : `/profile?returnTo=${encodeURIComponent(pathname)}`}><CreditDisplay/></Link><Link className="player-identity" href={player.user ? '/u/me' : `/profile?returnTo=${encodeURIComponent(pathname)}`}>{player.creator ? <CreatorIdentity creator={player.creator} small/> : <><GameIcon name="account"/><span>{player.status === 'loading' ? 'Checking account…' : player.status === 'error' ? 'Account unavailable' : player.user ? 'Set up creator' : 'Sign in'}</span></>}</Link></div></div>
      {(active || player.attempt) && !pathname.startsWith('/rooms/') && <div className="ongoing-creation" role="status"><GameIcon name="image"/><span>{player.submitting ? 'Submitting an image request.' : active ? generationLabel(active) : 'An image request needs review.'}</span><Link href="/u/me">Follow in My studio</Link></div>}
      {children}
    </div>
  </div>;
}
export function StudioNavigation({ children }: { children: React.ReactNode }) { return <PlayerProvider><Navigation>{children}</Navigation></PlayerProvider>; }
