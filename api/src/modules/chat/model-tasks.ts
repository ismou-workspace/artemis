import type { LanguageEngine } from '../models/language-engine';

/** The most a compaction writes: a summary of a span of turns, as JSON. */
const MAX_SUMMARY_TOKENS = 12_000;
const MAX_TITLE_TOKENS = 60;
/** The most of the first message the title is made from. */
const MAX_TITLE_SOURCE_CHARACTERS = 2_000;
const TITLE_PROMPT =
  'Write a title for the conversation that starts with the message below: at most six words, in the language of the message, without quotes or final punctuation. Answer with the title only.';

/** Small jobs the conversation's model does besides answering. `model` is the conversation's. */
export function createModelTasks({ engine }: { engine: LanguageEngine }) {
  return {
    /**
     * One summary of a span of turns (`compaction`): no thinking and no tools. The compactor's
     * system prompt is its only instruction.
     */
    summarize(
      model: string | null,
      { system, user, signal }: { system: string; user: string; signal: AbortSignal },
    ): Promise<{ text: string; inputTokens: number; outputTokens: number }> {
      return engine.complete(model, { system, user, maxTokens: MAX_SUMMARY_TOKENS, signal });
    },

    /** A few words naming a conversation after its first message; `undefined` when none came. */
    async title(
      model: string | null,
      message: string,
      signal: AbortSignal,
    ): Promise<string | undefined> {
      const { text } = await engine.complete(model, {
        system: TITLE_PROMPT,
        user: message.slice(0, MAX_TITLE_SOURCE_CHARACTERS),
        maxTokens: MAX_TITLE_TOKENS,
        signal,
      });
      const title = text
        .replace(/\s+/g, ' ')
        .replace(/^["'“«\s]+|["'”».\s]+$/g, '')
        .trim();
      return title || undefined;
    },
  };
}

export type ModelTasks = ReturnType<typeof createModelTasks>;
