import { gameReceipt } from '@/lib/play/server';
export const dynamic='force-dynamic';
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){return gameReceipt('tournament',(await params).id)}
