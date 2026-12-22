import { createHash, randomBytes } from 'node:crypto';
import { MEMORY_PERSONA_PATH, MEMORY_PROFILE_PATH } from '@ismou-workspace/artemis-contracts';
import { diffLines } from 'diff';
import type { SentContext } from '../conversations/message-content';
import type { MemoryState } from '../memory/memory.service';
import { DEFAULT_PERSONA } from '../memory/persona';
import type { EntityTypeEntry, PageEntry } from './entity-context';
import { attributesOf, escapeBody } from './xml';

/** The message before, as far as the system context goes. */
export interface PreviousContext {
  /** What the message before sent. */
  sent: SentContext | undefined;
  /** The profile text the memory was last sent with, when some message sent it. */
  memoryText: string | undefined;
}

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
  /**
   * The person's memory: `'unavailable'` when their computer did not answer, `undefined` when they
   * have none (the default persona stands, and there is no memory).
   */
  memory: MemoryState | 'unavailable' | undefined;
  /** The entity types the person reaches; `'unavailable'` when the core did not answer; `undefined` without entity tools. */
  entityTypes: EntityTypeEntry[] | 'unavailable' | undefined;
  /** The page the message comes from, in the assistant's dock. */
  page: PageEntry | undefined;
  previous: PreviousContext;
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

/** A text whose last line ends like the others, so a line without a newline is a line too. */
const withNewline = (text: string) => (text === '' || text.endsWith('\n') ? text : `${text}\n`);

/**
 * A profile's change, as git writes it: `- ` for each line removed and `+ ` for each added, in
 * order, without the lines kept.
 */
export function profileDiff(before: string, after: string): string {
  return diffLines(withNewline(before), withNewline(after))
    .flatMap((change) => {
      if ((!change.added && !change.removed) || change.value === '') return [];
      const marker = change.added ? '+ ' : '- ';
      return change.value
        .replace(/\n$/, '')
        .split('\n')
        .map((line) => `${marker}${line}`);
    })
    .join('\n');
}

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

/**
 * The system context of a message, written before its text in the same user turn. The person and
 * the page are written with every message; each other block carries its revision and is written
 * only when it changed since the message before (`previous`). One that didn't is left out, and the
 * message keeps its entry (`sent`).
 */
export function systemContextFor({
  secret,
  now,
  user,
  memory,
  entityTypes,
  page,
  previous,
}: SystemContextOptions): SystemContext {
  const base = previous.sent;
  const sent: SentContext = {};
  const blocks: string[] = [];

  // Who writes: `admin` is there only for an administrator of the platform's apps.
  const administrator = user.administrator ? ' admin' : '';
  blocks.push(`<user${attributesOf({ name: user.name, email: user.email })}${administrator}/>`);

  // The persona is written whole when it changes: there is no diff of an instruction.
  const known = typeof memory === 'object' ? memory : undefined;
  if (memory === 'unavailable' && base?.persona) {
    sent.persona = base.persona;
  } else {
    const persona = known?.persona ?? DEFAULT_PERSONA;
    const print = fingerprint(persona);
    if (base?.persona?.fingerprint === print) {
      sent.persona = base.persona;
    } else {
      const revision = (base?.persona?.revision ?? 0) + 1;
      sent.persona = { revision, fingerprint: print };
      const attributes = attributesOf({
        path: known && MEMORY_PERSONA_PATH,
        revision: String(revision),
      });
      blocks.push(`<persona${attributes}>\n${escapeBody(persona)}\n</persona>`);
    }
  }

  // Unknown now (the core did not answer): what was known stays, and nothing is known yet otherwise.
  if (entityTypes === 'unavailable') {
    if (base?.entityTypes) sent.entityTypes = base.entityTypes;
    else blocks.push('<entity_types status="unavailable"/>');
  } else if (entityTypes) {
    const rendered = entityTypes.map(typeElement);
    const print = fingerprint(rendered);
    if (base?.entityTypes?.fingerprint === print) {
      sent.entityTypes = base.entityTypes;
    } else {
      const revision = (base?.entityTypes?.revision ?? 0) + 1;
      sent.entityTypes = { revision, fingerprint: print };
      blocks.push(entityTypesElement(revision, rendered));
    }
  }

  // The profile is sent whole the first time, then as its diff; the other paths ride along. Without
  // an answer from the computer, what was known stays.
  const memoryBase = base?.memory;
  if (!known) {
    if (memory === 'unavailable' && memoryBase) {
      sent.memory = { revision: memoryBase.revision, paths: memoryBase.paths };
    }
  } else {
    const profile = known.profile ?? '';
    const paths = [...known.paths].sort();
    const baseProfile = previous.memoryText ?? '';
    const memoryChanged =
      memoryBase === undefined ||
      baseProfile !== profile ||
      memoryBase.paths.join('\n') !== paths.join('\n');
    if (memoryBase && !memoryChanged) {
      sent.memory = { revision: memoryBase.revision, paths: memoryBase.paths };
    } else {
      const revision = (memoryBase?.revision ?? 0) + 1;
      sent.memory = { revision, paths, text: profile };
      const body = memoryBase
        ? profileDiff(baseProfile, profile)
        : (known.profile ?? 'No profile yet.');
      const attributes = attributesOf({
        path: MEMORY_PROFILE_PATH,
        revision: String(revision),
        others: paths.join(', '),
      });
      blocks.push(`<memory_profile${attributes}>\n${escapeBody(body)}\n</memory_profile>`);
    }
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
