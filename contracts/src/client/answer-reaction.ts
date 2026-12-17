import { answerBubbles } from './answer-bubbles.ts';
import type { Segment } from './message-parts.ts';

/**
 * One emoji alone: a single pictograph, a sequence joined into one (a skin tone, a ZWJ family),
 * a flag, or a keycap. Anything else in the message, even one more emoji, makes it a message.
 */
const EMOJI_ALONE =
  /^(?:\p{Regional_Indicator}{2}|[0-9#*]️?⃣|\p{Extended_Pictographic}(?:️|⃣|\p{Emoji_Modifier}|‍\p{Extended_Pictographic})*)$/u;

/**
 * The emoji an answer reacts with: when its first message is one emoji alone, that message is no
 * message: it is a reaction to the message the answer answers. The message counts once it is
 * complete: a blank line ends it, or the answer goes on after it, or the answer is finished.
 */
export function reactionOf(segments: readonly Segment[], running: boolean): string | undefined {
  const index = segments.findIndex((segment) => segment.kind === 'text');
  const first = segments[index];
  if (first?.kind !== 'text') return undefined;
  const [bubble] = answerBubbles(first.text);
  if (bubble?.kind !== 'prose') return undefined;
  const settled = bubble.complete || !running || index < segments.length - 1;
  if (!settled) return undefined;
  const emoji = bubble.markdown.trim();
  return EMOJI_ALONE.test(emoji) ? emoji : undefined;
}
