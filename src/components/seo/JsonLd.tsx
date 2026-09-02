import React from 'react';

/**
 * Server-rendered JSON-LD structured data injector for search engines.
 */
export function JsonLd({ data }: { data: Record<string, any> }) {
  if (!data) return null;

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(data),
      }}
    />
  );
}
