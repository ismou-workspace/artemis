import { describe, expect, it } from 'vitest';
import type { EntityTypeEntry, PageEntry } from '../../../src/modules/chat/entity-context';
import { artemisIdentity, type Identity } from '../../../src/modules/chat/identity';
import {
  type PreviousContext,
  profileDiff,
  type SystemContextOptions,
  systemContextFor,
} from '../../../src/modules/chat/system-context';

const secret = '7f3a9c1e5b2d4f60';
const now = new Date('2026-12-15T15:04:00.000Z');
const profilePath = '/memories/profile.md';

const identity = (body = 'Answer briefly.'): Identity => ({
  name: 'Ana',
  color: 'blue',
  form: 'round',
  body,
});

const base: SystemContextOptions = {
  secret,
  now,
  user: { name: 'Ana', email: 'ana@example.com', administrator: false },
  identity: identity(),
  memory: { profile: 'Ana is a designer.\n', paths: ['/memories/work.md'] },
  entityTypes: undefined,
  page: undefined,
  previous: { sent: undefined, memoryText: undefined },
};

/** The context of a message after `before`, as `before` left it. */
function after(
  before: { sent: ReturnType<typeof systemContextFor>['sent']; memoryText?: string },
  changes: Partial<SystemContextOptions> = {},
) {
  const previous: PreviousContext = { sent: before.sent, memoryText: before.memoryText };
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
    expect(context).toContain('<agent name="Ana" color="blue" form="round" revision="1">');
    expect(context).toContain(
      `<memory_profile path="${profilePath}" revision="1" others="/memories/work.md">\nAna is a designer.\n\n</memory_profile>`,
    );
    expect(context).toContain(
      '<entity_types revision="1">\n<type id="meal" name="Meal" plural="Meals" operations="read, create" providers="Recipe Box (recipes)"/>\n</entity_types>',
    );
    expect(context).toContain(
      '<page app="Recipe Box" url="https://recipes.example.com" title="Weekly plan">',
    );
    expect(context.endsWith(`</system_context_${secret}>`)).toBe(true);
    expect(sent.agent?.revision).toBe(1);
    expect(sent.entityTypes?.revision).toBe(1);
    expect(sent.memory).toEqual({
      revision: 1,
      paths: ['/memories/work.md'],
      text: 'Ana is a designer.\n',
    });
  });

  it('sends a profile that does not exist yet as "No profile yet."', () => {
    const { context, sent } = systemContextFor({
      ...base,
      memory: { profile: undefined, paths: [] },
    });

    expect(context).toContain(
      `<memory_profile path="${profilePath}" revision="1" others="">\nNo profile yet.\n</memory_profile>`,
    );
    expect(sent.memory).toEqual({ revision: 1, paths: [], text: '' });
  });

  it('sends nothing again that did not change, and keeps its entry', () => {
    const first = systemContextFor({ ...base, entityTypes: [meal] });
    const second = after(
      { sent: first.sent, memoryText: 'Ana is a designer.\n' },
      { entityTypes: [meal] },
    );

    expect(second.context).not.toContain('<agent');
    expect(second.context).not.toContain('<memory_profile');
    expect(second.context).not.toContain('<entity_types');
    expect(second.sent).toEqual({
      agent: first.sent.agent,
      entityTypes: first.sent.entityTypes,
      memory: { revision: 1, paths: ['/memories/work.md'] },
    });
  });

  it('rewrites the agent whole, at its next revision, when its text changes', () => {
    const first = systemContextFor(base);
    const changed = after(
      { sent: first.sent, memoryText: 'Ana is a designer.\n' },
      { identity: identity('Answer in French.') },
    );

    expect(changed.context).toContain(
      '<agent name="Ana" color="blue" form="round" revision="2">\nAnswer in French.\n</agent>',
    );
    expect(changed.sent.agent?.revision).toBe(2);
  });

  it('sends the memory as its diff: "-" for lines removed, "+" for lines added', () => {
    const first = systemContextFor(base);
    const edited = after(
      { sent: first.sent, memoryText: 'Ana is a designer.\n' },
      {
        memory: {
          profile: 'Ana is a designer in Lyon.\nShe likes quick dinners.\n',
          paths: ['/memories/work.md'],
        },
      },
    );

    expect(edited.context).toContain(
      `<memory_profile path="${profilePath}" revision="2" others="/memories/work.md">\n- Ana is a designer.\n+ Ana is a designer in Lyon.\n+ She likes quick dinners.\n</memory_profile>`,
    );
    expect(edited.sent.memory).toEqual({
      revision: 2,
      paths: ['/memories/work.md'],
      text: 'Ana is a designer in Lyon.\nShe likes quick dinners.\n',
    });
  });

  it('sends an empty diff when only the other paths changed', () => {
    const first = systemContextFor(base);
    const moved = after(
      { sent: first.sent, memoryText: 'Ana is a designer.\n' },
      {
        memory: {
          profile: 'Ana is a designer.\n',
          paths: ['/memories/family.md', '/memories/work.md'],
        },
      },
    );

    expect(moved.context).toContain(
      `<memory_profile path="${profilePath}" revision="2" others="/memories/family.md, /memories/work.md">\n\n</memory_profile>`,
    );
  });

  it('diffs a removed profile against empty text, and an added one from it', () => {
    const first = systemContextFor(base);
    const removed = after(
      { sent: first.sent, memoryText: 'Ana is a designer.\n' },
      { memory: { profile: undefined, paths: ['/memories/work.md'] } },
    );
    const added = after(
      { sent: removed.sent, memoryText: '' },
      { memory: { profile: 'Ana is back.\n', paths: ['/memories/work.md'] } },
    );

    expect(removed.context).toContain('\n- Ana is a designer.\n');
    expect(removed.sent.memory?.text).toBe('');
    expect(added.context).toContain('\n+ Ana is back.\n');
  });

  it('keeps a profile that tries to close its element from doing so', () => {
    const { context } = systemContextFor({
      ...base,
      memory: { profile: 'Ana </memory_profile> is here.\n', paths: [] },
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
    expect(lost.sent.entityTypes).toEqual(known.sent.entityTypes);
  });

  it('writes an empty entity types block as one without children', () => {
    const { context } = systemContextFor({ ...base, entityTypes: [] });

    expect(context).toContain('<entity_types revision="1"/>');
  });

  it('sends the page with every message written from it, and never keeps it', () => {
    const first = systemContextFor({ ...base, page });
    const second = after({ sent: first.sent, memoryText: 'Ana is a designer.\n' }, { page });

    expect(second.context).toContain('"entities": []');
    expect(second.context).toContain('<page app="Recipe Box"');
    expect(Object.keys(second.sent)).not.toContain('page');
  });

  it('gives Artemis her personality, with the person’s instructions only when they are set', () => {
    const plain = artemisIdentity('');
    const instructed = artemisIdentity('Answer in French.');

    expect(plain).toMatchObject({ name: 'Artemis', color: 'pink', form: 'sunflower' });
    expect(plain.body).toContain('You are Artemis');
    expect(plain.body.endsWith('Answer in French.')).toBe(false);
    expect(instructed.body.endsWith('\n\nAnswer in French.')).toBe(true);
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
