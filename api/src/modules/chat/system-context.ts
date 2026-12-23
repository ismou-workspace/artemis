import { createHash, randomBytes } from 'node:crypto';
import { MEMORY_PERSONA_FILE } from '@ismou-workspace/artemis-contracts';
import type { SentBlock, SentContext, SentMemoryFile } from '../conversations/message-content';
import type { MemoryPart, MemoryState } from '../memory/memory.service';
import { DEFAULT_PERSONA } from '../memory/persona';
import type { SkillEntry } from '../skills/skill.service';
import type { EntityTypeEntry, PageEntry } from './entity-context';
import { attributesOf, escapeBody } from './xml';

/** The person who writes the message. */
export interface UserEntry {
  name: string;
  email: string;
  /** Whether they administer the platform's apps. */
  administrator: boolean;
}

export interface SystemContextOptions {
  secret: string;
  now: Date;
  user: UserEntry;
  /** The files of their memory; `'unavailable'` when they can't be read. */
  memory: MemoryState | 'unavailable';
  /**
   * The skills of their computer, `'unavailable'` when it did not answer; `undefined` when they
   * have no computer.
   */
  skills: SkillEntry[] | 'unavailable' | undefined;
  /** The entity types the person reaches; `'unavailable'` when the core did not answer; `undefined` without entity tools. */
  entityTypes: EntityTypeEntry[] | 'unavailable' | undefined;
  /** The page the message comes from, in the assistant's dock. */
  page: PageEntry | undefined;
  /** What the message before sent. */
  previous: SentContext | undefined;
}

export interface SystemContext {
  /** The block written before the message, exactly as Melious is given it. */
  context: string;
  /** What it sent, for the messages after it. */
  sent: SentContext;
}

/** A conversation's secret: the name its system context is tagged with, random per conversation. */
export function newSecret(): string {
  return randomBytes(8).toString('hex');
}

/** A block's source values, fingerprinted: a change in any of them is a change of the block. */
const fingerprint = (value: unknown): string =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);

function typeElement(entry: EntityTypeEntry): string {
  return `<type${attributesOf({
    id: entry.id,
    name: entry.name,
    plural: entry.plural,
    parent: entry.parent,
    files: entry.file ? 'yes' : undefined,
    operations: entry.operations.join(', '),
    providers: entry.providers.join(', '),
  })}/>`;
}

function entityTypesElement(revision: number, types: readonly string[]): string {
  const open = `<entity_types${attributesOf({ revision: String(revision) })}`;
  return types.length === 0 ? `${open}/>` : `${open}>\n${types.join('\n')}\n</entity_types>`;
}

function skillsElement(revision: number, skills: readonly string[]): string {
  const open = `<skills${attributesOf({ revision: String(revision) })}`;
  return skills.length === 0 ? `${open}/>` : `${open}>\n${skills.join('\n')}\n</skills>`;
}

const skillElement = ({ name, description, path }: SkillEntry) =>
  `<skill${attributesOf({ name, path })}>${escapeBody(description)}</skill>`;

/** A file of memory as named to the model: whole when it is given, else as changed. */
function partElement({ name, revision, content }: MemoryPart): string {
  const open = `<part${attributesOf({ name, revision: String(revision) })}`;
  if (content === undefined) return `${open} updated/>`;
  return `${open} loaded>\n${escapeBody(content)}\n</part>`;
}

const deletedPart = (name: string) => `<part${attributesOf({ name })} deleted/>`;

const memoryElement = (parts: readonly string[]) => `<memory>\n${parts.join('\n')}\n</memory>`;

/** The persona while the memory has never been read. */
const fallbackMemory = () =>
  memoryElement([
    `<part${attributesOf({ name: MEMORY_PERSONA_FILE })} loaded>\n${escapeBody(DEFAULT_PERSONA)}\n</part>`,
  ]);

/** A file kept from the message before: its element is stored only by the message that sent it. */
const unchanged = ({ revision, stamp }: SentMemoryFile): SentMemoryFile => ({ revision, stamp });

/**
 * The memory block of a message: the files that changed since the message before, and those gone;
 * none when nothing did. A memory that can't be read leaves what was known.
 */
function memoryBlock(
  memory: MemoryState | 'unavailable',
  before: SentContext['memory'],
): { sent: SentContext['memory']; block: string | undefined } {
  if (memory === 'unavailable') {
    if (!before) return { sent: undefined, block: fallbackMemory() };
    const sent = Object.fromEntries(
      Object.entries(before).map(([name, file]) => [name, unchanged(file)]),
    );
    return { sent, block: undefined };
  }
  const sent = new Map<string, SentMemoryFile>();
  const changed: string[] = [];
  for (const part of memory.parts) {
    const { name, revision, stamp } = part;
    const known = before?.[name];
    if (known?.stamp === stamp) {
      sent.set(name, unchanged(known));
      continue;
    }
    const element = partElement(part);
    sent.set(name, { revision, stamp, element });
    changed.push(element);
  }
  for (const name of Object.keys(before ?? {})) {
    if (!sent.has(name)) changed.push(deletedPart(name));
  }
  return {
    sent: Object.fromEntries(sent),
    block: changed.length > 0 ? memoryElement(changed) : undefined,
  };
}

/**
 * A block sent only when it changed since the message before: `source` tells whether it did, and
 * `render` writes it at its new revision. Unchanged, it is left out and keeps its entry.
 */
