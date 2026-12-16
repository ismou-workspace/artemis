import type { ArtemisUIMessagePart } from '@ismou-workspace/artemis-contracts';

/** A message sent while an answer is written, shown until the answer takes it in. */
export interface PendingSteer {
  key: string;
  text: string;
}

/** The texts of the steers an answer has taken in (its `data-steer` parts), as the server trimmed them. */
export function steerTextsOf(parts: readonly ArtemisUIMessagePart[]): string[] {
  return parts.flatMap((part) => (part.type === 'data-steer' ? [part.data.text.trim()] : []));
}

/**
 * The pending steers the answer has not taken in yet. Each steer the answer holds takes one
 * pending steer of the same text, once: the answer may take them out of order (another tab).
 */
export function unarrivedSteers(
  pending: readonly PendingSteer[],
  arrived: readonly string[],
): PendingSteer[] {
  const left = [...arrived];
  return pending.filter((steer) => {
    const index = left.indexOf(steer.text);
    if (index < 0) return true;
    left.splice(index, 1);
    return false;
  });
}
