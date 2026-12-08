import type { ArtemisUIMessagePart, PageActionResult } from '@ismou-workspace/artemis-contracts';
import type { AssistantValueSchema } from '@ismou-workspace/contracts';
import { useEffect, useRef } from 'react';
import type { z } from 'zod';
import { answerWait } from '../../api/conversations.api';
import { openWaitsOf } from './message-parts';

/** Runs an action of the page the dock is on: what came of it. */
export type PageActionRunner = (
  action: string,
  input: z.output<typeof AssistantValueSchema>,
) => Promise<PageActionResult>;

/**
 * In the assistant's dock: runs each page action the answer being written waits for (its open
 * `data-wait` parts), when it is for this load of the page (`pageId`), once, and answers what
 * came of it. Another page's actions are left to it.
 */
export function usePageActionWaits(
  conversationId: string | undefined,
  parts: readonly ArtemisUIMessagePart[] | undefined,
  pageId: string | undefined,
  run: PageActionRunner | undefined,
) {
  const handled = useRef(new Set<string>());
  useEffect(() => {
    if (!conversationId || !parts || !pageId || !run) return;
    for (const wait of openWaitsOf(parts)) {
      if (wait.kind !== 'page-action' || wait.pageId !== pageId) continue;
      if (handled.current.has(wait.id)) continue;
      handled.current.add(wait.id);
      void run(wait.action, wait.input)
        .then((result) =>
          answerWait(conversationId, wait.id, { kind: 'page-action', pageId, result }),
        )
        // Unanswered, the wait ends by itself: the answer is told the page is gone.
        .catch(() => undefined);
    }
  }, [conversationId, parts, pageId, run]);
}
