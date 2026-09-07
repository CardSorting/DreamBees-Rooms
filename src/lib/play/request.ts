import type { Command, Snapshot } from '../../components/play/contracts.ts';
export const uuid = (x: unknown): x is string => typeof x === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
/** Command-specific allowlists apply before any database call. The SQL boundary repeats this check. */
export function validateCommand(raw: unknown, kind: Snapshot['kind'], key: string | null): Command {
 if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('INVALID_COMMAND');
 const p=raw as Record<string,unknown>;
 if(!uuid(p.id)||p.id!==key||!Number.isSafeInteger(p.expectedVersion)||Number(p.expectedVersion)<0)throw new Error('INVALID_COMMAND');
 let fields:string[]=[];
 if(p.type==='enter')fields=kind==='hive'?['quoteId']:['quoteId','eventId'];
 else if(kind==='hive'&&p.type==='dream'){
  if(p.mode!=='style'&&p.mode!=='chaos')throw new Error('INVALID_COMMAND');
  fields=['sessionId','mode',...(p.mode==='style'?['styleId']:[])];
  if(p.mode==='style'&&(typeof p.styleId!=='string'||!p.styleId.length||p.styleId.length>80))throw new Error('INVALID_COMMAND');
 }else if(kind==='hive'&&p.type==='begin_choices')fields=['sessionId'];
 else if(kind==='hive'&&p.type==='choose'){
  fields=['sessionId','pairIndex','imageId'];if(!Number.isInteger(p.pairIndex)||Number(p.pairIndex)<0||Number(p.pairIndex)>3)throw new Error('INVALID_COMMAND');
 }else if(p.type==='recover')fields=kind==='hive'?['sessionId']:['eventId'];
 else if(kind==='tournament'&&p.type==='vote'){
  fields=['eventId','matchId','side'];if(p.side!=='left'&&p.side!=='right')throw new Error('INVALID_COMMAND');
 }else throw new Error('INVALID_COMMAND');
 if(Object.keys(p).some(f=>!['id','expectedVersion','type',...fields].includes(f))||fields.some(f=>!(f in p)))throw new Error('INVALID_COMMAND');
 for(const f of fields.filter(f=>f.endsWith('Id')&&f!=='styleId'))if(!uuid(p[f]))throw new Error('INVALID_COMMAND');
 return p as Command;
}
