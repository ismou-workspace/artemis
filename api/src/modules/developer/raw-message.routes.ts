import type { Platform } from '@ismou-workspace/app-server';
import { ARTEMIS_API_PATHS, type RawMessage } from '@ismou-workspace/artemis-contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { ConversationParamsSchema } from '../conversations/conversation.routes';
import type { ConversationService } from '../conversations/conversation.service';
import type { PreferencesService } from '../preferences/preferences.service';
import type { RawMessageService } from './raw-message.service';

const RawMessageParamsSchema = ConversationParamsSchema.extend({ messageId: z.string() });

export interface RawMessageRoutesOptions {
  conversationService: Pick<ConversationService, 'getRecord'>;
  rawMessageService: RawMessageService;
  preferencesService: Pick<PreferencesService, 'get'>;
  requirePermissions: Platform['requirePermissions'];
  requireAdministrator: Platform['requireAdministrator'];
}

/**
 * One of the account's messages as the model is given it, for developer mode: read by an
 * administrator of the platform's apps who turned developer mode on, and by no one else.
 */
export function createRawMessageRoutes({
  conversationService,
  rawMessageService,
  preferencesService,
  requirePermissions,
  requireAdministrator,
}: RawMessageRoutesOptions) {
  return new Hono().get(
    ARTEMIS_API_PATHS.rawMessage,
    requirePermissions(),
    requireAdministrator,
    validate('param', RawMessageParamsSchema),
    async (context) => {
      const accountId = context.get('current').account.id;
      if (!preferencesService.get(accountId).developerMode) {
        throw new HTTPException(403, { message: 'Developer mode is off.' });
      }
      const { conversationId, messageId } = context.req.valid('param');
      const record = conversationService.getRecord(accountId, conversationId);
      return context.json({
        content: await rawMessageService.of(record.id, messageId),
      } satisfies RawMessage);
    },
  );
}
