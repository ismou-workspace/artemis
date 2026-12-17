import type {
  AnswerRecord,
  MessageRecord,
  PersonMessageRecord,
} from '../conversations/message.repository';
import type { AnswerStep } from '../conversations/message-content';

/** The model's window: a prompt and the answer it gets share it. */
export const CONTEXT_WINDOW_TOKENS = 1_000_000;

/** The most an answer writes in one request (`MAX_ANSWER_TOKENS`), kept out of the prompt's room. */
export const ANSWER_RESERVE_TOKENS = 64_000;

/** A prompt past this (the window less the answer's room) is refused rather than sent. */
export const HARD_CEILING_TOKENS = CONTEXT_WINDOW_TOKENS - ANSWER_RESERVE_TOKENS;

/** The thresholds of compaction, in tokens. Tuned by evaluation (`docs/compaction.md`). */
export const COMPACTION = {
  /** Compact when the prompt reaches this: a cost decision, far below the window. */
  triggerTokens: 60_000,
  /** The verbatim tail is kept at about this size (its newest turn always included). */
  keepTokens: 15_000,
  /** A chunk smaller than this is not worth a summary. */
  minChunkTokens: 8_000,
  /** The most one summary covers: a longer span waits for the next turn to end. */
  capChunkTokens: 150_000,
  /** The newest requests of an answer whose tool results stay in full. */
  keepSteps: 2,
  /** The chunk summaries shown to the model. */
  visibleChunks: 3,
  /** The system prompt and tools, estimated: the part of a prompt no turn accounts for. */
  promptOverheadTokens: 6_000,
} as const;

/**
 * An estimate of a text's tokens. The tokenizer of the model is not known here: a third of the
 * characters is a conservative figure for mixed text, JSON included.
 */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3);
}

/** A full turn of a path: a person's message and the answer to it, once that answer ended. */
export interface Turn {
  person: PersonMessageRecord;
  answer: AnswerRecord;
  /** Its size, estimated: what the person sent (system context included) and what was written. */
  tokens: number;
}

/**
 * A turn's size, estimated as the prompt sends it: the answer's tool results past its newest
 * requests are cleared (`clearStaleSteps`), so they weigh what they weigh in the request.
 */
function tokensOf(person: PersonMessageRecord, answer: AnswerRecord): number {
  return estimateTokens(
    JSON.stringify([
      person.content,
      clearStaleSteps(answer.content.steps).map((step) => [step.blocks, step.results]),
    ]),
  );
}

/**
 * The full turns of a path, in order. A turn is a person's message followed by its answer; an
 * answer still being written makes no full turn yet.
 */
export function fullTurnsOf(path: readonly MessageRecord[]): Turn[] {
  const turns: Turn[] = [];
  for (let index = 0; index < path.length; index++) {
    const person = path[index];
    const answer = path[index + 1];
    if (!person || !answer) continue;
    if (person.author !== 'person' || answer.author !== 'assistant') continue;
    if (answer.status === 'running') continue;
    turns.push({ person, answer, tokens: tokensOf(person, answer) });
    index++;
  }
  return turns;
}

/** The estimated size of a prompt: its turns, the summaries shown, and the overhead. */
export function promptEstimate(turns: readonly Turn[], summaryTokens: number): number {
  const turnTokens = turns.reduce((sum, turn) => sum + turn.tokens, 0);
  return turnTokens + summaryTokens + COMPACTION.promptOverheadTokens;
}

/**
 * The turns a chunk covers, or `undefined` when no cut is possible. The newest full turn is always
 * kept, with the older turns that fit beside it in `keepTokens`: a turn that does not fit is not
 * kept, however large it is. A chunk is the longest run of the oldest turns within
 * `capChunkTokens`; a run too small to summarize extends to the first turn that makes it worth one,
 * even past the cap, since a turn left out of every run would never be compacted.
 */
export function cutOf(turns: readonly Turn[]): Turn[] | undefined {
  const newest = turns.at(-1);
  if (turns.length < 2 || !newest) return undefined;
  let tail = turns.length - 1;
  let kept = newest.tokens;
  while (tail > 0 && kept + (turns[tail - 1]?.tokens ?? 0) <= COMPACTION.keepTokens) {
    tail--;
    kept += turns[tail]?.tokens ?? 0;
  }
  if (tail === 0) return undefined;
  let size = 0;
  let count = 0;
  while (count < tail) {
    const turn = turns[count];
    if (!turn) break;
    if (count > 0 && size + turn.tokens > COMPACTION.capChunkTokens) break;
    size += turn.tokens;
    count++;
  }
  while (size < COMPACTION.minChunkTokens && count < tail) {
    size += turns[count]?.tokens ?? 0;
    count++;
  }
  if (size < COMPACTION.minChunkTokens) return undefined;
  return turns.slice(0, count);
}

/** A picture's tokens, estimated: a fixed allowance, since its size in pixels is not known here. */
const PICTURE_TOKENS = 2_000;

/** A PDF's tokens, estimated from its base64 text: roughly one token per twelve bytes of it. */
const DOCUMENT_BASE64_PER_TOKEN = 16;

function blockTokens(block: unknown): number {
  if (typeof block !== 'object' || block === null) return 0;
  if ('type' in block && block.type === 'image') return PICTURE_TOKENS;
  if ('type' in block && block.type === 'document') {
    const data = 'source' in block ? JSON.stringify(block.source) : '';
    return Math.max(PICTURE_TOKENS, Math.ceil(data.length / DOCUMENT_BASE64_PER_TOKEN));
  }
  if (
    'type' in block &&
    block.type === 'text' &&
    'text' in block &&
    typeof block.text === 'string'
  ) {
    return estimateTokens(block.text);
  }
  if ('content' in block) return contentTokens(block.content);
  return estimateTokens(JSON.stringify(block));
}

function contentTokens(content: unknown): number {
  if (typeof content === 'string') return estimateTokens(content);
  if (Array.isArray(content)) return content.reduce((sum, block) => sum + blockTokens(block), 0);
  return 0;
}

/**
 * The estimated size of the messages of a request: text by its characters, pictures and PDFs by
 * an allowance (their base64 data is not text to count).
 */
export function estimateMessagesTokens(messages: readonly { content: unknown }[]): number {
  return messages.reduce((sum, message) => sum + contentTokens(message.content), 0);
}

/** The text a cleared tool result leaves in its place: its size, and that it was cleared. */
function clearedText(content: unknown): string {
  const size = typeof content === 'string' ? content.length : JSON.stringify(content ?? '').length;
  return `[cleared: an earlier result of ${size} characters, not kept in context]`;
}

/**
 * The steps of an answer as the next request gives them: the tool results of all but the newest
 * `keepSteps` requests are cleared. Nothing is stored differently: this is computed per request.
 */
export function clearStaleSteps(
  steps: readonly AnswerStep[],
  keep: number = COMPACTION.keepSteps,
): AnswerStep[] {
  return steps.map((step, index) =>
    index < steps.length - keep && step.results.length > 0
      ? {
          ...step,
          results: step.results.map((result) => ({
            ...result,
            content: clearedText(result.content),
          })),
        }
      : step,
  );
}
