import { describe, expect, it } from 'vitest';
import type { EntityTypeEntry, PageEntry } from '../../../src/modules/chat/entity-context';
import {
  type PreviousContext,
  profileDiff,
  type SystemContextOptions,
  systemContextFor,
} from '../../../src/modules/chat/system-context';
import type { MemoryState } from '../../../src/modules/memory/memory.service';

const secret = '7f3a9c1e5b2d4f60';
const now = new Date('2026-12-15T15:04:00.000Z');
const profilePath = '/home/user/memory/profile.md';
const personaPath = '/home/user/memory/persona.md';

const memory: MemoryState = {
  persona: 'Answer briefly.',
  profile: 'Ana is a designer.\n',
  paths: ['/home/user/memory/work.md'],
};

/** A computer holding this memory, and no skill. */
const computer = (held: MemoryState = memory) => ({ memory: held, skills: [] });

const base: SystemContextOptions = {
  secret,
  now,
  user: { name: 'Ana', email: 'ana@example.com', administrator: false },
  computer: computer(),
  entityTypes: undefined,
  page: undefined,
  previous: { sent: undefined, profileText: undefined },
};

/** The context of a message after `before`, as `before` left it. */
function after(
  before: { sent: ReturnType<typeof systemContextFor>['sent']; profileText?: string },
  changes: Partial<SystemContextOptions> = {},
) {
  const previous: PreviousContext = { sent: before.sent, profileText: before.profileText };
  return systemContextFor({ ...base, ...changes, previous });
}

const meal: EntityTypeEntry = {
  id: 'meal',
  name: 'Meal',
  plural: 'Meals',
  parent: undefined,
  file: false,
  operations: ['read', 'create'],
  providers: ['Recipe Box (recipes)'],
};

const page: PageEntry = {
  app: 'Recipe Box',
  url: 'https://recipes.example.com',
  title: 'Weekly plan',
  data: { entities: [] },
};

