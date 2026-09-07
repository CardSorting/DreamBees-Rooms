/** Development-only fixture service. Never imported by the live transport; no real account or ledger mutations. */
import { parseSnapshot, type Snapshot, type HiveSnapshot, type BattleSnapshot, type Command, type CommandReply, type Vision, type HoneyComb } from './contracts';
const files = ['moth.webp','stair.webp','lotus.webp','pear.webp','orchid.webp','whale.webp','portal.webp','chair.webp'];
const titles = ['The sleeping observatory','A stair to the moon','Petals of light','A garden under glass','The impossible orchid','A quieter kind of giant','Where the garden ends','A room inside the rain'];
export const previewVisions: Vision[] = files.map((f,i)=>({id:`vision-${i}`,url:`/art/hive/${f}`,title:titles[i],creator:['Mira Vale','Noor Kato','Sol Rivera','Ivo Moss'][i%4],creatorId:`creator-${i%4}`}));
type Stored = { snapshot: Snapshot; began: number; transition: number; responses: Record<string,CommandReply>; fault: string };
const memory = new Map<string,Stored>();
const iso=(n:number)=>new Date(n).toISOString();
function seed(kind:Snapshot['kind']):Stored {
 const now=Date.now(), quote={id:'preview-quote',amount:kind==='hive'?'40':'50',balanceAfter:kind==='hive'?'80':'1370',expiresAt:iso(now+3600000),eligible:true};
 const common={version:1,serverNow:iso(now),viewer:{id:'preview-mira',name:'Mira Vale',handle:'miravale'},wallet:{credits:kind==='hive'?'120':'1420',honey:'180'}};
 const snapshot:Snapshot=kind==='hive'?{...common,kind,quote,styles:[{id:'surrealism',name:'Surrealism',description:'The impossible, almost real.',image:'/art/hive/moth.webp'},{id:'ink',name:'Ink',description:'A world in a few marks.',image:'/art/hive/ink.webp'},{id:'clay',name:'Clay',description:'Soft forms. Tangible dreams.',image:'/art/hive/clay.webp'},{id:'woodblock',name:'Woodblock',description:'A different rhythm.',image:'/art/hive/print.webp'}],session:null,collection:[],capabilities:{entry:true,recovery:true}}:{...common,kind,elo:1240,capabilities:{entry:true,voting:true},events:[{id:'night-orchard',title:'Night Orchard',status:'open',entrants:15,capacity:16,entryFee:'50',startsAt:iso(now+180000),closesAt:iso(now+150000),prizePool:'1000',rewardDescription:'600 / 300 / 100 Credits to the top three',quote,entry:null,match:null,ranking:[],history:[],result:null}]};
 return {snapshot,began:0,transition:0,responses:{},fault:''};
}
function load(kind:Snapshot['kind']) { const key=`dreambees:preview:v1:${kind}`;if(!memory.has(key)){try{const raw=localStorage.getItem(key);const saved=raw?JSON.parse(raw) as Stored:null;if(saved){parseSnapshot(saved.snapshot,kind);memory.set(key,saved)}else memory.set(key,seed(kind))}catch{memory.set(key,seed(kind))}}return memory.get(key)!; }
function save(s:Stored){try{localStorage.setItem(`dreambees:preview:v1:${s.snapshot.kind}`,JSON.stringify(s))}catch{/* Preview still operates in memory. */}}
function update(s:Stored){s.snapshot.version++;s.snapshot.serverNow=iso(Date.now());save(s)}
function hiveTick(s:Stored){const h=s.snapshot as HiveSnapshot,g=h.session;if(!g)return;
 if(g.phase==='generating'&&s.began){const count=s.fault==='partial'?6:Math.min(8,Math.floor((Date.now()-s.began)/450));if(g.images.length!==count){g.images=previewVisions.slice(0,count);update(s)}if(count===8){g.phase='reveal';g.pairs=[[0,1],[2,3],[4,5],[6,7]].map(p=>p.map(i=>previewVisions[i].id) as [string,string]);update(s)}else if(s.fault==='partial'&&Date.now()-s.began>3200){g.phase='generation_failed';g.recoverable=true;update(s)}}
 const comb=h.collection.find(c=>c.id===g.combId);if(comb&&comb.reward.status==='pending'&&s.fault!=='reward_pending'&&Date.now()-s.transition>1800){comb.reward={status:'settled',amount:'25',balanceAfter:String(BigInt(h.wallet.honey)+25n)};h.wallet.honey=comb.reward.balanceAfter!;update(s)}
}
function battleTick(s:Stored){const b=s.snapshot as BattleSnapshot,e=b.events[0];if(!e.entry||!s.began)return;const t=(Date.now()-s.began)/1000;
 if(e.entry.selectionStatus==='pending'&&t>=.8){e.entry={...e.entry,image:previewVisions[0],selectionStatus:s.fault==='selection_failed'?'failed':'locked'};update(s)}
 if(e.entry.selectionStatus!=='locked')return;
 const cycle=32,round=Math.floor(Math.max(0,t-5)/cycle),local=Math.max(0,t-5)%cycle;
 if(t<5){e.status='waiting';return}
 if(round>=2){if(e.status!=='complete'){e.status='complete';e.match=null;if(!e.history.length)e.history=[0,2].map((i,j)=>({id:`match-${j}`,left:previewVisions[i],right:previewVisions[i+1],winner:s.fault==='defeat'&&j===0?'right':'left',leftVotes:1284,rightVotes:1193}));e.ranking=(s.fault==='defeat'?[1,2,3]:[0,1,2]).map((i,rank)=>({rank:rank+1,creatorId:i===0?'preview-mira':`creator-${i}`,creator:previewVisions[i].creator!,image:previewVisions[i],score:null}));e.result={placement:s.fault==='defeat'?7:1,elo:{status:'settled',before:1240,after:s.fault==='defeat'?1225:1275},credits:{status:'pending',beforeEntry:'1420',entry:'50',award:null,net:null,after:null}};s.transition=Date.now();update(s)}if(e.result?.credits.status==='pending'&&s.fault!=='reward_pending'&&Date.now()-s.transition>1700){const won=s.fault!=='defeat';e.result.credits={status:'settled',beforeEntry:'1420',entry:'50',award:won?'600':'0',net:won?'550':'-50',after:won?'1970':'1370'};b.wallet.credits=e.result.credits.after!;b.elo=e.result.elo.after;update(s)}return}
 const phase=local<3?'intro':local<19?'live':local<20?'closed':local<22?'tally':local<24?'judging':local<27?'result':'next';const index=round===0?0:2,mid=`match-${round}`;const old=e.match;const start=s.began+5000+round*cycle*1000;
 const leftVotes=phase==='intro'?0:Math.min(1284,214+Math.floor(Math.max(0,local-3)*67));const rightVotes=phase==='intro'?0:Math.min(1193,198+Math.floor(Math.max(0,local-3)*63));
 const winner=s.fault==='tie'?'tie':s.fault==='defeat'&&round===0?'right':'left';
 e.status='active';e.match={id:mid,phase,left:previewVisions[index],right:previewVisions[index+1],leftVotes,rightVotes,startsAt:iso(start+3000),endsAt:iso(start+19000),nextAt:iso(start+cycle*1000),vote:old?.id===mid?old.vote:null,canVote:phase==='live'&&round>0&&(!old||old.id!==mid||old.vote===null),votePolicy:'locked',winner:['result','next'].includes(phase)?winner:null,finalTally:['tally','judging','result','next'].includes(phase),nextPair:round===0?{left:previewVisions[2],right:previewVisions[3]}:null};
 if(phase==='result'&&!e.history.some(h=>h.id===mid))e.history.push({id:mid,left:e.match.left,right:e.match.right,winner,leftVotes,rightVotes});
 if(JSON.stringify(old)!==JSON.stringify(e.match))update(s);
}
export async function readPreview(kind:Snapshot['kind']):Promise<Snapshot>{if(process.env.NODE_ENV!=='development')throw new Error('Preview is not enabled.');const s=load(kind);if(s.fault==='offline')throw new Error('Preview connection interrupted.');if(kind==='hive')hiveTick(s);else battleTick(s);s.snapshot.serverNow=iso(Date.now());return structuredClone(s.snapshot)}
export async function commandPreview(kind:Snapshot['kind'],c:Command):Promise<CommandReply>{if(process.env.NODE_ENV!=='development')throw new Error('Preview is not enabled.');const s=load(kind);if(s.responses[c.id])return structuredClone(s.responses[c.id]);if(s.fault==='offline')throw new Error('Preview connection interrupted.');if(s.fault==='payment_failed'&&c.type==='enter')throw Object.assign(new Error('Entry was rejected. No preview credits were spent.'),{definitive:true});
 const h=s.snapshot;const reject=(message:string)=>{throw Object.assign(new Error(message),{definitive:true})};
 if(c.expectedVersion!==h.version)return reject('This visit changed. Refresh and try again.');
 if(h.kind==='hive'){
  if(c.type==='enter'){
   if(h.session&&h.session.phase!=='complete')return reject('Resume the existing visit.');if(!h.quote?.eligible||c.quoteId!==h.quote.id||BigInt(h.wallet.credits)<40n)return reject('Not enough preview Credits.');
   h.wallet.credits=String(BigInt(h.wallet.credits)-40n);h.session={id:crypto.randomUUID(),phase:'mode',mode:null,styleId:null,images:[],pairs:[],choices:[],currentPair:0,entryAmount:'40',title:'After the rain',combId:null,recoverable:false};h.quote={...h.quote,id:crypto.randomUUID(),balanceAfter:String(BigInt(h.wallet.credits)>=40n?BigInt(h.wallet.credits)-40n:0n),eligible:BigInt(h.wallet.credits)>=40n};
  }else{const g=h.session;if(!g||g.id!==c.sessionId)return reject('Visit not found.');if(c.type==='dream'){if(g.phase!=='mode'||!c.mode)return reject('Dream already started.');if(c.mode==='style'&&!h.styles.some(x=>x.id===c.styleId))return reject('Choose a style.');g.mode=c.mode;g.styleId=c.styleId||null;g.title=c.mode==='chaos'?'An unnamed elsewhere':'After the rain';g.phase='generating';s.began=Date.now();}
   if(c.type==='begin_choices'){if(g.phase!=='reveal')return reject('The dream is not ready.');g.phase='choosing'}
   if(c.type==='choose'){if(g.phase!=='choosing'||c.pairIndex!==g.currentPair||!c.imageId||!g.pairs[g.currentPair].includes(c.imageId))return reject('This pair is no longer open.');g.choices.push({pairIndex:g.currentPair,imageId:c.imageId});g.currentPair++;if(g.currentPair===4){g.phase='complete';g.combId=crypto.randomUUID();const comb:HoneyComb={id:g.combId,sessionId:g.id,title:g.title,mode:g.mode!,styleName:h.styles.find(x=>x.id===g.styleId)?.name||null,createdAt:iso(Date.now()),images:g.choices.map(x=>g.images.find(i=>i.id===x.imageId)!),reward:{status:'pending',amount:null,balanceAfter:null}};h.collection.unshift(comb);s.transition=Date.now()}}
   if(c.type==='recover'){if(g.phase!=='generation_failed')return reject('This visit needs reconciliation.');s.fault='';g.phase='generating';s.began=Date.now()-3000}
  }
 }else{const e=h.events.find(x=>x.id===c.eventId);if(!e)return reject('Event unavailable.');if(c.type==='enter'){if(e.entry)return reject('Already entered.');if(!e.quote?.eligible||e.quote.id!==c.quoteId||BigInt(h.wallet.credits)<50n)return reject('Entry unavailable.');h.wallet.credits=String(BigInt(h.wallet.credits)-50n);e.entry={id:crypto.randomUUID(),image:null,selectionStatus:'pending'};e.entrants++;s.began=Date.now()}
 if(c.type==='vote'){const m=e.match;if(!m||m.id!==c.matchId||!m.canVote||Date.now()>=Date.parse(m.endsAt)||!c.side)return reject('Voting closed.');if(s.fault==='vote_failed')return reject('Your vote was not accepted. Try again.');m.vote=c.side;m.canVote=false}
 if(c.type==='recover'){if(!e.entry||e.entry.selectionStatus!=='failed')return reject('No selection to recover.');e.entry.selectionStatus='locked';e.entry.image=previewVisions[0];s.fault='';s.began=Date.now()-1000}
 }
 update(s);const reply:CommandReply={requestId:c.id,status:'accepted',snapshot:structuredClone(h)};s.responses[c.id]=reply;save(s);return reply;
}
export function setPreviewScenario(kind:Snapshot['kind'],scenario:string){const s=load(kind);if(scenario==='reset'){memory.delete(`dreambees:preview:v1:${kind}`);try{localStorage.removeItem(`dreambees:preview:v1:${kind}`)}catch{}return}s.fault=scenario==='normal'?'':scenario;
 if(scenario==='insufficient'){s.snapshot.wallet.credits='25';if(s.snapshot.kind==='hive'&&s.snapshot.quote)s.snapshot.quote={...s.snapshot.quote,eligible:false,reason:'insufficient_credits'};if(s.snapshot.kind==='tournament'&&s.snapshot.events[0].quote)s.snapshot.events[0].quote={...s.snapshot.events[0].quote!,eligible:false,reason:'insufficient_credits'}}
 if(scenario==='no_artwork'&&s.snapshot.kind==='tournament'&&s.snapshot.events[0].quote)s.snapshot.events[0].quote={...s.snapshot.events[0].quote!,eligible:false,reason:'no_artwork'};
 if(scenario==='finish'&&s.snapshot.kind==='tournament'){s.began=Date.now()-72000;s.snapshot.events[0].entry||={id:'preview-entry',image:previewVisions[0],selectionStatus:'locked'};s.fault=''}
 if(scenario==='late_join'&&s.snapshot.kind==='tournament'){s.began=Date.now()-47000;s.snapshot.events[0].entry={id:'preview-entry',image:previewVisions[0],selectionStatus:'locked'}}
 update(s);
}
