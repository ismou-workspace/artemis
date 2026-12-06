import { ARTEMIS_API_PATHS, DEFAULT_EFFORT } from '@ismou-workspace/artemis-contracts';
import { createSilentLogger } from '@ismou-workspace/server-kit';
import { describe, expect, it } from 'vitest';
import { createConversationRepository } from '../../../src/modules/conversations/conversation.repository';
import { createMessageRepository } from '../../../src/modules/conversations/message.repository';
import type { HindsightClient, Retained } from '../../../src/modules/memory/hindsight.client';
import {
  createMemoryService,
  MEMORIZE_AFTER_IDLE_MS,
  memoryBankOf,
  memoryDocumentOf,
} from '../../../src/modules/memory/memory.service';
import { ADA, createArtemisTest } from '../../support/artemis-test-app';

const SERVER = { url: 'https://memory.example.com', sandboxUrl: null, key: null };

/** A Hindsight keeping what it is given, failing when told. */
function fakeHindsight() {
  const state = { retained: [] as { bankId: string; retained: Retained }[], fails: false };
  const hindsight: Pick<HindsightClient, 'recall' | 'retain'> = {
    async recall() {
      if (state.fails) throw new Error('Hindsight is down.');
      return ['Ada likes engines.'];
    },
    async retain(_server, bankId, retained) {
      if (state.fails) throw new Error('Hindsight is down.');
      state.retained.push({ bankId, retained });
    },
  };
  return { state, hindsight: hindsight as HindsightClient };
}

/** A conversation answered, and the memory service over Artemis's database. */
async function setup({ memory = true } = {}) {
  const test = createArtemisTest();
  test.claude.script.push({ blocks: [{ type: 'text', text: 'Babbage designed it.' }] });
  const { started } = await test.send(test.signedIn(), {
    kind: 'message',
    parentId: null,
    text: 'Who designed the Analytical Engine?',
  });
  const conversations = createConversationRepository(test.database);
  const fake = fakeHindsight();
  const service = createMemoryService({
    hindsight: fake.hindsight,
    settings: { find: () => SERVER, get: () => SERVER },
    preferences: { get: () => ({ instructions: '', memory, effort: DEFAULT_EFFORT }) },
    conversations,
    messages: createMessageRepository(test.database),
    turns: { isRunning: () => false },
    logger: createSilentLogger(),
  });
  const later = Date.now() + MEMORIZE_AFTER_IDLE_MS + 1000;
  return { test, service, conversations, fake, conversationId: started.conversationId, later };
}

describe('memory', () => {
  it('learns from a conversation once it went quiet, once', async () => {
    const { service, fake, conversationId, later } = await setup();

    await service.memorizeIdle(Date.now());
    expect(fake.state.retained).toEqual([]);

    await service.memorizeIdle(later);
    expect(fake.state.retained).toEqual([
      {
        bankId: memoryBankOf(ADA.id),
        retained: {
          documentId: memoryDocumentOf(conversationId),
          content: 'Person: Who designed the Analytical Engine?\n\nArtemis: Babbage designed it.',
          timestamp: expect.any(Date),
        },
      },
    ]);

    await service.memorizeIdle(later);
    expect(fake.state.retained).toHaveLength(1);
  });

  it('tries again later when Hindsight fails', async () => {
    const { service, fake, later } = await setup();
    fake.state.fails = true;
    await service.memorizeIdle(later);

    fake.state.fails = false;
    await service.memorizeIdle(later);
    expect(fake.state.retained).toHaveLength(1);
  });

  it('passes by the conversations of an account without memory, for good', async () => {
    const { service, conversations, fake, conversationId, later } = await setup({ memory: false });

    await service.memorizeIdle(later);

    expect(fake.state.retained).toEqual([]);
    const conversation = conversations.find(conversationId);
    expect(conversation?.memorizedLeafId).toBe(conversation?.activeLeafId);
  });

  it('recalls nothing when Hindsight fails: the answer goes on', async () => {
    const { service, fake } = await setup();
    expect(await service.recall(ADA.id, 'engines')).toEqual(['Ada likes engines.']);
    fake.state.fails = true;
    expect(await service.recall(ADA.id, 'engines')).toEqual([]);
  });

  it('is listed and forgotten once Hindsight is set up', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    expect((await test.call('GET', ARTEMIS_API_PATHS.memories, ada)).status).toBe(503);
    expect((await test.call('DELETE', ARTEMIS_API_PATHS.memories, ada)).status).toBe(503);
  });
});
