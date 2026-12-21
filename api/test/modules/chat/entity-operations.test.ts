import type { AppSession } from '@ismou-workspace/app-server';
import { TOOL_NAMES, type WaitAnswer } from '@ismou-workspace/artemis-contracts';
import { describe, expect, it } from 'vitest';
import { createEntityTools } from '../../../src/modules/chat/entity-tool-runner';
import { createEntityGateway } from '../../../src/modules/entities/entity.gateway';
import { createFakeEntityCore, OUTBOX_TYPE } from '../../support/fake-entity-core';

const SESSION = { id: 'session' } as unknown as AppSession;
const ALLOW: WaitAnswer = { kind: 'confirmation', decision: 'allow' };

/** The entity tools on a fake core with one outbox, the person's answers given by `answers`. */
function setup(
  answers: (WaitAnswer | undefined)[] = [],
  granted = ['post.outbox:read', 'post.outbox:write', 'post.outbox:send'],
) {
  const core = createFakeEntityCore();
  core.add(OUTBOX_TYPE, 'post', 'ada', 'box-1', { address: 'ada@example.com' });
  const gateway = createEntityGateway({
    core: { forAccount: async (_session, path, init) => core.routes.request(path, init) },
  });
  const asked: { change: { operation: string; title: string; fields: unknown[] } }[] = [];
  const tools = createEntityTools({
    gateway,
    session: SESSION,
    granted,
    page: undefined,
    wait: async (_id, request) => {
      asked.push(request as never);
      return answers.shift();
    },
    askByDefault: false,
  });
  const run = (name: string, input: unknown) =>
    tools[name]?.(input, new AbortController().signal, 'toolu_1');
  const ref = { type: 'post.outbox', providerId: 'post', ownerId: 'ada', id: 'box-1' };
  const posts = () =>
    core.state.calls.filter(
      ({ method, path }) => method === 'POST' && path.includes('/operations/'),
    );
  return { run, ref, asked, posts };
}

const WORDS = { to: ['grace@example.com'], subject: 'Lunch', text: 'Noon?' };

describe('describe_entity_type', () => {
  it('lists the operations taking input, with their label, the permission and the JSON Schema', async () => {
    const { run } = setup();

    const outcome = await run(TOOL_NAMES.describeEntityType, { type: 'post.outbox' });

    const text = JSON.stringify(outcome);
    expect(text).toContain('send-message');
    expect(text).toContain('Send a message');
    expect(text).toContain('Who it goes to.');
    // `peek` takes no input: it is no operation to run this way.
    expect(text).not.toMatch(/"operation":\s*\\?"peek/);
  });
});

describe('run_entity_operation', () => {
  it('runs an operation needing write like any change: at once unless asked', async () => {
    const { run, ref, asked, posts } = setup();

    const outcome = await run(TOOL_NAMES.runEntityOperation, {
      ref,
      operation: 'write-draft',
      input: WORDS,
    });

    expect(outcome).toMatchObject({ isError: false, content: expect.stringContaining('"done"') });
    expect(asked).toHaveLength(0);
    expect(posts()).toMatchObject([{ body: WORDS }]);
    expect(posts()[0]?.path).toContain('/post.outbox/post/ada/box-1/operations/write-draft');
  });

  it('always waits for the person when the operation needs more than write, whatever confirm says', async () => {
    const { run, ref, asked, posts } = setup([ALLOW]);

    const outcome = await run(TOOL_NAMES.runEntityOperation, {
      ref,
      operation: 'send-message',
      input: WORDS,
      confirm: false,
    });

    expect(asked).toMatchObject([
      {
        change: {
          operation: 'operate',
          title: 'Send a message',
          fields: expect.arrayContaining([{ name: 'subject', after: 'Lunch' }]),
        },
      },
    ]);
    expect(outcome).toMatchObject({
      isError: false,
      content: expect.stringContaining('The person allowed it'),
    });
    expect(posts()).toHaveLength(1);
  });

  it('does nothing when the person declines or does not answer', async () => {
    for (const answer of [{ kind: 'confirmation', decision: 'deny' } as WaitAnswer, undefined]) {
      const { run, ref, posts } = setup([answer]);
      const outcome = await run(TOOL_NAMES.runEntityOperation, {
        ref,
        operation: 'send-message',
        input: WORDS,
      });
      expect(outcome).toMatchObject({ isError: true });
      expect(posts()).toHaveLength(0);
    }
  });

  it('refuses an operation the person did not allow, one taking no input, and one unknown', async () => {
    const { run, ref, posts } = setup([], ['post.outbox:read', 'post.outbox:write']);

    const notAllowed = await run(TOOL_NAMES.runEntityOperation, {
      ref,
      operation: 'send-message',
      input: WORDS,
    });
    const noInput = await run(TOOL_NAMES.runEntityOperation, { ref, operation: 'peek' });
    const unknown = await run(TOOL_NAMES.runEntityOperation, { ref, operation: 'explode' });

    expect(notAllowed).toMatchObject({ isError: true, content: expect.stringContaining('allow') });
    expect(noInput).toMatchObject({
      isError: true,
      content: expect.stringContaining('write-draft'),
    });
    expect(unknown).toMatchObject({ isError: true });
    expect(posts()).toHaveLength(0);
  });
});
