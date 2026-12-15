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

/** The database's tables, and its conversations' columns. */
function shapeOf(database: ReturnType<typeof openArtemisDatabase>['database']) {
  const tables = database
    .all<{ name: string }>(sql`SELECT name FROM sqlite_master WHERE type = 'table'`)
    .map(({ name }) => name);
  const columns = database
    .all<{ name: string }>(sql`SELECT name FROM pragma_table_info('conversations')`)
    .map(({ name }) => name);
  return { tables, columns };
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
    const { tables, columns } = shapeOf(database);
    close();

    expect(tables).toEqual(expect.arrayContaining(['agents', 'conversations', 'messages']));
    expect(tables).not.toEqual(expect.arrayContaining(['projects', 'project_files']));
    expect(columns).toEqual(expect.arrayContaining(['agent_id']));
    expect(columns).not.toEqual(
      expect.arrayContaining(['project_id', 'temporary', 'kept_alive_at']),
    );
  });

  it('bring a database at 0005 up to date, keeping its conversations and removing temporary ones', () => {
    const path = databaseFile();
    const before = openArtemisDatabase({
      databasePath: path,
      migrationsFolder: migrationsUpTo(5),
    });
    expect(shapeOf(before.database).tables).toEqual(
      expect.arrayContaining(['projects', 'project_files']),
    );
    before.database.run(sql`
      INSERT INTO conversations (
        id, account_id, title, project_id, effort, system_prompt, tools, temporary,
        kept_alive_at, active_leaf_id, created_at, updated_at
      ) VALUES (
        'conversation-1', 'ada', 'Lisbon', NULL, 'medium', 'Be kind.', '[]', NULL,
        NULL, NULL, 1, 1
      ), (
        'conversation-2', 'ada', 'Scratch', NULL, 'medium', 'Be kind.', '[]', 'hour',
        2, NULL, 2, 2
      )
    `);
    before.close();

    const after = openArtemisDatabase({ databasePath: path, migrationsFolder: MIGRATIONS });
    const { tables, columns } = shapeOf(after.database);
    const kept = after.database.all<{ id: string; title: string; agent_id: string | null }>(
      sql`SELECT id, title, agent_id FROM conversations ORDER BY id`,
    );
    after.close();

    expect(tables).toEqual(expect.arrayContaining(['agents']));
    expect(tables).not.toEqual(expect.arrayContaining(['projects', 'project_files']));
    expect(columns).toEqual(expect.arrayContaining(['agent_id']));
    expect(kept).toEqual([{ id: 'conversation-1', title: 'Lisbon', agent_id: null }]);
  });
});
