import { AccountPanel } from '@/components/auth/AccountPanel';

export const metadata = {
  title: 'Your account',
  robots: { index: false, follow: false },
};

export default function ProfilePage() {
  return <AccountPanel />;
}
