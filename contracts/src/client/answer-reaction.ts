import {
  type ArtemisUIMessagePart,
  isEmojiAlone,
  isToolPart,
  TOOL_NAMES,
  toolNameOf,
} from '../index.ts';
import { toolInputOf } from './message-parts.ts';

/**
 * The emoji an answer reacts with: the last `react` call of the answer, once its input came whole
 * and is one emoji alone. It shows under the person's message the answer answers.
 */
export function reactionOf(parts: readonly ArtemisUIMessagePart[]): string | undefined {
  let reaction: string | undefined;
  for (const part of parts) {
    if (!isToolPart(part) || toolNameOf(part) !== TOOL_NAMES.react) continue;
    if (part.state === 'input-streaming') continue;
    const { emoji } = toolInputOf(part);
    if (typeof emoji === 'string' && isEmojiAlone(emoji.trim())) reaction = emoji.trim();
  }
  return reaction;
}
