import { StudioWorkspace } from '@/components/studio/StudioWorkspace';
export const metadata = { title: 'Artwork', robots: { index: false } };
export default async function Page({params}:{params:Promise<{id:string}>}) {
 const {id}=await params; return <StudioWorkspace artId={id}/>;
}
