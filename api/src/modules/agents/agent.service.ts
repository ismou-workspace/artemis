import { randomUUID } from 'node:crypto';
import { type Agent, type AgentInput, MAX_AGENTS } from '@ismou-workspace/artemis-contracts';
import { HTTPException } from 'hono/http-exception';
import type { TurnRegistry } from '../chat/turn-registry';
import type {
  ConversationRecord,
  ConversationRepository,
} from '../conversations/conversation.repository';
import type { ConversationService } from '../conversations/conversation.service';
import type { AgentRecord, AgentRepository } from './agent.repository';

const agentNotFound = () => new HTTPException(404, { message: 'Agent not found.' });

export interface AgentServiceOptions {
  agents: AgentRepository;
  conversations: Pick<ConversationRepository, 'findMany'>;
  conversationService: Pick<ConversationService, 'deleteAgentConversation'>;
  turns: Pick<TurnRegistry, 'isRunning'>;
}

/**
 * The agents of each account, read and arranged by their owner only: created (up to `MAX_AGENTS`),
 * renamed, restyled, and deleted with their conversation. An agent's conversation is started by
 * its first message (`turn.service.ts`).
 */
export function createAgentService({
  agents,
  conversations,
  conversationService,
  turns,
}: AgentServiceOptions) {
  /** The agent as its owner sees it, with its conversation's state (none before it starts). */
  function toAgent(record: AgentRecord, conversation?: ConversationRecord): Agent {
    const latest =
      conversation && conversation.updatedAt > record.updatedAt ? conversation : record;
    return {
      id: record.id,
      name: record.name,
      color: record.color,
      form: record.form,
      instructions: record.instructions,
      conversationId: record.conversationId,
      running: turns.isRunning(record.conversationId),
      unread: conversation?.unread ?? false,
      updatedAt: latest.updatedAt.toISOString(),
    };
  }

  function getRecord(accountId: string, agentId: string): AgentRecord {
    const record = agents.find(accountId, agentId);
    if (!record) throw agentNotFound();
    return record;
  }

  return {
    /** The account's agents, latest first. */
    list(accountId: string): Agent[] {
      const records = agents.listOf(accountId);
      const started = new Map(
        conversations
          .findMany(records.map((record) => record.conversationId))
          .map((conversation) => [conversation.id, conversation]),
      );
      return records
        .map((record) => ({ record, latest: toAgent(record, started.get(record.conversationId)) }))
        .sort((a, b) => b.latest.updatedAt.localeCompare(a.latest.updatedAt))
        .map(({ latest }) => latest);
    },

    create(accountId: string, input: AgentInput): Agent {
      if (agents.countOf(accountId) >= MAX_AGENTS) {
        throw new HTTPException(400, {
          message: `An account holds ${MAX_AGENTS} agents at most: delete one first.`,
        });
      }
      const instructions = input.instructions ?? '';
      return toAgent(
        agents.create({ ...input, instructions, accountId, conversationId: randomUUID() }),
      );
    },

    /** Changes the agent's name, colour, form and instructions: never its conversation. */
    update(accountId: string, agentId: string, input: AgentInput): Agent {
      const record = getRecord(accountId, agentId);
      const changes = { ...input, instructions: input.instructions ?? '', updatedAt: new Date() };
      agents.update(record.id, changes);
      const started = conversations.findMany([record.conversationId])[0];
      return toAgent({ ...record, ...changes }, started);
    },

    /** Deletes the agent with its conversation, stopped if its answer is being written. */
    async delete(accountId: string, agentId: string): Promise<void> {
      const record = getRecord(accountId, agentId);
      await conversationService.deleteAgentConversation(record.conversationId);
      agents.delete(record.id);
    },

    /** The account is gone: so are its agents (their conversations go with its conversations). */
    deleteOwnedBy(accountId: string): void {
      agents.deleteOwnedBy(accountId);
    },
  };
}

export type AgentService = ReturnType<typeof createAgentService>;
