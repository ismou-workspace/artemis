import type { MessageRecord } from './message.repository';
import type { AnswerContent } from './message-content';

/** What an answer said to the person: its text, without its reasoning or its tools. */
export function answerText(content: AnswerContent): string {
  return content.steps
    .flatMap((step) => step.blocks.flatMap((block) => (block.type === 'text' ? [block.text] : [])))
    .join('\n\n')
    .trim();
}

/** A version of a conversation as plain text, for memory to learn from. */
export function transcriptOf(path: readonly MessageRecord[]): string {
  return path
    .flatMap((message) => {
      const person = message.author === 'person';
      const text = person ? message.content.text.trim() : answerText(message.content);
      return text ? [`${person ? 'Person' : 'Artemis'}: ${text}`] : [];
    })
    .join('\n\n');
}
