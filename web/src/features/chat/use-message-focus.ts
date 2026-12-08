import type { Conversation } from '@ismou-workspace/artemis-contracts';
import { useSelectBranch } from '@ismou-workspace/artemis-contracts/client';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { MESSAGE_SEARCH_PARAM } from '../../app.paths';

/** How long a message opened from the search stays marked. */
export const MESSAGE_FOCUS_MS = 2000;

/** The attribute naming a message's element in the thread: the search scrolls to it. */
export const MESSAGE_ID_ATTRIBUTE = 'data-message-id';

/** Scrolls the thread to the message, centred. */
function scrollToMessage(messageId: string) {
  document
    .querySelector(`[${MESSAGE_ID_ATTRIBUTE}="${CSS.escape(messageId)}"]`)
    ?.scrollIntoView?.({ block: 'center' });
}

/**
 * The message the page was opened at (`?message=`, from the search): shown (its version, when
 * another one was shown and nothing is being written), scrolled to and marked for a moment. The
 * parameter is dropped once read. Returns the message marked, if one is.
 */
export function useMessageFocus(conversation: Conversation | undefined, running: boolean) {
  const [searchParams, setSearchParams] = useSearchParams();
  const wanted = searchParams.get(MESSAGE_SEARCH_PARAM);
  const selectBranch = useSelectBranch();
  const triedBranch = useRef<string>(undefined);
  const [focused, setFocused] = useState<string>();

  useEffect(() => {
    if (!wanted || !conversation) return;
    const forget = () =>
      setSearchParams(
        (params) => {
          params.delete(MESSAGE_SEARCH_PARAM);
          return params;
        },
        { replace: true },
      );
    if (conversation.messages.some((message) => message.id === wanted)) {
      setFocused(wanted);
      forget();
      return;
    }
    if (selectBranch.isPending) return;
    // On another version: show it, or else the conversation as it is.
    if (triedBranch.current === wanted || running) {
      forget();
      return;
    }
    triedBranch.current = wanted;
    selectBranch.mutate(
      { conversationId: conversation.id, messageId: wanted },
      { onError: forget },
    );
  }, [wanted, conversation, running, selectBranch, setSearchParams]);

  useEffect(() => {
    if (!focused) return;
    // After the thread has settled at its end, as it does when it opens.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => scrollToMessage(focused));
    });
    const again = setTimeout(() => scrollToMessage(focused), 300);
    const done = setTimeout(() => setFocused(undefined), MESSAGE_FOCUS_MS);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(again);
      clearTimeout(done);
    };
  }, [focused]);

  return focused;
}
