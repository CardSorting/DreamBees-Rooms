import Link from 'next/link';
import { notFound } from 'next/navigation';
export const metadata={title:'Local game previews',robots:{index:false,follow:false}};
export default function Page(){if(process.env.NODE_ENV!=='development')notFound();return <main className="studio-workspace"><h1>Play the local previews</h1><p>These independent fixtures use sample art and balances. They never call a provider, cast a real vote, or change an account.</p><div className="studio-actions"><Link className="play-button" href="/dream-hive?preview=1">Enter Dream Hive</Link><Link className="play-button" href="/tournament?preview=1">Watch Battle Royale</Link></div><p>The scenario controls let you inspect recovery, losses, ties and pending settlement.</p></main>}
