import { useSyncExternalStore } from 'react';

function subscribe(notify: () => void) {
  window.addEventListener('popstate', notify);
  return () => window.removeEventListener('popstate', notify);
}
function snapshot(): string | null {
  return typeof history.state?.picforgeImage === 'string' ? history.state.picforgeImage : null;
}

export function showImage(id: string) {
  // Stepping through the batch replaces the detail entry; Back always returns to the grid.
  history[snapshot() ? 'replaceState' : 'pushState']({ ...history.state, picforgeImage: id }, '');
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export function forgetImage() {
  history.replaceState({ ...history.state, picforgeImage: null }, '');
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export function useImageNavigation(active: boolean) {
  const id = useSyncExternalStore(subscribe, snapshot);
  return active ? id : null;
}
