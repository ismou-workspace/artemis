import { ARTEMIS_API_PATHS, type ModelSettings } from '@ismou-workspace/artemis-contracts';
import { describe, expect, it } from 'vitest';
import { ADA, createArtemisTest } from '../../support/artemis-test-app';

const hello = { kind: 'message', parentId: null, text: 'Plan my week.' } as const;

async function setup({ choice = 'low', status = 200 } = {}) {
  const test = createArtemisTest({ services: { mistral: true }, typesafe: { choice, status } });
  const administrator = test.signedIn(ADA, true);
  const settings = async () =>
    (await (
      await test.call('GET', ARTEMIS_API_PATHS.models, administrator)
    ).json()) as ModelSettings;
  const [model] = (await settings()).models;
  if (!model) throw new Error('No model.');
  const choose = (level: string) =>
    test.call('PUT', ARTEMIS_API_PATHS.models, administrator, {
      reasoning: { ref: model.ref, level },
    });
  const addRouter = () =>
    test.call('PUT', '/api/settings/services/typesafe', administrator, {
      key: 'typesafe-test-key-1357',
    });
  return { test, administrator, model, settings, choose, addRouter };
}

describe('reasoning effort', () => {
  it('offers the lowest levels of a model, and automatic once a decision model is set', async () => {
    const { model, settings, choose, addRouter } = await setup();
    expect(model.reasoningChoices).toHaveLength(3);
    expect(model.reasoning).toBe('high');
    expect((await choose('auto')).status).toBe(400);
    expect((await choose('max')).status).toBe(200);

    await addRouter();
    const [offered] = (await settings()).models;
    expect(offered?.reasoningChoices).toEqual([...model.reasoningChoices, 'auto']);
  });

  it('asks the decision model once for each message left on automatic', async () => {
    const { test, administrator, model, choose, addRouter } = await setup({ choice: 'low' });
    await addRouter();
    expect((await choose('auto')).status).toBe(200);

    const { conversation } = await test.send(administrator, hello);

    // Without a computer, the context alone was read before the choice.
    expect(conversation.messages.at(-1)?.metadata?.preparation).toMatchObject({ computer: false });
    // What it chose, and when it was asked, are kept with the answer.
    expect(conversation.messages.at(-1)?.metadata?.effortChoice).toMatchObject({ level: 'low' });
    expect(test.typesafe.requests).toEqual([
      {
        model: 'jev-latest',
        state: 'Plan my week.',
        questions: {
          reasoning: {
            type: 'choice',
            instructions: 'Which llm reasoning effort should be used to answer the state ?',
            criteria: Object.fromEntries(model.reasoningChoices.map((level) => [level, level])),
          },
        },
      },
    ]);
    expect(JSON.stringify(test.mistral.requests.at(-1))).toContain('"reasoning_effort":"low"');
  });

  it('answers at the model’s default when the decision model fails', async () => {
    const { test, administrator, choose, addRouter } = await setup({ status: 529 });
    await addRouter();
    await choose('auto');

    const { conversation } = await test.send(administrator, hello);

    expect(conversation.messages.at(-1)?.metadata?.status).toBe('complete');
    expect(conversation.messages.at(-1)?.metadata?.effortChoice).toMatchObject({ level: null });
    expect(JSON.stringify(test.mistral.requests.at(-1))).toContain('"reasoning_effort":"high"');
  });
});