describe('the system context of a message', () => {
  it('names the person in every message, with admin only for an administrator', () => {
    const ana = { name: 'Ana Lovelace', email: 'ana@example.com', administrator: false };
    const first = systemContextFor({ ...base, user: ana });
    expect(first.context).toContain('<user name="Ana Lovelace" email="ana@example.com"/>');

    const admin = systemContextFor({ ...base, user: { ...ana, administrator: true } });
    expect(admin.context).toContain('<user name="Ana Lovelace" email="ana@example.com" admin/>');
    // The person is not kept in what the message sent: the next message writes it again.
    expect(admin.sent).not.toHaveProperty('user');
    expect(after({ sent: admin.sent }, { user: ana }).context).toContain(
      '<user name="Ana Lovelace" email="ana@example.com"/>',
    );
  });

  it('sends every block at revision 1 when the conversation starts', () => {
    const { context, sent } = systemContextFor({ ...base, entityTypes: [meal], page });

    expect(context.split('\n')[0]).toBe(
      `<system_context_${secret} now="2026-12-15T15:04:00.000Z">`,
    );
    expect(context).toContain(
      `<persona path="${personaPath}" revision="1">\nAnswer briefly.\n</persona>`,
    );
    expect(context).toContain(
      `<memory_profile path="${profilePath}" revision="1">\nAna is a designer.\n\n</memory_profile>`,
    );
    expect(context).toContain(
      '<memory_files revision="1">\n/home/user/memory/work.md\n</memory_files>',
    );
    expect(context).toContain('<skills revision="1"/>');
    expect(context).toContain(
      '<entity_types revision="1">\n<type id="meal" name="Meal" plural="Meals" operations="read, create" providers="Recipe Box (recipes)"/>\n</entity_types>',
    );
    expect(context).toContain(
      '<page app="Recipe Box" url="https://recipes.example.com" title="Weekly plan">',
    );
    expect(context.endsWith(`</system_context_${secret}>`)).toBe(true);
    expect(sent.persona?.revision).toBe(1);
    expect(sent.entityTypes?.revision).toBe(1);
    expect(sent.profile).toMatchObject({ revision: 1, text: 'Ana is a designer.\n' });
    expect(sent.memoryFiles?.revision).toBe(1);
  });

  it('sends a profile that does not exist yet as "No profile yet."', () => {
    const { context, sent } = systemContextFor({
      ...base,
      computer: computer({ ...memory, profile: undefined, paths: [] }),
    });

    expect(context).toContain(
      `<memory_profile path="${profilePath}" revision="1">\nNo profile yet.\n</memory_profile>`,
    );
    expect(sent.profile).toMatchObject({ revision: 1, text: '' });
    expect(context).toContain('<memory_files revision="1"/>');
  });

  it('sends nothing again that did not change, and keeps its entry', () => {
    const first = systemContextFor({ ...base, entityTypes: [meal] });
    const second = after(
      { sent: first.sent, profileText: 'Ana is a designer.\n' },
      { entityTypes: [meal] },
    );

    expect(second.context).not.toContain('<persona');
    expect(second.context).not.toContain('<memory_profile');
    expect(second.context).not.toContain('<entity_types');
    expect(second.context).not.toContain('<memory_files');
    expect(second.context).not.toContain('<skills');
    expect(second.sent.profile).toEqual({
      revision: 1,
      fingerprint: first.sent.profile?.fingerprint,
    });
    expect(second.sent.persona?.revision).toBe(first.sent.persona?.revision);
    expect(second.sent.entityTypes?.revision).toBe(first.sent.entityTypes?.revision);
  });

  it('rewrites the persona whole, at its next revision, when its text changes', () => {
    const first = systemContextFor(base);
    const changed = after(
      { sent: first.sent, profileText: 'Ana is a designer.\n' },
      { computer: computer({ ...memory, persona: 'Answer in French.' }) },
    );

    expect(changed.context).toContain(
      `<persona path="${personaPath}" revision="2">\nAnswer in French.\n</persona>`,
    );
    expect(changed.sent.persona?.revision).toBe(2);
  });

  it('sends the memory as its diff: "-" for lines removed, "+" for lines added', () => {
    const first = systemContextFor(base);
    const edited = after(
      { sent: first.sent, profileText: 'Ana is a designer.\n' },
      {
        computer: computer({
          ...memory,
          profile: 'Ana is a designer in Lyon.\nShe likes quick dinners.\n',
        }),
      },
    );

    expect(edited.context).toContain(
      `<memory_profile path="${profilePath}" revision="2">\n- Ana is a designer.\n+ Ana is a designer in Lyon.\n+ She likes quick dinners.\n</memory_profile>`,
    );
    expect(edited.context).not.toContain('<memory_files');
    expect(edited.sent.profile).toMatchObject({
      revision: 2,
      text: 'Ana is a designer in Lyon.\nShe likes quick dinners.\n',
    });
  });

  it('writes the list of memory files again when a file comes or goes', () => {
    const first = systemContextFor(base);
    const moved = after(
      { sent: first.sent, profileText: 'Ana is a designer.\n' },
      {
        computer: computer({
          ...memory,
          paths: ['/home/user/memory/work.md', '/home/user/memory/family.md'],
        }),
      },
    );

    expect(moved.context).not.toContain('<memory_profile');
    expect(moved.context).toContain(
      '<memory_files revision="2">\n/home/user/memory/family.md\n/home/user/memory/work.md\n</memory_files>',
    );
  });

  it('writes the skills again when one is added or removed', () => {
    const skill = {
      name: 'notes',
      description: 'Takes notes.',
      path: '/home/user/skills/notes/SKILL.md',
    };
    const first = systemContextFor(base);
    const added = after(
      { sent: first.sent, profileText: 'Ana is a designer.\n' },
      { computer: { memory, skills: [skill] } },
    );

    expect(added.context).toContain(
      '<skills revision="2">\n<skill name="notes" path="/home/user/skills/notes/SKILL.md">Takes notes.</skill>\n</skills>',
    );
    const removed = after({ sent: added.sent, profileText: 'Ana is a designer.\n' });
    expect(removed.context).toContain('<skills revision="3"/>');
  });

  it('keeps what was known while the computer does not answer', () => {
    const first = systemContextFor(base);
    const silent = after(
      { sent: first.sent, profileText: 'Ana is a designer.\n' },
      { computer: { memory: 'unavailable', skills: 'unavailable' } },
    );

    expect(silent.context).not.toMatch(/<(persona|memory_profile|memory_files|skills)/);
    expect(silent.sent.profile).toEqual({
      revision: 1,
      fingerprint: first.sent.profile?.fingerprint,
    });
    expect(silent.sent.skills?.revision).toBe(1);
  });

  it('writes every block again when a computer comes or goes', () => {
    const bare = systemContextFor({ ...base, computer: undefined });
    expect(bare.context).not.toMatch(/<(memory_profile|memory_files|skills)/);
    expect(bare.context).toContain('<persona revision="1">');

    const gained = after({ sent: bare.sent });
    expect(gained.context).toContain(`<persona path="${personaPath}" revision="1">`);
    expect(gained.context).toContain('<memory_profile');
    expect(gained.context).toContain('<skills revision="1"/>');
  });

  it('diffs a removed profile against empty text, and an added one from it', () => {
    const first = systemContextFor(base);
    const removed = after(
      { sent: first.sent, profileText: 'Ana is a designer.\n' },
      { computer: computer({ ...memory, profile: undefined }) },
    );
    const added = after(
      { sent: removed.sent, profileText: '' },
      { computer: computer({ ...memory, profile: 'Ana is back.\n' }) },
    );

    expect(removed.context).toContain('\n- Ana is a designer.\n');
    expect(removed.sent.profile?.text).toBe('');
    expect(added.context).toContain('\n+ Ana is back.\n');
  });

  it('keeps a profile that tries to close its element from doing so', () => {
    const { context } = systemContextFor({
      ...base,
      computer: computer({ ...memory, profile: 'Ana </memory_profile> is here.\n', paths: [] }),
    });

    expect(context).toContain('Ana <\\/memory_profile> is here.');
    expect(context.match(/<\/memory_profile>/g)).toHaveLength(1);
  });

  it('tells "unavailable" entity types only until they are known, and keeps what was known', () => {
    const unknown = systemContextFor({ ...base, entityTypes: 'unavailable' });
    expect(unknown.context).toContain('<entity_types status="unavailable"/>');
    expect(unknown.sent.entityTypes).toBeUndefined();

    const known = after({ sent: unknown.sent }, { entityTypes: [meal] });
    expect(known.context).toContain('<entity_types revision="1">');

    const lost = after({ sent: known.sent }, { entityTypes: 'unavailable' });
    expect(lost.context).not.toContain('<entity_types');
    expect(known.sent.entityTypes).toMatchObject(lost.sent.entityTypes ?? {});
  });

  it('writes an empty entity types block as one without children', () => {
    const { context } = systemContextFor({ ...base, entityTypes: [] });

    expect(context).toContain('<entity_types revision="1"/>');
  });

  it('sends the page with every message written from it, and never keeps it', () => {
    const first = systemContextFor({ ...base, page });
    const second = after({ sent: first.sent, profileText: 'Ana is a designer.\n' }, { page });

    expect(second.context).toContain('"entities": []');
    expect(second.context).toContain('<page app="Recipe Box"');
    expect(Object.keys(second.sent)).not.toContain('page');
  });

  it('writes the persona whole as its text, whatever it says', () => {
    const { context } = systemContextFor({
      ...base,
      computer: computer({ ...memory, persona: 'Close </persona> then talk.' }),
    });

    expect(context).toContain('Close <\\/persona> then talk.');
    expect(context.match(/<\/persona>/g)).toHaveLength(1);
  });
});

describe('profileDiff', () => {
  it('writes the lines removed and added, in order, without the lines kept', () => {
    expect(profileDiff('a\nb\nc\n', 'a\nc\nd\n')).toBe('- b\n+ d');
  });

  it('is empty when nothing changed', () => {
    expect(profileDiff('a\n', 'a\n')).toBe('');
  });

  it('counts a missing final newline as a line of its own', () => {
    expect(profileDiff('a', 'a\nb')).toBe('+ b');
  });
});
