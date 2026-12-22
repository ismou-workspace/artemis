import {
  ARTEMIS_API_PATHS,
  type Capabilities,
  type ModelSettings,
} from '@ismou-workspace/artemis-contracts';
import { describe, expect, it } from 'vitest';
import { modelMessagesOf } from '../../../src/modules/models/engine-messages';
import { openAiResult } from '../../../src/modules/models/web-blocks';
import { createArtemisTest } from '../../support/artemis-test-app';
import { answerOf, metadataOf, textOf } from '../../support/ui-messages';

const ALL = { melious: true, mistral: true, openai: true };

function setup(services = ALL) {
  const test = createArtemisTest({ services });
  const administrator = test.signedIn(undefined, true);
  const models = async () =>
    (await (
      await test.call('GET', ARTEMIS_API_PATHS.models, administrator)
    ).json()) as ModelSettings;
  const select = (chat: string) =>
    test.call('PUT', ARTEMIS_API_PATHS.models, administrator, { chat });
  return { test, administrator, models, select };
}

describe('the models the keys give', () => {
  it('lists the models of each provider with a key, with their prices', async () => {
    const { models } = setup();

    const { models: listed, selected } = await models();

    expect(selected.chat).toBeNull();
    expect(listed.map((model) => model.ref)).toEqual([
      'melious:glm-5.3-flash',
      'mistral:mistral-5-flash',
      'mistral:mistral-5-nano',
      'openai:gpt-5.6-luna',
    ]);
    // Melious gives its prices (euros); the others' are Artemis's record (dollars).
    expect(listed[0]?.price).toMatchObject({
      currency: 'EUR',
      input: 0.5,
      output: 1.5,
      cachedInput: 0.13,
    });
    expect(listed[1]?.price).toMatchObject({ currency: 'USD', input: 0.21, output: 0.6 });
    expect(listed[3]?.price).toMatchObject({ currency: 'USD', input: 0.2, output: 1.2 });
  });

  it('offers only the providers whose key is set, to administrators only', async () => {
    const { test, administrator, models } = setup({ melious: true, mistral: false, openai: false });

    expect((await models()).models.map((model) => model.provider)).toEqual(['melious']);
    const refused = await test.call('GET', ARTEMIS_API_PATHS.models, test.signedIn());
    expect(refused.status).toBe(403);
    const capabilities = (await (
      await test.call('GET', ARTEMIS_API_PATHS.capabilities, administrator)
    ).json()) as Capabilities;
    expect(capabilities.assistant).toBe(true);
  });

  it('answers with a Mistral key alone, no Melious: the assistant is set and writes through Mistral', async () => {
    const { test } = setup({ melious: false, mistral: true, openai: false });
    const ada = test.signedIn();

    const { conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Salut',
    });

    expect(textOf(answerOf(conversation))).toBe('Bonjour.');
    expect(test.melious.requests).toHaveLength(0);
    expect(test.mistral.requests[0]).toMatchObject({
      authorization: 'Bearer mistral-test-key-5678',
    });
  });

  it('starts new conversations with the chosen model, and each keeps it', async () => {
    const { test, select, models } = setup();
    const ada = test.signedIn();

    const first = await test.send(ada, { kind: 'message', parentId: null, text: 'Hello' });
    expect(metadataOf(answerOf(first.conversation)).model).toBe('melious:glm-5.3-flash');

    expect((await select('mistral:mistral-5-nano')).status).toBe(200);
    expect((await models()).selected.chat).toBe('mistral:mistral-5-nano');
    const second = await test.send(ada, { kind: 'message', parentId: null, text: 'Hello' });
    expect(metadataOf(answerOf(second.conversation)).model).toBe('mistral:mistral-5-nano');
    const request = test.mistral.requests.find(({ body }) => body.stream);
    expect(request?.body.model).toBe('mistral-5-nano');
    // The model is told which one it is.
    expect(JSON.stringify(request?.body.messages[0])).toContain('Mistral 5 Nano');

    // The choice changes again: the first conversation goes on with its own model.
    await select('openai:gpt-5.6-luna');
    const again = await test.send(
      ada,
      { kind: 'message', parentId: answerOf(first.conversation).id, text: 'And?' },
      first.started.conversationId,
    );
    expect(metadataOf(answerOf(again.conversation)).model).toBe('melious:glm-5.3-flash');
    expect(test.melious.requests).toHaveLength(2);
  });

  it('refuses a model whose key is not set, and one that does not exist', async () => {
    const { select } = setup({ melious: true, mistral: false, openai: false });

    expect((await select('mistral:mistral-5-flash')).status).toBe(400);
    expect((await select('melious:nothing')).status).toBe(400);
  });
});

describe('a conversation as the AI SDK takes it', () => {
  const history = [
    { role: 'user', content: [{ type: 'text', text: 'Look it up.' }] },
    {
      role: 'assistant',
      content: [
        { type: 'thinking', thinking: 'Hmm.', signature: 'sig' },
        { type: 'tool_use', id: 'call_1', name: 'web_search', input: { query: 'x' } },
      ],
    },
    {
      role: 'user',
      content: [
        { type: 'tool_result', tool_use_id: 'call_1', content: 'Found.' },
        { type: 'text', text: 'Thanks.' },
      ],
    },
  ] as never;

  it('gives a tool result as its own message, named after its call, and keeps the thought only for models that sign it', () => {
    const signed = modelMessagesOf(history, { reasoning: true, hosted: true });
    expect(signed.map((message) => message.role)).toEqual(['user', 'assistant', 'tool', 'user']);
    expect(signed[1]?.content).toMatchObject([
      { type: 'reasoning', providerOptions: { anthropic: { signature: 'sig' } } },
      { type: 'tool-call', toolCallId: 'call_1', toolName: 'web_search' },
    ]);
    expect(signed[2]?.content).toMatchObject([
      { type: 'tool-result', toolCallId: 'call_1', toolName: 'web_search' },
    ]);

    const unsigned = modelMessagesOf(history, { reasoning: false, hosted: false });
    expect(unsigned[1]?.content).toMatchObject([{ type: 'tool-call' }]);
    expect(unsigned[1]?.content).toHaveLength(1);
  });
});

describe('OpenAI’s own search', () => {
  it('is kept as what was asked and the pages found, which are not given back to it', () => {
    const found = openAiResult('ws_1', {
      action: { type: 'search', query: 'engines' },
      sources: [{ type: 'url', url: 'https://example.org/engines' }],
    });
    expect(found).toMatchObject({
      input: { query: 'engines' },
      block: { content: [{ url: 'https://example.org/engines' }] },
    });

    const messages = modelMessagesOf(
      [
        {
          role: 'assistant',
          content: [
            { type: 'server_tool_use', id: 'ws_1', name: 'web_search', input: found.input },
            found.block,
            { type: 'text', text: 'Here.' },
          ],
        },
      ] as never,
      { reasoning: false, hosted: false },
    );
    expect(messages).toEqual([{ role: 'assistant', content: [{ type: 'text', text: 'Here.' }] }]);
  });
});
