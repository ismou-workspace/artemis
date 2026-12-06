import {
  type AssistantPart,
  TURN_EVENT_NAME,
  TurnEventSchema,
} from '@ismou-workspace/artemis-contracts';
import { useEffect, useState } from 'react';
import { turnEventsUrl } from '../../api/conversations.api';
import { useRefreshConversation } from '../conversations/use-conversations';
import { applyTurnEvent } from './turn-parts';

/**
 * The answer being written in the conversation, as it is written: its parts so far while
 * `running`, `undefined` otherwise. The stream starts from the answer's first event (a page
 * opened late catches up), and again from the first after a reconnection. Once the answer ends,
 * the conversation is read again: it holds the answer whole.
 */
export function useTurnEvents(
  conversationId: string | undefined,
  running: boolean,
): readonly AssistantPart[] | undefined {
  const refresh = useRefreshConversation();
  const [parts, setParts] = useState<readonly AssistantPart[]>();

  useEffect(() => {
    if (!running || conversationId === undefined) return;
    const source = new EventSource(turnEventsUrl(conversationId));
    // Every connection replays the answer from its start.
    source.addEventListener('open', () => setParts([]));
    source.addEventListener(TURN_EVENT_NAME, (message) => {
      const event = TurnEventSchema.safeParse(JSON.parse(message.data));
      if (!event.success) return;
      if (event.data.type === 'title') {
        void refresh();
      } else if (event.data.type === 'end') {
        source.close();
        void refresh(conversationId);
      } else {
        const applied = event.data;
        setParts((current) => applyTurnEvent(current ?? [], applied));
      }
    });
    source.addEventListener('error', () => {
      // No answer is being written any more (it ended in between): read what it wrote.
      if (source.readyState === EventSource.CLOSED) void refresh(conversationId);
    });
    return () => {
      source.close();
      setParts(undefined);
    };
  }, [conversationId, running, refresh]);

  return running ? parts : undefined;
}
