import { useSyncExternalStore } from 'react';

/**
 * Whether Artemis is writing an answer, in the panel or anywhere: the button that opens the panel
 * and Artemis's entry in the sidebar think. A store of its own, read by those two only: the page
 * (and the frame) do not re-render each time an answer starts or ends.
 */
let busy = false;
const listeners = new Set<() => void>();

/** Reports it (the panel does, as its answer starts and ends). Same value, nothing to tell. */
export function setAssistantBusy(next: boolean): void {
  if (next === busy) return;
  busy = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Whether Artemis is writing an answer now. */
export function useAssistantBusy(): boolean {
  return useSyncExternalStore(subscribe, () => busy);
}
