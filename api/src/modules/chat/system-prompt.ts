import { readFileSync } from 'node:fs';
import {
  ATTACHMENTS_FOLDER,
  MAX_SKILL_DESCRIPTION_LENGTH,
  MEMORY_FOLDER,
  SKILLS_FOLDER,
  VISUAL_LANGUAGES,
} from '@ismou-workspace/artemis-contracts';

/**
 * The prompts are Markdown with placeholders, in `prompts/`: the build copies the folder next to
 * the bundle, so they are read from the same place in development and in production.
 */
const BASE_SYSTEM = readFileSync(new URL('./prompts/base-system.md', import.meta.url), 'utf8');
const prompt = (name: string) =>
  readFileSync(new URL(`./prompts/${name}.md`, import.meta.url), 'utf8');
const WEB = prompt('web');
const MAIN_CHAT = prompt('main-chat');
const SIDE_CHAT = prompt('side-chat');
const ATTACHMENTS = prompt('attachments');
const SANDBOX = prompt('sandbox');
const MEMORY = prompt('memory');
const SKILLS = prompt('skills');
const VISUALS = prompt('visuals');
const IMAGE_GENERATION = prompt('image-generation');

export interface SystemPromptOptions {
  /** The conversation's secret: the name its system context is tagged with. */
  secret: string;
  /** Whether pictures and products are set up (a Brave Search key): the visuals module. */
  visuals: boolean;
  /** Whether pictures can be drawn (an OpenAI key): the image generation module. */
  images: boolean;
  /** How people name the conversation's model and its provider: it is told which it is. */
  model: string;
  provider: string;
  /** Whether it searches the web and reads pages. */
  web: boolean;
  /** Whether the person has a computer (Dormice): its tools, and the memory and skills kept on it. */
  sandbox: boolean;
  /** Whether it is the person's main chat, or a side one. */
  main: boolean;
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
 * What a model is told before every message of a conversation, written again for each answer: the
 * base prompt, then the modules set up. Each part is a file, so nothing is conditional inside one.
 */
export function systemPromptFor({
  secret,
  visuals,
  images,
  model,
  provider,
  web,
  sandbox,
  main,
}: SystemPromptOptions): string {
  const values = {
    model,
    provider,
    attachments: ATTACHMENTS_FOLDER,
    'memory.folder': MEMORY_FOLDER,
    'skills.folder': SKILLS_FOLDER,
    'skills.description': String(MAX_SKILL_DESCRIPTION_LENGTH),
    'conversation.secret': secret,
    'visual.images': VISUAL_LANGUAGES.images,
    'visual.products': VISUAL_LANGUAGES.products,
    'visual.specs': VISUAL_LANGUAGES.specs,
    'visual.chart': VISUAL_LANGUAGES.chart,
    'visual.diagram': VISUAL_LANGUAGES.diagram,
  };
  const modules = [
    BASE_SYSTEM,
    main ? MAIN_CHAT : SIDE_CHAT,
    ...(web ? [WEB] : []),
    // Without a computer there is neither memory nor skills: nothing speaks of them.
    ...(sandbox ? [SANDBOX, MEMORY, SKILLS] : [ATTACHMENTS]),
    ...(visuals ? [VISUALS] : []),
    ...(images ? [IMAGE_GENERATION] : []),
  ];
  return modules.map((part) => fillPlaceholders(part, values).trim()).join('\n\n');
}
