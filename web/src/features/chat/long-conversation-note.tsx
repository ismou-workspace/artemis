import { type Conversation, LONG_PROMPT_TOKENS } from '@ismou-workspace/artemis-contracts';
import { InlineNote } from '@ismou-workspace/ui';
import { InfoIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { useMessages } from '../../translations';

/** Where the browser remembers that people dismissed the note for a conversation. */
const dismissedKey = (conversationId: string) => `artemis.long-conversation-note.${conversationId}`;

function wasDismissed(conversationId: string): boolean {
  try {
    return localStorage.getItem(dismissedKey(conversationId)) !== null;
  } catch {
    // Storage refused (private browsing): the note shows until dismissed again.
    return false;
  }
}

function rememberDismissed(conversationId: string): void {
  try {
    localStorage.setItem(dismissedKey(conversationId), '1');
  } catch {
    // Dismissed for this visit only.
  }
}

export interface LongConversationNoteProps {
  conversation: Conversation;
}

/**
 * Says, discreetly, that the conversation grew long enough to cost more: the prompt of its latest
 * answer passed `LONG_PROMPT_TOKENS`. People dismiss it for this conversation (the browser
 * remembers). Keyed by the conversation where it is shown.
 */
export function LongConversationNote({ conversation }: LongConversationNoteProps) {
  const t = useMessages().chat;
  const [dismissed, setDismissed] = useState(() => wasDismissed(conversation.id));
  const latest = conversation.messages.findLast((message) => message.author === 'assistant');
  const promptTokens = latest?.author === 'assistant' ? latest.promptTokens : null;
  if (dismissed || promptTokens === null || promptTokens <= LONG_PROMPT_TOKENS) return null;

  return (
    <InlineNote
      icon={<InfoIcon />}
      onDismiss={() => {
        rememberDismissed(conversation.id);
        setDismissed(true);
      }}
    >
      {t.longConversation}
    </InlineNote>
  );
}
