import { NextResponse } from 'next/server';
import { ROOMS } from '../../data/roomsData';
import { PRODUCTION_DOMAIN } from '../../services/taxonomyService';

export async function GET() {
  const allArtworks = ROOMS.flatMap(r => 
    (r.artworks || []).map(a => ({ ...a, roomTitle: r.title }))
  );

  const rssItems = allArtworks.slice(0, 30).map(art => {
    const imageUrl = art.image.startsWith('http') ? art.image : `${PRODUCTION_DOMAIN}${art.image}`;
    const permalink = `${PRODUCTION_DOMAIN}/art/${art.id}`;
    const author = art.author?.name || 'Creator';
    const escapedPrompt = (art.prompt || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    return `
    <item>
      <title>Artwork #${art.id}: ${escapedPrompt.slice(0, 60)}...</title>
      <link>${permalink}</link>
      <guid isPermaLink="true">${permalink}</guid>
      <description>Prompt: "${escapedPrompt}" by ${author} in ${art.roomTitle}</description>
      <author>${art.author?.tag || 'anon'}@dreambeesai.com (${author})</author>
      <pubDate>Wed, 02 Sep 2026 00:00:00 GMT</pubDate>
      <enclosure url="${imageUrl}" type="image/jpeg" length="0"/>
    </item>`;
  }).join('\n');

  const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>DreamBees Rooms — Latent Style Substrate</title>
    <link>${PRODUCTION_DOMAIN}</link>
    <description>Collaborative AI style rooms, live esports battle royale tournaments, and pump.fun token derivatives exchange.</description>
    <language>en-us</language>
    <lastBuildDate>Wed, 02 Sep 2026 00:00:00 GMT</lastBuildDate>
    <atom:link href="${PRODUCTION_DOMAIN}/feed.xml" rel="self" type="application/rss+xml"/>
    ${rssItems}
  </channel>
</rss>`;

  return new NextResponse(rss, {
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=3600',
    },
  });
}
