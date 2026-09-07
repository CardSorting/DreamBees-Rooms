import { gameRead } from '@/lib/play/server';
export const dynamic='force-dynamic';
export async function GET(){return gameRead('tournament')}
