'use client';

import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';

type Turnstile = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
};
declare global { interface Window { turnstile?: Turnstile } }

export function Captcha({ onToken, reset }: { onToken: (token: string) => void; reset: number }) {
  const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const container = useRef<HTMLDivElement>(null);
  const callback = useRef(onToken);
  callback.current = onToken;
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!sitekey || !ready || !container.current || !window.turnstile) return;
    callback.current('');
    const id = window.turnstile.render(container.current, {
      sitekey, action: 'login', theme: 'dark', size: 'flexible',
      callback: (token: string) => { setFailed(false); callback.current(token); },
      'expired-callback': () => callback.current(''),
      'error-callback': () => { callback.current(''); setFailed(true); },
    });
    return () => { window.turnstile?.remove(id); callback.current(''); };
  }, [ready, reset, sitekey]);
  if (!sitekey) return null;
  return <>
    <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
      onReady={() => setReady(true)} onError={() => setFailed(true)} />
    <div ref={container} />
    {failed && <p role="alert">Verification couldn’t load. Check your connection and reload this page.</p>}
  </>;
}
