import { readBoundedJson } from './bounded-json.ts';
import { parseWalletSummary } from './wallet-contract.ts';
import type { WalletSummary } from './money.ts';

export type WalletState = { status: 'loading' | 'guest' | 'error'; wallet: null } | { status: 'ready'; wallet: WalletSummary };

// Identity events invalidate requests immediately, before the next React effect.
// Account IDs stay in this closure and never enter the financial DTO or URL.
export function observeWallet(input: {
  fetcher: typeof fetch;
  subscribe: (listener: (accountId: string | null) => void) => () => void;
  publish: (state: WalletState) => void;
}) {
  const { fetcher, subscribe, publish } = input;
  let generation = 0, stopped = false;
  let account: string | null | undefined;
  let controller: AbortController | undefined;
  function clear(status: 'loading' | 'guest') {
    generation++; controller?.abort();
    if (!stopped) publish({ status, wallet: null });
  }
  async function refresh() {
    if (stopped) return;
    if (account === null) { clear('guest'); return; }
    clear('loading');
    const current = generation;
    const request = controller = new AbortController();
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(15000)]);
    try {
      const response = await fetcher('/api/wallet', { cache: 'no-store', signal });
      if (stopped || current !== generation) { void response.body?.cancel().catch(() => {}); return; }
      if (!response.ok) {
        void response.body?.cancel().catch(() => {});
        publish({ status: response.status === 401 ? 'guest' : 'error', wallet: null });
        return;
      }
      const wallet = parseWalletSummary(await readBoundedJson(response, 131072, signal));
      if (!stopped && current === generation) publish({ status: 'ready', wallet });
    } catch {
      if (!stopped && current === generation) publish({ status: 'error', wallet: null });
    }
  }
  const unsubscribe = subscribe(next => {
    if (stopped || next === account) return;
    account = next;
    if (next === null) clear('guest'); else void refresh();
  });
  if (account === undefined) void refresh();
  return {
    refresh,
    conceal() { if (!stopped) clear('loading'); },
    stop() { stopped = true; generation++; controller?.abort(); unsubscribe(); },
  };
}
