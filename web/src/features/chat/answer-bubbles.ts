import { VISUAL_LANGUAGES } from '@ismou-workspace/artemis-contracts';

/**
 * A bubble of an answer: one paragraph (the lines between two blank lines), or one block on its
 * own (a visual, some code, a table, a picture of the conversation's files). `complete` is false
 * while the answer is written: a paragraph until a blank line ends it, a block until it closes.
 * A `card` is a visual made of cards of its own (pictures found, products): it has no bubble.
 */
export type AnswerBubble = { complete: boolean } & (
  | { kind: 'prose'; markdown: string }
  | { kind: 'block'; block: BlockKind; markdown: string }
);

export type BlockKind = 'card' | 'visual' | 'code' | 'table' | 'picture';

/** The visuals drawn as cards of their own, not in a bubble. */
const CARD_LANGUAGES = new Set<string>([VISUAL_LANGUAGES.images, VISUAL_LANGUAGES.products]);

const VISUAL_LANGUAGE_SET = new Set<string>(Object.values(VISUAL_LANGUAGES));

/** An opening code fence: its marker (three backquotes or tildes or more) and its info string. */
const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;

/** A picture of the conversation's own files (`artemis-file:`), alone on its line. */
const PICTURE = /^!\[[^\]]*\]\(artemis-file:[^)\s]+\)$/;

/** A table's delimiter row: cells of dashes and colons, between pipes. */
function isTableDelimiter(line: string): boolean {
  return /^[\s|:-]+$/.test(line) && line.includes('-') && line.includes('|');
}

/**
 * Splits an answer's Markdown into its bubbles, in order: each paragraph (a double line break
 * ends one) is a bubble, and so is each fenced block, table or picture. A fence still open, a
 * table still being written, or a paragraph not yet ended is not `complete`.
 */
export function answerBubbles(markdown: string): AnswerBubble[] {
  const lines = markdown.split('\n');
  const bubbles: AnswerBubble[] = [];
  let prose: string[] = [];

  const flushProse = (complete: boolean) => {
    const text = prose.join('\n').trim();
    if (text) bubbles.push({ kind: 'prose', markdown: text, complete });
    prose = [];
  };
  const pushBlock = (block: BlockKind, body: string[], complete: boolean) => {
    flushProse(true);
    bubbles.push({ kind: 'block', block, markdown: body.join('\n'), complete });
  };

  let index = 0;
  while (index < lines.length) {
    const line = lines[index] ?? '';
    const fence = FENCE.exec(line);
    if (fence) {
      const marker = fence[1] ?? '```';
      const character = marker[0] === '~' ? '~' : '`';
      const closing = new RegExp(`^ {0,3}\\${character}{${marker.length},}\\s*$`);
      let end = index + 1;
      while (end < lines.length && !closing.test(lines[end] ?? '')) end++;
      const language = (fence[2] ?? '').trim().split(/\s+/)[0]?.toLowerCase() ?? '';
      pushBlock(
        CARD_LANGUAGES.has(language)
          ? 'card'
          : VISUAL_LANGUAGE_SET.has(language)
            ? 'visual'
            : 'code',
        lines.slice(index, end + 1),
        end < lines.length,
      );
      index = end + 1;
      continue;
    }
    if (PICTURE.test(line.trim())) {
      pushBlock('picture', [line.trim()], true);
      index++;
      continue;
    }
    const delimiter = lines[index + 1];
    if (line.includes('|') && delimiter !== undefined && isTableDelimiter(delimiter)) {
      let end = index + 2;
      while (end < lines.length && (lines[end] ?? '').includes('|')) end++;
      pushBlock('table', lines.slice(index, end), end < lines.length);
      index = end;
      continue;
    }
    if (line.trim() === '') {
      // A double line break ends the paragraph before it: a blank line with text after it. The
      // blank line closing a text still being written ends nothing.
      if (index < lines.length - 1) flushProse(true);
      index++;
      continue;
    }
    prose.push(line);
    index++;
  }
  // The text ended in a paragraph: complete only once the answer is (the caller decides).
  flushProse(false);
  return bubbles;
}
