import { redirect } from 'next/navigation';
import { TaxonomyService } from '../../../../services/taxonomyService';

export async function generateStaticParams() {
  return TaxonomyService.PREDICTION_MATCH_IDS.map((matchId) => ({ matchId }));
}

export default async function SportsbookMatchRedirect({ params }: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await params;
  redirect(`/predictions/match/${matchId}`);
}
