import { sqliteTable, text } from 'drizzle-orm/sqlite-core';
import type { ListedSkill } from './skill-list.repository';

/**
 * The skills turned on on each account's computer, as last read: a message tells them without
 * waking the computer.
 */
export const skillLists = sqliteTable('skill_lists', {
  /** Account id (OIDC `sub`). */
  accountId: text().primaryKey(),
  skills: text({ mode: 'json' }).$type<ListedSkill[]>().notNull(),
});
