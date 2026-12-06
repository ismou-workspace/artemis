import type { MessageRecord } from './message.repository';
import type { AnswerContent } from './message-content';

/** What an answer said to the person: its text, without its reasoning or its tools. */
export function answerText(content: AnswerContent): string {
  return content.steps
    .flatMap((step) => step.blocks.flatMap((block) => (block.type === 'text' ? [block.text] : [])))
    .join('\n\n')
    .trim();
}

/** One turn of a transcript, as memory reads it. */
export interface TranscriptTurn {
  role: 'user' | 'assistant';
  content: string;
  /** When it was written (ISO 8601): memory dates "tomorrow" from it. */
  timestamp: string;
}

/**
 * Messages of a conversation as memory learns from them: what was said, each with its time,
 * without reasoning, tools or files. Messages that said nothing are left out.
 */
export function transcriptOf(messages: readonly MessageRecord[]): TranscriptTurn[] {
  return messages.flatMap((message): TranscriptTurn[] => {
    const person = message.author === 'person';
    const content = person ? message.content.text.trim() : answerText(message.content);
    if (!content) return [];
    return [
      {
        role: person ? 'user' : 'assistant',
        content,
        timestamp: message.createdAt.toISOString(),
      },
    ];
  });
}
