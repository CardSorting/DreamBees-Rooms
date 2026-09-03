import { redirect } from 'next/navigation';
import { TaxonomyService } from '../../../../services/taxonomyService';

export async function generateStaticParams() {
  return TaxonomyService.PREDICTION_ROOM_IDS.map((roomId) => ({ roomId }));
}

export default async function SportsbookRoomRedirect({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  redirect(`/predictions/room/${roomId}`);
}
