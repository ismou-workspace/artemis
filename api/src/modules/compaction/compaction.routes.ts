import type { Platform } from '@ismou-workspace/app-server';
import { ARTEMIS_API_PATHS, type CompactionGroup } from '@ismou-workspace/artemis-contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { ConversationParamsSchema } from '../conversations/conversation.routes';
import type { ConversationService } from '../conversations/conversation.service';
import type { PreferencesService } from '../preferences/preferences.service';
import type { ChunkRecord } from './compaction.repository';
import type { CompactionService } from './compaction.service';

export interface CompactionRoutesOptions {
  conversationService: Pick<ConversationService, 'getRecord'>;
  compaction: Pick<CompactionService, 'stateOf'>;
  preferencesService: Pick<PreferencesService, 'get'>;
  requirePermissions: Platform['requirePermissions'];
  requireAdministrator: Platform['requireAdministrator'];
}

/** A compacted span, as the API says it: its dates as text. */
export function compactionGroupOf(chunk: ChunkRecord): CompactionGroup {
  return {
    id: chunk.shortId,
    endMessageId: chunk.endMessageId,
    firstTurn: chunk.firstTurn,
    lastTurn: chunk.lastTurn,
    small: chunk.small,
    detailed: chunk.detailed,
    keywords: chunk.keywords,
    ledger: chunk.ledger,
    model: chunk.model,
    inputTokens: chunk.inputTokens,
    outputTokens: chunk.outputTokens,
    createdAt: chunk.createdAt.toISOString(),
  };
}

/**
 * The compacted spans of the version a conversation shows, for developer mode: read by an
 * administrator of the platform's apps who turned developer mode on, and by no one else.
 */
export function createCompactionRoutes({
  conversationService,
  compaction,
  preferencesService,
  requirePermissions,
  requireAdministrator,
}: CompactionRoutesOptions) {
  return new Hono().get(
    ARTEMIS_API_PATHS.compactions,
    requirePermissions(),
    requireAdministrator,
    validate('param', ConversationParamsSchema),
    (context) => {
      const accountId = context.get('current').account.id;
      if (!preferencesService.get(accountId).developerMode) {
        throw new HTTPException(403, { message: 'Developer mode is off.' });
      }
      const record = conversationService.getRecord(
        accountId,
        context.req.valid('param').conversationId,
      );
      // A conversation with no message yet has no path, so no span.
      if (!record.activeLeafId) return context.json([] satisfies CompactionGroup[]);
      const state = compaction.stateOf(record.id, record.activeLeafId);
      return context.json(state.chunks.map(compactionGroupOf) satisfies CompactionGroup[]);
    },
  );
}
