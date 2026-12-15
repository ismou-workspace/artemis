import { assistantMessage } from '@ismou-workspace/contracts';
import { type RefObject, useEffect } from 'react';

/**
 * The embed, drawn in its dock's transparent frame: says `ready` to the framing page once it draws
 * `element` (signed out too: the dock shows its frame only once told). The frame covers the window
 * while open, so there is no size to tell. Outside a frame, nothing happens.
 */
export function useEmbedFrame(element: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    if (window.parent === window || !element.current) return;
    // Says nothing of the person: any page framing the embed may hear it.
    window.parent.postMessage(assistantMessage({ type: 'ready' }), '*');
  }, [element]);
}
