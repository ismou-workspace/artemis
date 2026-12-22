import {
  type ArtemisUIMessagePart,
  isToolPart,
  TOOL_NAMES,
} from '@ismou-workspace/artemis-contracts';
import { toolStatusOf } from '@ismou-workspace/artemis-contracts/client';
import type { ArtemisMessages } from '../../translations/en';

/** The words of the status line shown under the header while an answer runs. */
export type StepMessages = ArtemisMessages['chat']['status'];

const SEARCH_TOOLS = new Set<string>([TOOL_NAMES.webSearch, TOOL_NAMES.webFetch]);
const FILE_TOOLS = new Set<string>([TOOL_NAMES.read, TOOL_NAMES.write, TOOL_NAMES.edit]);

/**
 * What an answer being written is doing now, in a few words: from its last step (a thought or a
 * tool) while it is still going on, "writing" while a text is. A step that has ended, or none
 * yet, reads as "working".
 */
export function currentStepLabel(parts: readonly ArtemisUIMessagePart[], t: StepMessages): string {
  // What waits to join the answer (`data-queued`) is nothing the assistant does.
  const lastPart = parts.findLast((part) => part.type !== 'data-queued');
  if (lastPart?.type === 'text' && lastPart.state === 'streaming') return t.writing;
  const last = parts.findLast((part) => part.type === 'reasoning' || isToolPart(part));
  if (last?.type === 'reasoning') return last.state === 'streaming' ? t.thinking : t.working;
  if (last && isToolPart(last) && toolStatusOf(last) === 'running') {
    const name = last.type.slice('tool-'.length);
    if (SEARCH_TOOLS.has(name)) return t.searching;
    if (name === TOOL_NAMES.bash) return t.command;
    if (FILE_TOOLS.has(name)) return t.files;
    if (name === TOOL_NAMES.generateImage) return t.drawing;
  }
  return t.working;
}
