import {
  type AnswerBubble,
  answerBubbles,
  reactionOf,
  type Segment,
} from '@ismou-workspace/artemis-contracts/client';

/**
 * What an answer shows, in the order it was written: a bubble of its text (`bubble` none: the
 * typing bubble, while it runs), or what the person sent while it was written, as a person's bubble.
 * `key` keeps a bubble's element across renders: a text's bubbles are numbered, a steer keeps its
 * place in the answer.
 */
export type AnswerItem =
  | { kind: 'reply'; key: string; bubble: AnswerBubble | null }
  | { kind: 'steer'; key: string; text: string };

/**
 * The answer's segments as the chat shows them. A text followed by another segment (a step, a
 * steer) is complete: all its paragraphs are, even the last one. Only the final text of a running
 * answer may still be incomplete: its paragraphs show once a blank line ends them.
 */
export function answerItemsOf(segments: readonly Segment[], running: boolean): AnswerItem[] {
  const last = segments.length - 1;
  let replies = 0;
  // An answer that opens with a reaction (one emoji alone) shows it on the person's message: the
  // reaction is the first reply here, and is left out.
  let reacted = reactionOf(segments, running) !== undefined;
  return segments.flatMap((segment, index): AnswerItem[] => {
    if (segment.kind === 'activity') return [];
    if (segment.kind === 'steer') {
      const text = segment.data.text.trim();
      return text === '' ? [] : [{ kind: 'steer', key: `steer-${segment.start}`, text }];
    }
    const followed = index < last;
    return answerBubbles(segment.text)
      .filter((bubble) => !running || followed || bubble.complete)
      .flatMap((bubble): AnswerItem[] => {
        if (reacted) {
          reacted = false;
          return [];
        }
        return [{ kind: 'reply', key: `reply-${replies++}`, bubble }];
      });
  });
}
