import { readFileSync } from 'node:fs';
import { VISUAL_LANGUAGES } from '@ismou-workspace/artemis-contracts';

/**
 * The prompts are Markdown with placeholders, in `prompts/`: the build copies the folder next to
 * the bundle, so they are read from the same place in development and in production.
 */
const BASE_SYSTEM = readFileSync(new URL('./prompts/base-system.md', import.meta.url), 'utf8');
const VISUALS = readFileSync(new URL('./prompts/visuals.md', import.meta.url), 'utf8');
const IMAGE_GENERATION = readFileSync(
  new URL('./prompts/image-generation.md', import.meta.url),
  'utf8',
);

export interface SystemPromptOptions {
  /** The conversation's secret: the name its system context is tagged with. */
  secret: string;
  /** Whether pictures and products are set up (a Brave Search key): the visuals module. */
  visuals: boolean;
  /** Whether pictures can be drawn (an OpenAI key): the image generation module. */
  images: boolean;
  /** How people name the conversation's model: it is told which one it is. */
  model: string;
}

/**
 * Replaces each `{{name}}` by its value, in one pass: a value is never read for placeholders
 * itself. A name without a value is an error, not an empty text.
 */
function fillPlaceholders(text: string, values: Record<string, string>): string {
  return text.replace(/\{\{([\w.]+)\}\}/g, (_, key: string) => {
    if (!Object.hasOwn(values, key)) throw new Error(`Unknown placeholder {{${key}}} in a prompt`);
    return values[key] as string;
  });
}

/**
 * What Melious is told before every message of a conversation, written once when it starts: the
 * base prompt, then the modules set up. Each part is a file, so nothing is conditional inside one.
 */
export function systemPromptFor({ secret, visuals, images, model }: SystemPromptOptions): string {
  const values = {
    model,
    'conversation.secret': secret,
    'visual.images': VISUAL_LANGUAGES.images,
    'visual.products': VISUAL_LANGUAGES.products,
    'visual.specs': VISUAL_LANGUAGES.specs,
    'visual.chart': VISUAL_LANGUAGES.chart,
    'visual.diagram': VISUAL_LANGUAGES.diagram,
  };
  return [BASE_SYSTEM, ...(visuals ? [VISUALS] : []), ...(images ? [IMAGE_GENERATION] : [])]
    .map((part) => fillPlaceholders(part, values).trim())
    .join('\n\n');
}
