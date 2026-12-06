import type { AssistantPart, TurnEvent } from '@ismou-workspace/artemis-contracts';

/** The parts of an answer being written, once one of its events applied. */
export function applyTurnEvent(
  parts: readonly AssistantPart[],
  event: TurnEvent,
): readonly AssistantPart[] {
  if (event.type === 'part') {
    const next = [...parts];
    next[event.index] = event.part;
    return next;
  }
  if (event.type === 'delta') {
    const part = parts[event.index];
    if (part?.kind !== 'text' && part?.kind !== 'thinking') return parts;
    const next = [...parts];
    next[event.index] = { ...part, text: part.text + event.text };
    return next;
  }
  return parts;
}
