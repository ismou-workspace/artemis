import type { AppSession } from '@ismou-workspace/app-server';
import { TOOL_NAMES, type WaitAnswer } from '@ismou-workspace/artemis-contracts';
import { describe, expect, it } from 'vitest';
import { createEntityTools } from '../../../src/modules/chat/entity-tool-runner';
import { createTurnRegistry } from '../../../src/modules/chat/turn-registry';

const METADATA = { parentId: 'p1', versionIds: ['m1'], createdAt: new Date(0).toISOString() };

import { createEntityGateway } from '../../../src/modules/entities/entity.gateway';
import { createFakeEntityCore, EVENT_TYPE } from '../../support/fake-entity-core';

const SESSION = { id: 'session' } as unknown as AppSession;

/** The entity tools on a fake core, their waits answered by `answer`. */
function toolsWith(answer: () => WaitAnswer | undefined, askByDefault = false) {
  const core = createFakeEntityCore();
  const event = core.add(EVENT_TYPE, 'calendar', 'ada', 'evt-1', {
    title: 'Dentist',
    start: '2026-12-08T09:00:00Z',
    end: '2026-12-08T10:00:00Z',
  });
  const gateway = createEntityGateway({
    core: { forAccount: async (_session, path, init) => core.routes.request(path, init) },
  });
  const tools = createEntityTools({
    gateway,
    session: SESSION,
    granted: ['calendar.event:read', 'calendar.event:write'],
    page: { pageId: 'page-one', actions: ['show_date'] },
    wait: async () => answer(),
    askByDefault,
  });
  const run = (name: string, input: unknown) =>
    tools[name]?.(input, new AbortController().signal, 'toolu_1');
  return { core, event, run };
}

describe('the entity tools', () => {
  it('make a change at once unless asked to have it allowed first', async () => {
    const { core, event, run } = toolsWith(() => {
      throw new Error('Nothing to confirm.');
    });
    const outcome = await run(TOOL_NAMES.updateEntity, {
      ref: { type: event.type, providerId: event.providerId, ownerId: event.ownerId, id: event.id },
      data: { title: 'Moved' },
    });
    expect(outcome).toMatchObject({ content: expect.stringMatching(/^Changed\./) });
    expect(event.data).toMatchObject({ title: 'Moved' });
    expect(core.state.calls.some(({ method }) => method === 'PATCH')).toBe(true);
  });

  it('ask the person in a conversation told every change is confirmed', async () => {
    const { core, event, run } = toolsWith(
      () => ({ kind: 'confirmation', decision: 'deny' }),
      true,
    );
    const outcome = await run(TOOL_NAMES.updateEntity, {
      ref: { type: event.type, providerId: event.providerId, ownerId: event.ownerId, id: event.id },
      data: { title: 'Moved' },
    });
    expect(outcome).toMatchObject({ isError: true, content: expect.stringContaining('declined') });
    expect(core.state.calls.some(({ method }) => method === 'PATCH')).toBe(false);
  });

  it('say the person allowed a change they were asked about', async () => {
    const { event, run } = toolsWith(() => ({ kind: 'confirmation', decision: 'allow' }));
    const outcome = await run(TOOL_NAMES.deleteEntity, {
      ref: { type: event.type, providerId: event.providerId, ownerId: event.ownerId, id: event.id },
      confirm: true,
    });
    expect(outcome).toMatchObject({ content: 'The person allowed it. Deleted.' });
  });

  it('refuse a change the person didn’t confirm in time', async () => {
    const { core, event, run } = toolsWith(() => undefined);
    const outcome = await run(TOOL_NAMES.updateEntity, {
      ref: { type: event.type, providerId: event.providerId, ownerId: event.ownerId, id: event.id },
      data: { title: 'Moved' },
      confirm: true,
    });
    expect(outcome).toMatchObject({
      isError: true,
      content: expect.stringContaining('did not confirm within 10 minutes'),
    });
    expect(core.state.calls.some(({ method }) => method === 'PATCH')).toBe(false);
  });

  it('tell Melious why the app refused, as it said it', async () => {
    const core = createFakeEntityCore();
    const gateway = createEntityGateway({
      core: {
        forAccount: async (_session, path, init) =>
          init?.method === 'POST'
            ? Response.json(
                { error: { message: 'An event is created in a calendar.' } },
                { status: 400 },
              )
            : core.routes.request(path, init),
      },
    });
    const tools = createEntityTools({
      gateway,
      session: SESSION,
      granted: ['calendar.event:read', 'calendar.event:write'],
      page: undefined,
      wait: async () => undefined,
    });
    const outcome = await tools[TOOL_NAMES.createEntity]?.(
      { type: 'calendar.event', providerId: 'calendar', data: { title: 'Lunch' } },
      new AbortController().signal,
      'toolu_1',
    );
    expect(outcome).toMatchObject({
      isError: true,
      content: expect.stringContaining(
        'The app refused the request: An event is created in a calendar.',
      ),
    });
  });

  it('take a page gone once it doesn’t answer in time', async () => {
    const { run } = toolsWith(() => undefined);
    const outcome = await run(TOOL_NAMES.pageAction, { action: 'show_date', input: {} });
    expect(outcome).toMatchObject({
      isError: true,
      content: expect.stringContaining('did not answer within 30 seconds'),
    });
  });

  it('change nothing when the data holds the values already', async () => {
    const { core, event, run } = toolsWith(() => {
      throw new Error('Nothing to confirm.');
    });
    const outcome = await run(TOOL_NAMES.updateEntity, {
      ref: { type: event.type, providerId: event.providerId, ownerId: event.ownerId, id: event.id },
      data: { title: 'Dentist' },
    });
    expect(outcome).toMatchObject({ content: expect.stringContaining('Nothing to change') });
    expect(core.state.calls.some(({ method }) => method === 'PATCH')).toBe(false);
  });
});

describe('a turn’s waits', () => {
  it('end unanswered after their time, and are answered once only', async () => {
    const turns = createTurnRegistry();
    let release: () => void = () => {};
    const results: (WaitAnswer | undefined)[] = [];
    let waitId = '';
    turns.start(
      { conversationId: 'c1', messageId: 'm1', accountId: 'ada', metadata: METADATA },
      async (handle) => {
        results.push(
          await handle.wait(
            { kind: 'confirmation', toolUseId: 'toolu_1', change: changeOf() },
            10,
            (wait) => {
              waitId = wait.id;
            },
          ),
        );
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      },
    );
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(results).toEqual([undefined]);
    expect(turns.answer('c1', waitId, { kind: 'confirmation', decision: 'allow' })).toBe('closed');
    expect(turns.answer('c1', 'other', { kind: 'confirmation', decision: 'allow' })).toBe(
      'unknown',
    );
    release();
  });

  it('end once the turn stops', async () => {
    const turns = createTurnRegistry();
    let outcome: unknown;
    turns.start(
      { conversationId: 'c1', messageId: 'm1', accountId: 'ada', metadata: METADATA },
      async (handle) => {
        outcome = await handle
          .wait({ kind: 'confirmation', toolUseId: 'toolu_1', change: changeOf() }, 60_000)
          .then(
            () => 'answered',
            () => 'stopped',
          );
      },
    );
    await turns.stop('c1');
    expect(outcome).toBe('stopped');
  });
});

function changeOf() {
  return {
    operation: 'delete' as const,
    type: 'calendar.event',
    typeNames: { en: 'Event' },
    title: 'Dentist',
    providerName: 'Calendar',
    fields: [],
  };
}
