/**
 * DreamBees Rooms - Client Navigation Dispatcher & Sound Micro-Feedback
 */

import { SoundFx } from '../components/soundFx';

export type NavigationRouter = {
  push: (url: string) => void;
  replace: (url: string) => void;
};

let activeRouter: NavigationRouter | null = null;

export function setNavigationRouter(router: NavigationRouter | null): void {
  activeRouter = router;
}

export function navigateTo(url: string, replace = false): void {
  if (typeof window === 'undefined') return;

  try {
    SoundFx.playPop();
  } catch {
    // Ignore audio contexts before user interaction
  }

  if (activeRouter) {
    if (replace) {
      activeRouter.replace(url);
    } else {
      activeRouter.push(url);
    }
  } else {
    if (replace) {
      window.location.replace(url);
    } else {
      window.location.assign(url);
    }
  }

  // Dispatch custom route change event so reactive components update immediately
  window.dispatchEvent(new CustomEvent('dreambees:route-change', { detail: { url } }));
}

/**
 * Updates search parameters in the URL without scrolling or losing state.
 */
export function updateSearchParam(key: string, value?: string | null, replace = true): void {
  if (typeof window === 'undefined') return;

  const url = new URL(window.location.href);
  if (value === undefined || value === null || value === '') {
    url.searchParams.delete(key);
  } else {
    url.searchParams.set(key, value);
  }

  const newUrl = url.pathname + (url.search ? url.search : '');
  if (activeRouter) {
    if (replace) {
      activeRouter.replace(newUrl);
    } else {
      activeRouter.push(newUrl);
    }
  } else {
    if (replace) {
      window.history.replaceState({}, '', newUrl);
    } else {
      window.history.pushState({}, '', newUrl);
    }
  }

  window.dispatchEvent(new CustomEvent('dreambees:route-change', { detail: { url: newUrl } }));
}

/**
 * Removes modal/inspection query params from the URL.
 */
export function closeModalFromUrl(): void {
  if (typeof window === 'undefined') return;

  const url = new URL(window.location.href);
  const hadModal = url.searchParams.has('modal') || url.searchParams.has('art');
  url.searchParams.delete('modal');
  url.searchParams.delete('art');
  url.searchParams.delete('roomId');

  const newUrl = url.pathname + (url.search ? url.search : '');
  if (hadModal) {
    if (activeRouter) {
      activeRouter.replace(newUrl);
    } else {
      window.history.replaceState({}, '', newUrl);
    }
    window.dispatchEvent(new CustomEvent('dreambees:route-change', { detail: { url: newUrl } }));
  }
}
