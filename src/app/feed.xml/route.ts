import { publicStudio } from '@/lib/studio/public';
import { PRODUCTION_DOMAIN } from '@/lib/site';
const escape=(s:string)=>s.replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c]!));
export async function GET(){
 const {data,error}=await publicStudio().from('studio_artworks').select('id,prompt,created_at').order('created_at',{ascending:false}).limit(30);
 if(error)return new Response('Feed unavailable',{status:503});
 const items=(data||[]).map(a=>`<item><title>${escape(a.prompt.slice(0,80))}</title><link>${PRODUCTION_DOMAIN}/art/${a.id}</link><guid>${PRODUCTION_DOMAIN}/art/${a.id}</guid><description>${escape(a.prompt)}</description><pubDate>${new Date(a.created_at).toUTCString()}</pubDate></item>`).join('');
 return new Response(`<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>DreamBees Rooms</title><link>${PRODUCTION_DOMAIN}</link><description>Community artwork</description>${items}</channel></rss>`,{headers:{'Content-Type':'application/rss+xml; charset=utf-8','Cache-Control':'public, max-age=60'}});
}
