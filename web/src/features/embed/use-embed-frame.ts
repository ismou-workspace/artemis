import {
  ASSISTANT_LIMITS,
  type AssistantEmbedMessage,
  assistantMessage,
} from '@ismou-workspace/contracts';
import { type RefObject, useEffect } from 'react';

/**
 * The embed, drawn in its dock's transparent frame: says `ready` to the framing page once it
 * draws `element` (signed out too: the dock shows its frame only once told), then its height on
 * each change, so the frame is as tall as what it shows. The bridge says `ready` again once it
 * listens, and the page answers `hello` each time. Outside a frame, nothing happens.
 */
export function useEmbedFrame(element: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const drawn = element.current;
    if (window.parent === window || !drawn) return;
    // Neither says anything of the person: any page framing the embed may hear them.
    const post = (message: AssistantEmbedMessage) => window.parent.postMessage(message, '*');
    let height = -1;
    const sayHeight = () => {
      const next = Math.min(
        Math.ceil(drawn.getBoundingClientRect().height),
        ASSISTANT_LIMITS.frameHeight,
      );
      if (next === height) return;
      height = next;
      post(assistantMessage({ type: 'size', height }));
    };
    post(assistantMessage({ type: 'ready' }));
    sayHeight();
    const observer = new ResizeObserver(sayHeight);
    observer.observe(drawn);
    return () => observer.disconnect();
  }, [element]);
}
