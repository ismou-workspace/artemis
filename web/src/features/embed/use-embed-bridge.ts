import { useLauncher } from '@ismou-workspace/app-react';
import type { PageActionResult } from '@ismou-workspace/artemis-contracts';
import {
  type AssistantEmbedMessage,
  type AssistantHost,
  type AssistantValueSchema,
  assistantMessage,
  embedTrustsHello,
  type PageContext,
  parseHostMessage,
} from '@ismou-workspace/contracts';
import { ASSISTANT_DOCK_SHORTCUT, isModShortcut } from '@ismou-workspace/ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { z } from 'zod';

/** The page framing the embed, once its `hello` is trusted: the app, and what the page shows. */
export interface EmbedHost {
  host: AssistantHost;
  /** What the page shows: its title alone until it says more. */
  context: PageContext;
}

interface Trusted {
  window: MessageEventSource;
  origin: string;
}

type ActionInput = z.output<typeof AssistantValueSchema>;

/** An action of the page, asked for, until the page says how it went. */
interface PendingAction {
  resolve: (result: PageActionResult) => void;
}

/**
 * The embed's side of the assistant bridge (see the SDK's `docs/architecture/assistant.md`): says
 * `ready` to its parent, trusts the first `hello` from its parent window and from an app of the
 * launcher naming itself, then takes that page's context, runs its actions, and gives the focus
 * back to it (Escape, or the assistant's shortcut). Outside a frame, nothing happens.
 */
export function useEmbedBridge() {
  const entries = useLauncher().data?.entries;
  const [host, setHost] = useState<EmbedHost>();
  const [focusRequest, setFocusRequest] = useState(0);
  const trusted = useRef<Trusted>(undefined);
  const pending = useRef(new Map<string, PendingAction>());
  const framed = window.parent !== window;

  const post = useCallback((message: AssistantEmbedMessage, origin = trusted.current?.origin) => {
    if (origin) window.parent.postMessage(message, origin);
  }, []);

  useEffect(() => {
    if (!framed || !entries) return;
    const listen = (event: MessageEvent) => {
      const message = parseHostMessage(event.data);
      if (!message) return;
      const known = trusted.current;
      if (message.type === 'hello') {
        if (known) return;
        const trusts = embedTrustsHello({
          fromParent: event.source === window.parent,
          origin: event.origin,
          host: message.host,
          entries,
        });
        if (!trusts || !event.source) return;
        trusted.current = { window: event.source, origin: event.origin };
        setHost({
          host: message.host,
          context: { title: message.title, entities: [], actions: [] },
        });
        return;
      }
      if (!known || event.source !== known.window || event.origin !== known.origin) return;
      switch (message.type) {
        case 'context':
          setHost((current) => current && { ...current, context: message.context });
          break;
        case 'focus':
          setFocusRequest((count) => count + 1);
          break;
        case 'action-result': {
          const action = pending.current.get(message.callId);
          pending.current.delete(message.callId);
          action?.resolve(
            message.ok ? { ok: true, output: message.output } : { ok: false, error: message.error },
          );
          break;
        }
      }
    };
    window.addEventListener('message', listen);
    // Loaded: the page answers `hello` if it frames it, to this origin only.
    window.parent.postMessage(assistantMessage({ type: 'ready' }), '*');
    return () => window.removeEventListener('message', listen);
  }, [framed, entries]);

  // Escape (unless something of the embed took it: an answer closing), or the assistant's
  // shortcut, gives the focus back to the page.
  useEffect(() => {
    if (!framed) return;
    const press = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        post(assistantMessage({ type: 'close' }));
      } else if (isModShortcut(event, ASSISTANT_DOCK_SHORTCUT)) {
        event.preventDefault();
        post(assistantMessage({ type: 'close' }));
      }
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [framed, post]);

  /** Asks the page to run one of its actions: what came of it. */
  const runAction = useCallback(
    (action: string, input: ActionInput): Promise<PageActionResult> => {
      if (!trusted.current) {
        return Promise.resolve({ ok: false, error: 'The page is not connected any more.' });
      }
      const callId = crypto.randomUUID();
      return new Promise<PageActionResult>((resolve) => {
        pending.current.set(callId, { resolve });
        post(assistantMessage({ type: 'run-action', callId, action, input }));
      });
    },
    [post],
  );

  return {
    /** The page framing the embed, once trusted. */
    host,
    runAction,
    /** Counts up each time the page asks for the assistant: the composer takes the focus. */
    focusRequest,
  };
}
