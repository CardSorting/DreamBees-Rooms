import { notFound } from 'next/navigation';
import { solanaPreviewEnabled } from '@/lib/solana-release';
import { AccountWallet } from '@/components/AccountWallet';
export const metadata = { title: 'Wallet', robots: { index: false } };
export default function Page() { if (!solanaPreviewEnabled) notFound(); return <AccountWallet />; }
