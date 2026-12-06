import { and, eq, lt } from 'drizzle-orm';
import type { ArtemisDatabase } from '../../database/artemis-database';
import { activeConversations } from './active-conversation.entity';

export interface ActiveConversation {
  accountId: string;
  conversationId: string;
  activeAt: Date;
}

export function createActiveConversationRepository(database: ArtemisDatabase) {
  return {
    find(accountId: string): ActiveConversation | undefined {
      return database
        .select()
        .from(activeConversations)
        .where(eq(activeConversations.accountId, accountId))
        .get();
    },

    /** Makes `conversationId` the account's active one; returns the one it was before. */
    activate(accountId: string, conversationId: string, at: Date): ActiveConversation | undefined {
      return database.transaction((transaction) => {
        const before = transaction
          .select()
          .from(activeConversations)
          .where(eq(activeConversations.accountId, accountId))
          .get();
        transaction
          .insert(activeConversations)
          .values({ accountId, conversationId, activeAt: at })
          .onConflictDoUpdate({
            target: activeConversations.accountId,
            set: { conversationId, activeAt: at },
          })
          .run();
        return before;
      });
    },

    /** The active conversations no message reached since `before`. */
    listIdle(before: Date): ActiveConversation[] {
      return database
        .select()
        .from(activeConversations)
        .where(lt(activeConversations.activeAt, before))
        .all();
    },

    /**
     * Ends `active`, unless a message reached it since: `false` then, and it stays active.
     */
    end(active: ActiveConversation): boolean {
      const { changes } = database
        .delete(activeConversations)
        .where(
          and(
            eq(activeConversations.accountId, active.accountId),
            eq(activeConversations.activeAt, active.activeAt),
          ),
        )
        .run();
      return changes > 0;
    },

    delete(accountId: string): void {
      database
        .delete(activeConversations)
        .where(eq(activeConversations.accountId, accountId))
        .run();
    },
  };
}

export type ActiveConversationRepository = ReturnType<typeof createActiveConversationRepository>;
