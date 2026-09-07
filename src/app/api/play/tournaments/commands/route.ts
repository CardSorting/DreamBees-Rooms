import { gameCommand } from '@/lib/play/server';
export async function POST(request:Request){return gameCommand(request,'tournament')}
