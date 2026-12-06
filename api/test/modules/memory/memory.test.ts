import {
  ARTEMIS_API_PATHS,
  type Conversation,
  DEFAULT_EFFORT,
  TOOL_NAMES,
} from '@ismou-workspace/artemis-contracts';
import { createSilentLogger } from '@ismou-workspace/server-kit';
import { describe, expect, it, vi } from 'vitest';
import { createConversationRepository } from '../../../src/modules/conversations/conversation.repository';
import { createMessageRepository } from '../../../src/modules/conversations/message.repository';
import { createActiveConversationRepository } from '../../../src/modules/memory/active-conversation.repository';
import {
  createMemoryService,
  MEMORIZE_AFTER_IDLE_MS,
  memoryBankOf,
  memoryDocumentOf,
} from '../../../src/modules/memory/memory.service';
import { CONVERSATION_STRATEGY } from '../../../src/modules/memory/memory-bank';
import { ADA, createArtemisTest, HINDSIGHT_URL } from '../../support/artemis-test-app';

const SERVER = { url: HINDSIGHT_URL, sandboxUrl: null, key: null };
const BANK = memoryBankOf(ADA.id);

/**
 * Artemis with a Hindsight, and a memory service over its database running the background work
 * at the times a test gives.
 */
function setup({ memory = true } = {}) {
  const test = createArtemisTest({ services: { anthropic: true, hindsight: true } });
  const ada = test.signedIn();
  const conversations = createConversationRepository(test.database);
  const service = createMemoryService({
    hindsight: test.hindsightClient,
    settings: { find: () => SERVER, get: () => SERVER },
    preferences: { get: () => ({ instructions: '', memory, effort: DEFAULT_EFFORT }) },
    conversations,
    messages: createMessageRepository(test.database),
    active: createActiveConversationRepository(test.database),
    projects: { find: () => undefined },
    turns: { isRunning: () => false },
    logger: createSilentLogger(),
    timeZone: 'UTC',
  });

  /** Ada writes `text` (in a new conversation without `conversationId`); Claude says `answer`. */
  const ask = async (text: string, conversationId?: string, answer = `About “${text}”.`) => {
    test.claude.script.push({ blocks: [{ type: 'text', text: answer }] });
    const conversation = conversationId && (await test.conversation(ada, conversationId));
    const parentId = conversation ? (conversation.messages.at(-1)?.id ?? null) : null;
    const { started } = await test.send(ada, { kind: 'message', parentId, text }, conversationId);
    return started.conversationId;
  };
  /** An hour and a second from now: the conversation Ada holds went quiet. */
  const later = () => Date.now() + MEMORIZE_AFTER_IDLE_MS + 1000;
  /** The turns of the transcript kept at `index`. */
  const turnsOf = (index: number) =>
    JSON.parse(test.hindsight.retained[index]?.retained.content ?? '[]') as unknown[];

  return { test, ada, service, conversations, ask, later, turnsOf };
}

const turn = (role: 'user' | 'assistant', content: string) => ({
  role,
  content,
  timestamp: expect.any(String),
});

