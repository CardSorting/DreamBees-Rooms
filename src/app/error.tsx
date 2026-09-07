"use client";
import Link from 'next/link';
export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <main className="studio-workspace"><h1>This page couldn’t load</h1><p>Please try again. If the problem continues, return to your rooms.</p><div className="studio-actions"><button onClick={reset}>Try again</button><Link href="/rooms/mainstream">Browse rooms</Link></div></main>;
}
