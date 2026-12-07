import { VISUAL_LANGUAGES } from '@ismou-workspace/artemis-contracts';
import type { AnswerContent, PersonContent } from '../conversations/message-content';

const VISUALS = new Set<string>(Object.values(VISUAL_LANGUAGES));

/** A fenced block of Markdown (```lang … ```), its language captured. */
const FENCED_BLOCK = /^(`{3,}|~{3,})[ \t]*([\w-]*)[^\n]*\n[\s\S]*?(?:^\1[ \t]*$|(?![\s\S]))/gm;

/**
 * The text of Markdown as it reads: the visuals' data (fenced blocks of their languages) left
 * out, links and pictures by their words, without the marks of emphasis, headings and quotes.
 */
export function readableText(markdown: string): string {
  return (
    markdown
      .replace(FENCED_BLOCK, (block, _fence: string, language: string) =>
        VISUALS.has(language) ? '' : block,
      )
      // Pictures by their description, links by their words.
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/^[ \t]*(?:#{1,6}|>+|[-*+]|\d+[.)])[ \t]+/gm, '')
      .replace(/^[ \t]*(?:`{3,}|~{3,})[^\n]*$/gm, '')
      .replace(/\*\*|__|`|~~/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  );
}

/**
 * What a search finds a message by: what the person wrote, or the texts of the assistant's
 * answer (not its reasoning, nor what its tools gave, nor the files attached).
 */
export function messageSearchText(
  message:
    | { author: 'person'; content: PersonContent }
    | { author: 'assistant'; content: AnswerContent },
): string {
  if (message.author === 'person') return message.content.text.trim();
  const texts = message.content.steps.flatMap((step) =>
    step.blocks.flatMap((block) => (block.type === 'text' ? [block.text] : [])),
  );
  return readableText(texts.join('\n\n'));
}
