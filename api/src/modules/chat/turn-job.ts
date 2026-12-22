import type { AppSession } from '@ismou-workspace/app-server';
import type { TurnPage } from '@ismou-workspace/artemis-contracts';
import type { ConversationRecord } from '../conversations/conversation.repository';
import type { AnswerRecord, PersonMessageRecord } from '../conversations/message.repository';

/** Who asks: the signed-in account. */
export interface Asker {
  accountId: string;
  /** Their name, or their email when they have none. */
  name: string;
  email: string;
  /** Whether they administer the platform's apps: the system context says so. */
  administrator: boolean;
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
  /** Melious's key, when one is set: its hosted tools need it. */
  meliousApiKey: string | undefined;
  conversation: ConversationRecord;
  answer: AnswerRecord;
  person: PersonMessageRecord;
  /** The first message of a conversation without a title: it names it. */
  names: boolean;
  asker: Asker;
  /** The page the message was written from, in the assistant's dock. */
  page: TurnPage | undefined;
}
