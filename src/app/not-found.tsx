import Link from 'next/link';
export default function NotFound() {
  return <main className="studio-workspace"><p>404</p><h1>Page not found</h1><p>This page may have moved, or the link may be incorrect.</p><Link href="/rooms/mainstream">Browse rooms</Link></main>;
}
