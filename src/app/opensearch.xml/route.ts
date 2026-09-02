import { NextResponse } from 'next/server';
import { PRODUCTION_DOMAIN } from '../../services/taxonomyService';

export async function GET() {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<OpenSearchDescription xmlns="http://a9.com/-/spec/opensearch/1.1/">
  <ShortName>DreamBees</ShortName>
  <Description>Search DreamBees style rooms, prompt tournaments, and latent artworks</Description>
  <InputEncoding>UTF-8</InputEncoding>
  <Image width="16" height="16" type="image/x-icon">${PRODUCTION_DOMAIN}/favicon.ico</Image>
  <Url type="text/html" template="${PRODUCTION_DOMAIN}/rooms/mainstream?q={searchTerms}"/>
  <Url type="application/opensearchdescription+xml" rel="self" template="${PRODUCTION_DOMAIN}/opensearch.xml"/>
</OpenSearchDescription>`;

  return new NextResponse(xml, {
    headers: {
      'Content-Type': 'application/opensearchdescription+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=86400, s-maxage=86400',
    },
  });
}
