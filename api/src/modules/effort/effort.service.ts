import type { Effort, EffortLevel } from '@ismou-workspace/artemis-contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import type { MessageRecord } from '../conversations/message.repository';
import { answerText } from '../conversations/transcript';
import type { ConversationFileService } from '../files/conversation-file.service';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import type { JevMessage, TypesafeClient } from './typesafe.client';

/** The level of an Auto answer when Jev can't decide (no TypeSafe, or no answer from it). */
export const FALLBACK_EFFORT_LEVEL: EffortLevel = 'medium';

/** The most of the conversation Jev reads, as JSON: its latest messages say best what it needs. */
const MAX_TRANSCRIPT_CHARACTERS = 2_000;

/** The most of one message kept, so one long message doesn't push out all the others. */
const MAX_MESSAGE_CHARACTERS = 1_000;

/**
 * The version answered, as Jev reads it: each message's text cut to its start, the names of the
 * files the person attached, then the latest messages that fit.
 */
export function jevTranscript(
  path: readonly MessageRecord[],
  fileNames: ReadonlyMap<string, string>,
): JevMessage[] {
  const all = path.flatMap((message): JevMessage[] => {
    if (message.author === 'assistant') {
      const text = answerText(message.content).slice(0, MAX_MESSAGE_CHARACTERS);
      return text ? [{ role: 'assistant', text }] : [];
    }
    const text = message.content.text.trim().slice(0, MAX_MESSAGE_CHARACTERS);
    const files = message.content.attachments.flatMap(
      (attachment) => fileNames.get(attachment.fileId) ?? [],
    );
    if (!text && files.length === 0) return [];
    return [{ role: 'user', text, ...(files.length > 0 && { files }) }];
  });
  const kept: JevMessage[] = [];
  let size = 2;
  for (const message of all.toReversed()) {
    size += JSON.stringify(message).length + 1;
    if (kept.length > 0 && size > MAX_TRANSCRIPT_CHARACTERS) break;
    kept.unshift(message);
  }
  return kept;
}

export interface EffortServiceOptions {
  typesafe: TypesafeClient;
  settings: Pick<ServiceSettingsService, 'find'>;
  files: Pick<ConversationFileService, 'findMany'>;
  logger: Logger;
}

/** The level each answer is written at: the one people chose, or Jev's pick for Auto. */
export function createEffortService({ typesafe, settings, files, logger }: EffortServiceOptions) {
  return {
    /**
     * The level of an answer asked with `effort`, to the version `path` ends with. Never
     * rejects: when Jev can't decide, an Auto answer is written at medium.
     */
    async levelFor(effort: Effort, path: readonly MessageRecord[]): Promise<EffortLevel> {
      if (effort !== 'auto') return effort;
      const apiKey = settings.find('typesafe')?.key;
      if (!apiKey) return FALLBACK_EFFORT_LEVEL;
      const fileIds = path.flatMap((message) =>
        message.author === 'person'
          ? message.content.attachments.map((attachment) => attachment.fileId)
          : [],
      );
      const fileNames = new Map(files.findMany(fileIds).map((file) => [file.id, file.name]));
      try {
        return await typesafe.decideEffort(apiKey, jevTranscript(path, fileNames));
      } catch (error) {
        logger.warn({ err: error }, 'Jev picked no effort: the answer is written at medium.');
        return FALLBACK_EFFORT_LEVEL;
      }
    },
  };
}

export type EffortService = ReturnType<typeof createEffortService>;
