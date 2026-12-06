import type { Platform } from '@ismou-workspace/app-server';
import {
  ARTEMIS_API_PATHS,
  BranchSelectionSchema,
  type Conversation,
  type ConversationSummary,
  ConversationUpdateSchema,
} from '@ismou-workspace/artemis-contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import { z } from 'zod';
import type { ConversationService } from './conversation.service';

export const ConversationParamsSchema = z.object({ conversationId: z.string() });

export interface ConversationRoutesOptions {
  conversationService: ConversationService;
  requirePermissions: Platform['requirePermissions'];
}

/**
 * The signed-in account's conversations: listed, read, renamed, moved between projects, deleted,
 * shown in another version; a temporary one kept while a page shows it.
 */
export function createConversationRoutes({
  conversationService,
  requirePermissions,
}: ConversationRoutesOptions) {
  return new Hono()
    .get(ARTEMIS_API_PATHS.conversations, requirePermissions(), (context) =>
      context.json(
        conversationService.list(context.get('current').account.id) satisfies ConversationSummary[],
      ),
    )
    .get(
      ARTEMIS_API_PATHS.conversation,
      requirePermissions(),
      validate('param', ConversationParamsSchema),
      (context) => {
        const conversation = conversationService.get(
          context.get('current').account.id,
          context.req.valid('param').conversationId,
        );
        return context.json(conversation satisfies Conversation);
      },
    )
    .patch(
      ARTEMIS_API_PATHS.conversation,
      requirePermissions(),
      validate('param', ConversationParamsSchema),
      validate('json', ConversationUpdateSchema),
      (context) => {
        const summary = conversationService.update(
          context.get('current').account.id,
          context.req.valid('param').conversationId,
          context.req.valid('json'),
        );
        return context.json(summary satisfies ConversationSummary);
      },
    )
    .delete(
      ARTEMIS_API_PATHS.conversation,
      requirePermissions(),
      validate('param', ConversationParamsSchema),
      async (context) => {
        await conversationService.delete(
          context.get('current').account.id,
          context.req.valid('param').conversationId,
        );
        return context.body(null, 204);
      },
    )
    .post(
      ARTEMIS_API_PATHS.keepAlive,
      requirePermissions(),
      validate('param', ConversationParamsSchema),
      (context) => {
        conversationService.keepAlive(
          context.get('current').account.id,
          context.req.valid('param').conversationId,
        );
        return context.body(null, 204);
      },
    )
    .put(
      ARTEMIS_API_PATHS.branch,
      requirePermissions(),
      validate('param', ConversationParamsSchema),
      validate('json', BranchSelectionSchema),
      (context) => {
        const conversation = conversationService.selectBranch(
          context.get('current').account.id,
          context.req.valid('param').conversationId,
          context.req.valid('json').messageId,
        );
        return context.json(conversation satisfies Conversation);
      },
    );
}
