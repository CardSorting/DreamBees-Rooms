import { ProfileView } from '@/components/ProfileView';
export const metadata = { title: 'Creator studio', robots: { index: false } };
export default async function Page({params}:{params:Promise<{handle:string}>}) {
 const {handle}=await params; return <ProfileView handle={handle}/>;
}
