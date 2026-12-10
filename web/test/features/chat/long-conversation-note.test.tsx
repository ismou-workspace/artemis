import {
  type ArtemisUIMessage,
  type Conversation,
  LONG_PROMPT_TOKENS,
} from '@ismou-workspace/artemis-contracts';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LongConversationNote } from '../../../src/features/chat/long-conversation-note';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

/** A conversation whose latest answer's prompt took that many tokens. */
function conversationOf(promptTokens: number | null, id = 'conversation'): Conversation {
  const answer: ArtemisUIMessage = {
    id: 'answer',
    role: 'assistant',
    metadata: {
      parentId: 'person',
      versionIds: ['answer'],
      createdAt: new Date(0).toISOString(),
      model: 'glm-5.3-flash',
      effort: 'medium',
      status: 'complete',
      error: null,
      promptTokens,
    },
    parts: [],
  };
  return {
    id,
    title: 'Engines',
    projectId: null,
    temporary: null,
    updatedAt: new Date(0).toISOString(),
    running: false,
    unread: false,
    messages: [answer],
  };
}

const NOTE = /Starting a new one gives Melious less context/;

describe('the note of a long conversation', () => {
  it('shows once the latest prompt passed the long prompt tokens', () => {
    render(<LongConversationNote conversation={conversationOf(LONG_PROMPT_TOKENS)} />);
    expect(screen.queryByText(NOTE)).toBeNull();
    cleanup();

    render(<LongConversationNote conversation={conversationOf(LONG_PROMPT_TOKENS + 1)} />);
    expect(screen.getByRole('note').textContent).toMatch(NOTE);
  });

  it('is dismissed for the conversation, and stays so', () => {
    const long = conversationOf(LONG_PROMPT_TOKENS * 2);
    render(<LongConversationNote conversation={long} />);

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('note')).toBeNull();
    cleanup();

    render(<LongConversationNote conversation={long} />);
    expect(screen.queryByRole('note')).toBeNull();
    cleanup();

    render(<LongConversationNote conversation={conversationOf(LONG_PROMPT_TOKENS * 2, 'other')} />);
    expect(screen.getByRole('note')).toBeTruthy();
  });
});
