import type { AppSession } from '@ismou-workspace/app-server';
import { TOOL_NAMES, type TurnPage } from '@ismou-workspace/artemis-contracts';
import type { ConversationRecord } from '../conversations/conversation.repository';
import type { AnswerRecord, PersonMessageRecord } from '../conversations/message.repository';
import type { ProjectRecord } from '../projects/project.repository';
import type { ProjectFileRecord } from '../projects/project-file.repository';

/** Who asks: the signed-in account. */
export interface Asker {
  accountId: string;
  name: string;
  /**
   * Their app session (a browser's, or a native client's): Artemis reaches their entities
   * through the core with it.
   */
  session: AppSession;
  /** What they granted Artemis: concrete permissions (`calendar.event:read`). */
  granted: readonly string[];
}

/** An answer to write, once its messages are saved. */
export interface Job {
  apiKey: string;
  conversation: ConversationRecord;
  answer: AnswerRecord;
  person: PersonMessageRecord;
  /** The first message of a conversation without a title: it names it. */
  names: boolean;
  asker: Asker;
  /** The page the message was written from, in the assistant's dock. */
  page: TurnPage | undefined;
}

/** A conversation's project, with its files as they are now. */
export interface JobProject {
  record: ProjectRecord;
  files: ProjectFileRecord[];
}

/*
 * What a conversation's tools allow, read from the tools it started with (they never change):
 * older conversations keep what they were told.
 */

/** Whether the conversation started with the tools reaching the person's entities. */
export function hasEntityTools(conversation: ConversationRecord): boolean {
  return conversation.tools.some((tool) => 'name' in tool && tool.name === TOOL_NAMES.findEntities);
}

/**
 * Whether the conversation started with change tools taking `confirm`: Melious asks the person
 * when it judges it worth it. Older ones were told every change is confirmed: they still are.
 */
export function letsMeliousConfirm(conversation: ConversationRecord): boolean {
  return conversation.tools.some(
    (tool) =>
      'name' in tool &&
      tool.name === TOOL_NAMES.updateEntity &&
      'input_schema' in tool &&
      Object.hasOwn(tool.input_schema.properties ?? {}, 'confirm'),
  );
}

/** Whether the conversation started with `page_action`: older ones are told no page actions. */
export function hasPageActions(conversation: ConversationRecord): boolean {
  return conversation.tools.some((tool) => 'name' in tool && tool.name === TOOL_NAMES.pageAction);
}
