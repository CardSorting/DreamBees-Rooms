import type { MetadataRoute } from 'next';
import { publicStudio } from '@/lib/studio/public';
import { PRODUCTION_DOMAIN } from '@/lib/site';
export const dynamic='force-dynamic';
export default async function sitemap():Promise<MetadataRoute.Sitemap>{
 const db=publicStudio();
 const [rooms,artworks]=await Promise.all([db.from('studio_rooms').select('slug,created_at').eq('visibility','public').limit(1000),db.from('studio_artworks').select('id,created_at').limit(1000)]);
 return [{url:PRODUCTION_DOMAIN},...['tournament'].map(p=>({url:`${PRODUCTION_DOMAIN}/${p}`})),...(rooms.data||[]).map(r=>({url:`${PRODUCTION_DOMAIN}/rooms/${r.slug}`,lastModified:r.created_at})),...(artworks.data||[]).map(a=>({url:`${PRODUCTION_DOMAIN}/art/${a.id}`,lastModified:a.created_at}))];
}