describe('memory', () => {
  it('learns from the conversation people leave as they write in another one', async () => {
    const { test, ask, turnsOf } = setup();
    const first = await ask('Who designed the Analytical Engine?');
    expect(test.hindsight.retained).toEqual([]);

    await ask('Something else');
    await vi.waitFor(() => expect(test.hindsight.retained).toHaveLength(1));
    expect(test.hindsight.retained[0]).toEqual({
      bankId: BANK,
      retained: {
        documentId: memoryDocumentOf(first),
        content: expect.any(String),
        timestamp: expect.any(Date),
        context:
          'A private conversation between a person and Artemis, their assistant, in the conversation “Analytical engines”.',
        strategy: CONVERSATION_STRATEGY,
        updateMode: 'append',
        operationId: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab]/),
      },
    });
    expect(turnsOf(0)).toEqual([
      turn('user', 'Who designed the Analytical Engine?'),
      turn('assistant', 'About “Who designed the Analytical Engine?”.'),
    ]);
    expect(test.hindsight.templates).toEqual([BANK]);
  });

  it('learns from the conversation people hold after an hour without a message, then what follows', async () => {
    const { test, service, ask, later, turnsOf } = setup();
    const conversationId = await ask('My daughter is called Byron.');

    await service.memorizeIdle(Date.now());
    expect(test.hindsight.retained).toEqual([]);
    await service.memorizeIdle(later());
    expect(test.hindsight.retained).toHaveLength(1);
    await service.memorizeIdle(later());
    expect(test.hindsight.retained).toHaveLength(1);

    await ask('She turns 8 in May.', conversationId);
    await service.memorizeIdle(later());
    expect(test.hindsight.retained[1]?.retained.updateMode).toBe('append');
    expect(turnsOf(1)).toEqual([
      turn('user', 'She turns 8 in May.'),
      turn('assistant', 'About “She turns 8 in May.”.'),
    ]);
  });

  it('replaces what it kept when people moved to another version', async () => {
    const { test, ada, service, ask, later, turnsOf } = setup();
    const conversationId = await ask('Plan my week.');
    await service.memorizeIdle(later());

    const answer = (await test.conversation(ada, conversationId)).messages.at(-1);
    test.claude.script.push({ blocks: [{ type: 'text', text: 'Another plan.' }] });
    await test.send(
      ada,
      { kind: 'retry', messageId: answer?.id ?? '', effort: 'low' },
      conversationId,
    );
    await service.memorizeIdle(later());

    expect(test.hindsight.retained[1]?.retained.updateMode).toBe('replace');
    expect(test.hindsight.retained[1]?.retained.operationId).not.toBe(
      test.hindsight.retained[0]?.retained.operationId,
    );
    expect(turnsOf(1)).toEqual([turn('user', 'Plan my week.'), turn('assistant', 'Another plan.')]);
  });

  it('saves the conversation at once when Claude is asked to remember it', async () => {
    const { test, ada } = setup();
    test.claude.script.push(
      {
        blocks: [{ type: 'tool_use', id: 'toolu_1', name: TOOL_NAMES.saveMemory, input: {} }],
        stopReason: 'tool_use',
      },
      { blocks: [{ type: 'text', text: 'I will remember it.' }] },
    );
    await test.send(ada, { kind: 'message', parentId: null, text: 'Remember: I am vegetarian.' });

    await vi.waitFor(() => expect(test.hindsight.retained).toHaveLength(1));
  });

  it('lets Claude search its memory, and ask it', async () => {
    const { test, ada } = setup();
    test.claude.script.push(
      {
        blocks: [
          { type: 'tool_use', id: 'toolu_1', name: TOOL_NAMES.searchMemory, input: { query: 'x' } },
          { type: 'tool_use', id: 'toolu_2', name: TOOL_NAMES.askMemory, input: { question: 'y' } },
        ],
        stopReason: 'tool_use',
      },
      { blocks: [{ type: 'text', text: 'Done.' }] },
    );
    const { conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'What do you know about me?',
    });
    const answer = conversation.messages.at(-1) as Extract<
      Conversation['messages'][number],
      { author: 'assistant' }
    >;
    expect(answer.parts).toMatchObject([
      { kind: 'memory' },
      { kind: 'tool', status: 'done', result: { output: '- Ada likes engines.' } },
      { kind: 'tool', status: 'done', result: { output: 'Ada works on the Analytical Engine.' } },
      { kind: 'text', text: 'Done.' },
    ]);
  });

  it('tries again later when Hindsight fails', async () => {
    const { test, service, conversations, ask, later } = setup();
    const conversationId = await ask('Hello');
    test.hindsight.fails = true;
    await service.memorizeIdle(later());
    expect(conversations.find(conversationId)?.memorizedLeafId).toBeNull();

    test.hindsight.fails = false;
    await service.memorizeIdle(later());
    expect(test.hindsight.retained).toHaveLength(1);
  });

  it('passes by the conversations of an account without memory, for good', async () => {
    const { test, service, conversations, ask, later } = setup({ memory: false });
    const conversationId = await ask('Hello');

    await service.memorizeIdle(later());

    expect(test.hindsight.retained).toEqual([]);
    const conversation = conversations.find(conversationId);
    expect(conversation?.memorizedLeafId).toBe(conversation?.activeLeafId);
  });

  it("consolidates Artemis's banks at 5:00, once a night", async () => {
    const { test, service } = setup();
    test.hindsight.banks.add(BANK).add('another-app');

    await service.consolidateNightly(new Date('2026-12-07T04:59:00Z'));
    expect(test.hindsight.consolidated).toEqual([]);
    await service.consolidateNightly(new Date('2026-12-07T05:00:00Z'));
    await service.consolidateNightly(new Date('2026-12-07T05:30:00Z'));
    expect(test.hindsight.consolidated).toEqual([BANK]);
    expect(test.hindsight.templates).toEqual([BANK]);

    await service.consolidateNightly(new Date('2026-12-08T05:01:00Z'));
    expect(test.hindsight.consolidated).toEqual([BANK, BANK]);
  });

  it('recalls nothing when Hindsight fails: the answer goes on', async () => {
    const { test, service } = setup();
    expect(await service.recall(ADA.id, 'engines')).toEqual(['Ada likes engines.']);
    test.hindsight.fails = true;
    expect(await service.recall(ADA.id, 'engines')).toEqual([]);
  });

  it('is listed and forgotten once Hindsight is set up', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    expect((await test.call('GET', ARTEMIS_API_PATHS.memories, ada)).status).toBe(503);
    expect((await test.call('DELETE', ARTEMIS_API_PATHS.memories, ada)).status).toBe(503);
  });
});