function changedBlock(
  before: SentBlock | undefined,
  source: unknown,
  render: (revision: number) => string,
): SentBlock {
  const print = fingerprint(source);
  if (before?.fingerprint === print) return { revision: before.revision, fingerprint: print };
  const revision = (before?.revision ?? 0) + 1;
  return { revision, fingerprint: print, block: render(revision) };
}

/** A block the computer did not tell of this time: what was known stands. */
const kept = (before: SentBlock | undefined) =>
  before && { revision: before.revision, fingerprint: before.fingerprint };

/**
 * The system context of a message, written before its text in the same user turn. The person and
 * the page are written with every message; each other block is written only when it changed since
 * the message before (`previous`). One that didn't is left out, and the message keeps its entry
 * (`sent`). Gaining or losing a computer writes the skills again.
 */
export function systemContextFor({
  secret,
  now,
  user,
  memory,
  skills,
  entityTypes,
  page,
  previous,
}: SystemContextOptions): SystemContext {
  const hasComputer = skills !== undefined;
  const sent: SentContext = { computer: hasComputer };
  const blocks: string[] = [];
  const add = (entry: SentBlock | undefined) => {
    if (entry?.block) blocks.push(entry.block);
    return entry;
  };

  // Who writes: `admin` is there only for an administrator of the platform's apps.
  const administrator = user.administrator ? ' admin' : '';
  blocks.push(`<user${attributesOf({ name: user.name, email: user.email })}${administrator}/>`);

  const held = memoryBlock(memory, previous?.memory);
  if (held.sent) sent.memory = held.sent;
  if (held.block) blocks.push(held.block);

  // Unknown now (the core did not answer): what was known stays, and nothing is known yet otherwise.
  if (entityTypes === 'unavailable') {
    if (previous?.entityTypes) sent.entityTypes = kept(previous.entityTypes);
    else blocks.push('<entity_types status="unavailable"/>');
  } else if (entityTypes) {
    const rendered = entityTypes.map(typeElement);
    sent.entityTypes = add(
      changedBlock(previous?.entityTypes, rendered, (revision) =>
        entityTypesElement(revision, rendered),
      ),
    );
  }

  // A computer gained or lost: what the history gives of the skills no longer stands.
  const before = previous?.computer === hasComputer ? previous.skills : undefined;
  if (skills === 'unavailable') {
    sent.skills = kept(before);
  } else if (skills) {
    const rendered = skills.map(skillElement);
    sent.skills = add(
      changedBlock(before, rendered, (revision) => skillsElement(revision, rendered)),
    );
  }

  // The page is what the dock shows now: sent with every message written from it, never kept.
  if (page) {
    const attributes = attributesOf({ app: page.app, url: page.url, title: page.title });
    blocks.push(`<page${attributes}>\n${escapeBody(JSON.stringify(page.data, null, 1))}\n</page>`);
  }

  const tag = `system_context_${secret}`;
  const context = [
    `<${tag}${attributesOf({ now: now.toISOString() })}>`,
    ...blocks,
    `</${tag}>`,
  ].join('\n');
  return { context, sent };
}

/** The first element of `context` of this name, whole. */
function elementOf(context: string, name: string): string | undefined {
  // A body never holds a closing tag (`escapeBody`), so the first one closes the element.
  return new RegExp(`<${name}(?: [^\\n]*)?/>|<${name}[ >][\\s\\S]*?</${name}>`).exec(context)?.[0];
}

/**
 * The system context of the first message sent verbatim of a compacted path, written again in
 * full: the messages its blocks were sent with, or were diffs of, are no longer sent. `sent` is
 * what that message and those before it left, the nearest first, so it is the same at every
 * request: each block as last sent at that point, the profile whole.
 */
export function fullContextOf(context: string, sent: readonly SentContext[]): string {
  const [own] = sent;
  if (!context || !own) return context;
  const lines = context.split('\n');
  const latest = (of: (entry: SentContext) => string | undefined) => {
    for (const entry of sent) {
      const found = of(entry);
      if (found !== undefined) return found;
    }
    return undefined;
  };
  // Skills sent before the computer came or went no longer stand.
  const changedAt = sent.findIndex((entry) => entry.computer !== own.computer);
  const sinceThen = changedAt === -1 ? sent : sent.slice(0, changedAt);
  const skills = sinceThen.map((entry) => entry.skills?.block).find(Boolean);
  const parts = Object.entries(own.memory ?? {}).flatMap(
    ([name, { stamp }]) =>
      latest((entry) => {
        const file = entry.memory?.[name];
        return file?.stamp === stamp ? file.element : undefined;
      }) ?? [],
  );
  return [
    lines[0],
    elementOf(context, 'user'),
    parts.length > 0 ? memoryElement(parts) : elementOf(context, 'memory'),
    latest((entry) => entry.entityTypes?.block) ?? elementOf(context, 'entity_types'),
    skills,
    elementOf(context, 'page'),
    lines.at(-1),
  ]
    .filter((part) => part !== undefined)
    .join('\n');
}

/** A stored context without what only a computer gives: for a conversation that has none now. */
export function withoutComputerBlocks(context: string): string {
  return context
    .replace(/\n<skills(?: [^\n]*)?\/>/g, '')
    .replace(/\n<skills[ >][\s\S]*?<\/skills>/g, '');
}
