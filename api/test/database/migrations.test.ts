import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { sql } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { openArtemisDatabase } from '../../src/database/artemis-database';

const MIGRATIONS = resolve(import.meta.dirname, '../../drizzle');

interface Journal {
  entries: { idx: number; tag: string }[];
}

const folders: string[] = [];

afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

/** A migrations folder with the migrations whose index is at most `last`, as the journal lists them. */
function migrationsUpTo(last: number): string {
  const folder = mkdtempSync(join(tmpdir(), 'artemis-migrations-'));
  folders.push(folder);
  mkdirSync(join(folder, 'meta'));
  const journal = JSON.parse(
    readFileSync(join(MIGRATIONS, 'meta/_journal.json'), 'utf8'),
  ) as Journal;
  const entries = journal.entries.filter((entry) => entry.idx <= last);
  writeFileSync(join(folder, 'meta/_journal.json'), JSON.stringify({ ...journal, entries }));
  for (const { tag } of entries)
    copyFileSync(join(MIGRATIONS, `${tag}.sql`), join(folder, `${tag}.sql`));
  return folder;
}

/** The database's tables, and its conversations' and preferences' columns. */
function shapeOf(database: ReturnType<typeof openArtemisDatabase>['database']) {
  const tables = database
    .all<{ name: string }>(sql`SELECT name FROM sqlite_master WHERE type = 'table'`)
    .map(({ name }) => name);
  const columnsOf = (table: string) =>
    database
      .all<{ name: string }>(sql.raw(`SELECT name FROM pragma_table_info('${table}')`))
      .map(({ name }) => name);
  return {
    tables,
    conversations: columnsOf('conversations'),
    preferences: columnsOf('account_preferences'),
  };
}

function databaseFile(): string {
  const folder = mkdtempSync(join(tmpdir(), 'artemis-database-'));
  folders.push(folder);
  return join(folder, 'artemis.db');
}

describe('database migrations', () => {
  it('create the whole schema on an empty database', () => {
    const { database, close } = openArtemisDatabase({
      databasePath: databaseFile(),
      migrationsFolder: MIGRATIONS,
    });
    const { tables, conversations } = shapeOf(database);
    close();

    expect(tables).toEqual(expect.arrayContaining(['conversations', 'messages']));
    expect(tables).not.toContain('agents');
    expect(conversations).toEqual(expect.arrayContaining(['is_main']));
    expect(conversations).not.toContain('agent_id');
  });

  it('turn the agents of a database at 0010 into side conversations named after them', () => {
    const path = databaseFile();
    const before = openArtemisDatabase({
      databasePath: path,
      migrationsFolder: migrationsUpTo(10),
    });
    before.database.run(sql`
      INSERT INTO agents (
        id, account_id, name, color, form, instructions, conversation_id, created_at, updated_at
      ) VALUES (
        'agent-1', 'ada', 'Engineer', 'violet', 'star', 'Be brief.', 'conversation-1', 1, 1
      )
    `);
    before.database.run(sql`
      INSERT INTO conversations (
        id, account_id, title, agent_id, system_prompt, secret, tools, skills, active_leaf_id,
        unread, created_at, updated_at
      ) VALUES (
        'conversation-1', 'ada', NULL, 'agent-1', 'Be kind.', NULL, '[]', '[]', NULL, 0, 1, 1
      ), (
        'conversation-2', 'ada', 'Lisbon', NULL, 'Be kind.', NULL, '[]', '[]', NULL, 0, 2, 2
      )
    `);
    before.database.run(sql`
      INSERT INTO messages (id, conversation_id, author, content, created_at)
      VALUES ('message-1', 'conversation-1', 'person', '{"text":"Hi"}', 1)
    `);
    before.database.run(sql`
      INSERT INTO account_preferences (account_id, instructions, memory, developer_mode, updated_at)
      VALUES ('ada', 'Be brief.', 1, 1, 1)
    `);
    before.close();

    const after = openArtemisDatabase({ databasePath: path, migrationsFolder: MIGRATIONS });
    const { tables, conversations, preferences } = shapeOf(after.database);
    const kept = after.database.all<{ id: string; title: string; is_main: number }>(
      sql`SELECT id, title, is_main FROM conversations ORDER BY id`,
    );
    const messages = after.database.all<{ id: string }>(sql`SELECT id FROM messages`);
    const developerMode = after.database.all<{ developer_mode: number }>(
      sql`SELECT developer_mode FROM account_preferences`,
    );
    after.close();

    expect(tables).not.toContain('agents');
    expect(conversations).not.toContain('agent_id');
    expect(preferences).not.toContain('instructions');
    expect(kept).toEqual([
      { id: 'conversation-1', title: 'Engineer', is_main: 0 },
      { id: 'conversation-2', title: 'Lisbon', is_main: 0 },
    ]);
    expect(messages).toEqual([{ id: 'message-1' }]);
    expect(developerMode).toEqual([{ developer_mode: 1 }]);
  });

  it('keep one main conversation per account', () => {
    const { database, close } = openArtemisDatabase({
      databasePath: databaseFile(),
      migrationsFolder: MIGRATIONS,
    });
    const insertMain = (id: string, accountId: string) =>
      database.run(sql`
        INSERT INTO conversations (
          id, account_id, is_main, system_prompt, tools, skills, unread, created_at, updated_at
        ) VALUES (${id}, ${accountId}, 1, '', '[]', '[]', 0, 1, 1)
      `);
    try {
      insertMain('main-ada', 'ada');
      insertMain('main-grace', 'grace');

      expect(() => insertMain('second-main-ada', 'ada')).toThrow();
    } finally {
      close();
    }
  });
});
