import { redirect } from 'next/navigation';

export async function generateStaticParams() {
  return [
    { roomId: 'silo-you', matchId: 'qf-1' },
    { roomId: 'silo-elena', matchId: 'qf-2' },
    { roomId: 'silo-ren', matchId: 'qf-3' },
    { roomId: 'silo-kai', matchId: 'qf-4' },
    { roomId: 'mainstream', matchId: 'sf-1' },
    { roomId: 'silo-mira', matchId: 'sf-2' },
    { roomId: 'mainstream', matchId: 'gf-1' },
  ];
}

export default async function SportsbookRoomMatchRedirect({ params }: { params: Promise<{ roomId: string; matchId: string }> }) {
  const { roomId, matchId } = await params;
  redirect(`/predictions/room/${roomId}/match/${matchId}`);
}
