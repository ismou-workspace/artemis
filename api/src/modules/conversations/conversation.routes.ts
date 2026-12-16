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
import type { ConversationStarter } from '../chat/conversation-starter';
import type { ConversationService } from './conversation.service';

export const ConversationParamsSchema = z.object({ conversationId: z.string() });

export interface ConversationRoutesOptions {
  conversationService: ConversationService;
  conversationStarter: Pick<ConversationStarter, 'ensureMain'>;
  requirePermissions: Platform['requirePermissions'];
}

/**
 * The signed-in account's conversations: listed, read, renamed and deleted, the main one included,
 * shown in another version. The main conversation is created empty when it is first read.
 */
export function createConversationRoutes({
  conversationService,
  conversationStarter,
  requirePermissions,
}: ConversationRoutesOptions) {
  return (
    new Hono()
      .get(ARTEMIS_API_PATHS.conversations, requirePermissions(), (context) =>
        context.json(
          conversationService.list(
            context.get('current').account.id,
          ) satisfies ConversationSummary[],
        ),
      )
      .delete(ARTEMIS_API_PATHS.conversations, requirePermissions(), async (context) => {
        await conversationService.deleteOwnedBy(context.get('current').account.id);
        return context.body(null, 204);
      })
      // Declared before the conversation route, whose parameter would take its path.
      .get(ARTEMIS_API_PATHS.mainConversation, requirePermissions(), async (context) => {
        const main = await conversationStarter.ensureMain(context.get('current').account.id);
        return context.json(conversationService.view(main) satisfies Conversation);
      })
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
      )
  );
}
