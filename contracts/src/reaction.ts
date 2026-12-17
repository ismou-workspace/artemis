import { z } from 'zod';

/* What an answer reacts with: one emoji, shown under the person's message it answers. */

/**
 * One emoji alone: a single pictograph, a sequence joined into one (a skin tone, a ZWJ family),
 * a flag, or a keycap. Anything else in the message, even one more emoji, makes it a message.
 */
const EMOJI_ALONE =
  /^(?:\p{Regional_Indicator}{2}|[0-9#*]️?⃣|\p{Extended_Pictographic}(?:️|⃣|\p{Emoji_Modifier}|‍\p{Extended_Pictographic})*)$/u;

/** Whether a text is one emoji alone (see `EMOJI_ALONE`). */
export function isEmojiAlone(text: string): boolean {
  return EMOJI_ALONE.test(text);
}

/** What `react` takes: one emoji alone, shown under the person's last message. */
export const ReactionInputSchema = z.object({
  emoji: z
    .string()
    .trim()
    .refine(isEmojiAlone, 'One emoji alone, with no words.')
    .describe(
      'One emoji, alone: the reaction shown under the person’s last message. No words, no second emoji.',
    ),
});

export type ReactionInput = z.output<typeof ReactionInputSchema>;
