import { createHash, randomBytes } from 'node:crypto';
import { MEMORY_PERSONA_PATH, MEMORY_PROFILE_PATH } from '@ismou-workspace/artemis-contracts';
import { diffLines } from 'diff';
import type { SentBlock, SentContext } from '../conversations/message-content';
import type { MemoryState } from '../memory/memory.service';
import { DEFAULT_PERSONA } from '../memory/persona';
import type { SkillEntry } from '../skills/skill.service';
import type { EntityTypeEntry, PageEntry } from './entity-context';
import { attributesOf, escapeBody } from './xml';

/** The message before, as far as the system context goes. */
export interface PreviousContext {
  /** What the message before sent. */
  sent: SentContext | undefined;
  /** The profile as it was last sent, when some message sent it. */
  profileText: string | undefined;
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
   * What the person's computer holds; `undefined` when they have none (the default persona
   * stands, and there is neither memory nor skills).
   */
  computer: ComputerState | undefined;
  /** The entity types the person reaches; `'unavailable'` when the core did not answer; `undefined` without entity tools. */
  entityTypes: EntityTypeEntry[] | 'unavailable' | undefined;
  /** The page the message comes from, in the assistant's dock. */
  page: PageEntry | undefined;
  previous: PreviousContext;
}

/** The memory and the skills of a computer, each `'unavailable'` when it did not answer. */
export interface ComputerState {
  memory: MemoryState | 'unavailable';
  skills: SkillEntry[] | 'unavailable';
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

function memoryFilesElement(revision: number, paths: readonly string[]): string {
  const open = `<memory_files${attributesOf({ revision: String(revision) })}`;
  return paths.length === 0
    ? `${open}/>`
    : `${open}>\n${escapeBody(paths.join('\n'))}\n</memory_files>`;
}

function skillsElement(revision: number, skills: readonly string[]): string {
  const open = `<skills${attributesOf({ revision: String(revision) })}`;
  return skills.length === 0 ? `${open}/>` : `${open}>\n${skills.join('\n')}\n</skills>`;
}

const skillElement = ({ name, description, path }: SkillEntry) =>
  `<skill${attributesOf({ name, path })}>${escapeBody(description)}</skill>`;

function personaElement(revision: number, persona: string, path: string | undefined): string {
  const attributes = attributesOf({ path, revision: String(revision) });
  return `<persona${attributes}>\n${escapeBody(persona)}\n</persona>`;
}

function profileElement(revision: number, body: string): string {
  const attributes = attributesOf({ path: MEMORY_PROFILE_PATH, revision: String(revision) });
  return `<memory_profile${attributes}>\n${escapeBody(body)}\n</memory_profile>`;
}

const NO_PROFILE = 'No profile yet.';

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
 * the page are written with every message; each other block carries its revision and is written
 * only when it changed since the message before (`previous`). One that didn't is left out, and the
 * message keeps its entry (`sent`). Gaining or losing a computer writes them all again.
 */
export function systemContextFor({
  secret,
  now,
  user,
  computer,
  entityTypes,
  page,
  previous,
}: SystemContextOptions): SystemContext {
  const hasComputer = computer !== undefined;
  const before = previous.sent;
  const base = before && before.computer === hasComputer ? before : undefined;
  const sent: SentContext = { computer: hasComputer };
  const blocks: string[] = [];
  const add = (entry: SentBlock | undefined) => {
    if (entry?.block) blocks.push(entry.block);
    return entry;
  };

  // Who writes: `admin` is there only for an administrator of the platform's apps.
  const administrator = user.administrator ? ' admin' : '';
  blocks.push(`<user${attributesOf({ name: user.name, email: user.email })}${administrator}/>`);

  // The persona is written whole when it changes: there is no diff of an instruction. Without a
  // computer it is the default one, in no file.
  const memory = computer?.memory;
  if (memory === 'unavailable' && base?.persona) {
    sent.persona = kept(base.persona);
  } else {
    const persona = typeof memory === 'object' ? memory.persona : DEFAULT_PERSONA;
    const path = typeof memory === 'object' ? MEMORY_PERSONA_PATH : undefined;
    sent.persona = add(
      changedBlock(base?.persona, persona, (revision) => personaElement(revision, persona, path)),
    );
  }

  // Unknown now (the core did not answer): what was known stays, and nothing is known yet otherwise.
  if (entityTypes === 'unavailable') {
    if (before?.entityTypes) sent.entityTypes = kept(before.entityTypes);
    else blocks.push('<entity_types status="unavailable"/>');
  } else if (entityTypes) {
    const rendered = entityTypes.map(typeElement);
    // Entity types don't depend on the computer: its coming or going sends them again all the same,
    // since what a compaction or a removed block leaves must be whole.
    sent.entityTypes = add(
      changedBlock(base?.entityTypes, rendered, (revision) =>
        entityTypesElement(revision, rendered),
      ),
    );
  }

  // The profile is sent whole the first time, then as its diff. Without an answer from the
  // computer, what was known stays.
  if (memory === 'unavailable') {
    if (base?.profile) {
      sent.profile = { revision: base.profile.revision, fingerprint: base.profile.fingerprint };
    }
    sent.memoryFiles = kept(base?.memoryFiles);
  } else if (memory) {
    const profile = memory.profile ?? '';
    const print = fingerprint(profile);
    if (base?.profile?.fingerprint === print) {
      sent.profile = { revision: base.profile.revision, fingerprint: print };
    } else {
      const revision = (base?.profile?.revision ?? 0) + 1;
      sent.profile = { revision, fingerprint: print, text: profile };
      const body = base?.profile
        ? profileDiff(previous.profileText ?? '', profile)
        : (memory.profile ?? NO_PROFILE);
      blocks.push(profileElement(revision, body));
    }
    const paths = [...memory.paths].sort();
    sent.memoryFiles = add(
      changedBlock(base?.memoryFiles, paths, (revision) => memoryFilesElement(revision, paths)),
    );
  }

  const skills = computer?.skills;
  if (skills === 'unavailable') {
    sent.skills = kept(base?.skills);
  } else if (skills) {
    const rendered = skills.map(skillElement);
    sent.skills = add(
      changedBlock(base?.skills, rendered, (revision) => skillsElement(revision, rendered)),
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
      // Blocks sent before the computer came or went no longer stand.
      if (entry.computer !== own.computer) return undefined;
      const found = of(entry);
      if (found !== undefined) return found;
    }
    return undefined;
  };
  const profileText = latest((entry) => entry.profile?.text);
  return [
    lines[0],
    elementOf(context, 'user'),
    latest((entry) => entry.persona?.block),
    latest((entry) => entry.entityTypes?.block) ?? elementOf(context, 'entity_types'),
    own.profile && profileText !== undefined
      ? profileElement(own.profile.revision, profileText || NO_PROFILE)
      : undefined,
    latest((entry) => entry.memoryFiles?.block),
    latest((entry) => entry.skills?.block),
    elementOf(context, 'page'),
    lines.at(-1),
  ]
    .filter((part) => part !== undefined)
    .join('\n');
}

/** A stored context without what only a computer gives: for a conversation that has none now. */
export function withoutComputerBlocks(context: string): string {
  return context
    .replace(/\n<persona path=[\s\S]*?<\/persona>/g, '')
    .replace(/\n<(memory_profile|memory_files|skills)(?: [^\n]*)?\/>/g, '')
    .replace(/\n<(memory_profile|memory_files|skills)[ >][\s\S]*?<\/\1>/g, '');
}
