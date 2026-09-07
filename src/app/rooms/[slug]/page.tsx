import { RoomView } from '@/components/RoomView';
export const metadata = { title: 'Studio room', robots: { index: false } };
export default async function Page({params}:{params:Promise<{slug:string}>}) {
 const {slug}=await params; return <RoomView slug={slug}/>;
}
