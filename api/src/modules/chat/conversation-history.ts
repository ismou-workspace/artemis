import type { ContentBlockParam, MessageParam } from '@anthropic-ai/sdk/resources/messages';
import { clearStaleSteps } from '../compaction/compaction-policy';
import type { MessageRecord } from '../conversations/message.repository';
import type { AnswerStep } from '../conversations/message-content';
import { imageBlockOf, type LocalMessageFile, readableTextOf } from './file-content';
import { withoutComputerBlocks } from './system-context';
import { steerBlocks, userMessageBlocks } from './user-message';

/** A file an answer produced, as Melious is given it again: a picture, or its text. */
function fileBlock(file: LocalMessageFile): ContentBlockParam | undefined {
  const picture = imageBlockOf(file);
  if (picture) return picture;
  const text = readableTextOf(file);
  return text === undefined
    ? undefined
    : { type: 'text', text: JSON.stringify({ attached_file: file.name, content: text }) };
}

/**
 * An answer written, as Melious is given it again: a call of one of Melious's own tools that never
 * got its result (the answer stopped while Melious's tools ran, after a pause) is left out.
 */
function settled(steps: readonly AnswerStep[]): AnswerStep[] {
  const answered = new Set(
    steps.flatMap((step) =>
      step.blocks.flatMap((block) => ('tool_use_id' in block ? [block.tool_use_id] : [])),
    ),
  );
  return steps.map((step) => ({
    ...step,
    blocks: step.blocks.filter(
      (block) => block.type !== 'server_tool_use' || answered.has(block.id),
    ),
  }));
}

/**
 * What the first message sent verbatim of a compacted path is given in place of what it was sent
 * with: its system context written again in full (the diffs it was sent with refer to compacted
 * messages), and the memory block of the compacted turns, before its text. Stored messages keep
 * what they were sent with; this is computed per answer.
 */
export interface CompactedHistory {
  firstKept: string;
  context: string;
  prefix: string;
}

/** The person's computer, as the history counts on it: the ids of the files copied there. */
export interface ComputerHistory {
  files: ReadonlySet<string>;
}

export interface HistoryOptions {
  compacted?: CompactedHistory;
  /** Without one, the stored contexts lose what only a computer gives (memory, skills). */
  computer?: ComputerHistory;
}

/**
 * The conversation down to the message being answered, then what the answer wrote so far, as
 * Melious is given it: exactly as every time before. Each answer is every request it took, with
 * what Artemis's tools gave back; the one being written goes on as it stands, its older tool
 * results cleared (`clearStaleSteps`).
 */
export function historyFor(
  path: readonly MessageRecord[],
  steps: readonly AnswerStep[] = [],
  files: ReadonlyMap<string, LocalMessageFile> = new Map(),
  { compacted, computer }: HistoryOptions = {},
): MessageParam[] {
  const history: { role: 'user' | 'assistant'; content: ContentBlockParam[] }[] = [];
  const append = (role: 'user' | 'assistant', blocks: readonly ContentBlockParam[]) => {
    const last = history.at(-1);
    // Turns of the same author follow each other when an answer stopped before writing
    // anything, ended on its tools' results, or went on after a pause: they make one turn.
    if (last?.role === role) last.content.push(...blocks);
    else history.push({ role, content: [...blocks] });
  };
  const appendSteps = (answer: readonly AnswerStep[]) => {
    for (const step of answer) {
      if (step.blocks.length > 0) append('assistant', step.blocks);
      const fileBlocks = (step.fileIds ?? []).flatMap((fileId) => {
        const file = files.get(fileId);
        const block = file && fileBlock(file);
        return block ? [block] : [];
      });
      // What the person sent meanwhile is a message after the results of the step, in its turn.
      const steered = (step.steers ?? []).flatMap((steer) =>
        steerBlocks(steer, files, computer?.files),
      );
      if (step.results.length > 0 || steered.length > 0) {
        append('user', [...step.results, ...fileBlocks, ...steered]);
      }
    }
  };
  for (const message of path) {
    if (message.author !== 'person') {
      // Every answer of the path is given the way its own request had it: the tool results of its
      // older requests cleared, as the answer being written gets them.
      appendSteps(clearStaleSteps(settled(message.content.steps)));
      continue;
    }
    const first = compacted && message.id === compacted.firstKept;
    const context = first ? compacted.context : message.content.context;
    const content = {
      ...message.content,
      context: computer ? context : withoutComputerBlocks(context),
    };
    append('user', [
      ...(first ? [{ type: 'text' as const, text: compacted.prefix }] : []),
      ...userMessageBlocks(content, files, computer?.files),
    ]);
  }
  appendSteps(clearStaleSteps(steps));
  return history;
}
