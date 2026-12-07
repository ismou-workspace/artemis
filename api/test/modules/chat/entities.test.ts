import {
  ARTEMIS_API_PATHS,
  type AssistantMessage,
  type Conversation,
  type PersonMessage,
  TOOL_NAMES,
  TURN_EVENT_NAME,
  type TurnEvent,
  type TurnPage,
  type TurnStarted,
  type Wait,
  type WaitAnswer,
} from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { ADA, type ArtemisTest, createArtemisTest } from '../../support/artemis-test-app';
import { EVENT_TYPE, ITEM_TYPE } from '../../support/fake-entity-core';

type RequestMessage = { role: string; content: { type: string; text?: string }[] };

const messagesOf = (request: Record<string, unknown> | undefined) =>
  (request?.messages ?? []) as RequestMessage[];

/** The text of the first message Claude was sent: its turn context included. */
const firstTextOf = (request: Record<string, unknown> | undefined) =>
  (messagesOf(request)[0]?.content ?? []).map(({ text }) => text ?? '').join('\n');

/** The results of Artemis's tools Claude was sent back, in `request`. */
const toolResultsOf = (request: Record<string, unknown> | undefined) =>
  messagesOf(request)
    .flatMap(({ content }) => content)
    .filter((block) => block.type === 'tool_result') as unknown as {
    tool_use_id: string;
    is_error?: boolean;
    content: string;
  }[];

const READ_EVENTS = ['calendar.event:read'] as const;
const EVENTS = ['calendar.event:read', 'calendar.event:write'] as const;

const PAGE: TurnPage = {
  pageId: 'page-load-one',
  host: { appId: 'calendar', name: 'Calendar', url: 'http://localhost:5174/' },
  context: {
    title: 'Week of 7 December',
    entities: [],
    actions: [
      {
        name: 'show_date',
        description: 'Shows a date.',
        inputSchema: { type: 'object', properties: { date: { type: 'string' } } },
      },
    ],
  },
};

/** Ada's dentist appointment, at Calendar. */
function dentist(test: ArtemisTest) {
  return test.entities.add(EVENT_TYPE, 'calendar', ADA.id, 'evt-1', {
    title: 'Dentist',
    start: '2026-12-08T09:00:00Z',
    end: '2026-12-08T10:00:00Z',
  });
}

const ref = (entity: { type: string; providerId: string; ownerId: string; id: string }) => ({
  type: entity.type,
  providerId: entity.providerId,
  ownerId: entity.ownerId,
  id: entity.id,
});

/** Claude calls one of Artemis's tools, then says it is done. */
function scriptCall(
  test: ArtemisTest,
  name: string,
  input: Record<string, unknown>,
  id = 'toolu_1',
) {
  test.claude.script.push(
    { blocks: [{ type: 'tool_use', id, name, input }], stopReason: 'tool_use' },
    { blocks: [{ type: 'text', text: 'Done.' }] },
  );
}

/** Starts a turn without waiting for its end. */
async function start(test: ArtemisTest, cookie: string, body: unknown, conversationId?: string) {
  const response = await test.call(
    'POST',
    conversationId === undefined
      ? ARTEMIS_API_PATHS.conversations
      : fillPath(ARTEMIS_API_PATHS.turns, { conversationId }),
    cookie,
    body,
  );
  expect(response.status).toBe(201);
  return (await response.json()) as TurnStarted;
}

/** Follows the turn until it waits for something not in `seen`: what it waits for. */
async function nextWait(
  test: ArtemisTest,
  cookie: string,
  conversationId: string,
  seen: readonly Wait[] = [],
): Promise<Wait> {
  const response = await test.call(
    'GET',
    fillPath(ARTEMIS_API_PATHS.turn, { conversationId }),
    cookie,
  );
  const reader = response.body?.getReader();
  if (!reader) throw new Error('No turn is running.');
  const decoder = new TextDecoder();
  let text = '';
  const skipped = new Set(seen.map(({ id }) => id));
  for (;;) {
    const { done, value } = await reader.read();
    if (done) throw new Error('The turn ended without waiting.');
    text += decoder.decode(value, { stream: true });
    const chunks = text.split('\n\n');
    text = chunks.pop() ?? '';
    for (const chunk of chunks) {
      if (!chunk.startsWith(`event: ${TURN_EVENT_NAME}`)) continue;
      const event = JSON.parse(chunk.slice(chunk.indexOf('data: ') + 6)) as TurnEvent;
      if (event.type === 'waiting' && !skipped.has(event.wait.id)) {
        await reader.cancel();
        return event.wait;
      }
    }
  }
}

const answerPath = (conversationId: string, waitId: string) =>
  fillPath(ARTEMIS_API_PATHS.turnWait, { conversationId, waitId });

const answer = (
  test: ArtemisTest,
  cookie: string,
  conversationId: string,
  waitId: string,
  body: WaitAnswer,
) => test.call('POST', answerPath(conversationId, waitId), cookie, body);

const lastAnswerOf = (conversation: Conversation) =>
  conversation.messages.at(-1) as AssistantMessage;

describe('the assistant’s entities', () => {
  it('tells Claude the types reached, and finds entities through the core', async () => {
    const test = createArtemisTest();
    const ada = await test.signedIn(ADA, false, [...READ_EVENTS]);
    dentist(test);
    test.entities.state.unavailable.add('elsewhere');
    test.entities.state.providers.push({
      type: EVENT_TYPE.id,
      provider: {
        id: 'elsewhere',
        name: 'Elsewhere',
        url: 'http://localhost:4800/',
        iconUrl: 'http://localhost:4800/icon.svg',
        operations: ['list', 'read'],
        consented: true,
      },
    });
    scriptCall(test, TOOL_NAMES.findEntities, { type: 'calendar.event', search: 'dentist' });

    const { conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'When is my dentist?',
    });

    const context = firstTextOf(test.claude.requests[0]);
    expect(context).toContain('<entity_types>');
    expect(context).toContain('- calendar.event: Event / Events; you may: list, read;');
    // Drive's items are not granted: Claude isn't told of them.
    expect(context).not.toContain('drive.item');
    const [result] = toolResultsOf(test.claude.requests[1]);
    expect(result?.is_error).toBeFalsy();
    expect(result?.content).toContain('1 found.');
    expect(result?.content).toContain('Unavailable now, their entities missing: Elsewhere.');
    expect(result?.content).toContain('<entity_data>');
    expect(result?.content).toContain('"title": "Dentist"');
    expect(test.entities.state.calls).toContainEqual(
      expect.objectContaining({
        method: 'GET',
        path: '/api/entities/calendar.event',
        search: '?search=dentist',
      }),
    );
    expect(lastAnswerOf(conversation).parts).toContainEqual(
      expect.objectContaining({ kind: 'tool', tool: TOOL_NAMES.findEntities, status: 'done' }),
    );
  });

  it('turns the core’s refusals into tool errors', async () => {
    const test = createArtemisTest();
    const ada = await test.signedIn(ADA, false, [...READ_EVENTS]);
    scriptCall(test, TOOL_NAMES.readEntity, {
      ref: { type: 'calendar.event', providerId: 'calendar', ownerId: ADA.id, id: 'gone' },
    });
    await test.send(ada, { kind: 'message', parentId: null, text: 'Read it.' });
    expect(toolResultsOf(test.claude.requests[1])[0]).toMatchObject({
      is_error: true,
      content: expect.stringContaining('Not found: No such entity.'),
    });

    // Signed out of the core: the types are unknown, and the tool says so.
    test.entities.state.refuse = { status: 401, message: 'Sign in again.' };
    scriptCall(test, TOOL_NAMES.findEntities, { type: 'calendar.event' });
    await test.send(ada, { kind: 'message', parentId: null, text: 'Find them.' });
    expect(firstTextOf(test.claude.requests[2])).toContain('Unknown now: the core did not answer.');
    expect(toolResultsOf(test.claude.requests[3])[0]).toMatchObject({
      is_error: true,
      content: expect.stringContaining('signed out'),
    });

    // The core could not renew the session: it ended, and Ada signs in again.
    const message = { kind: 'message', parentId: null, text: 'Hello?' };
    expect((await test.call('POST', ARTEMIS_API_PATHS.conversations, ada, message)).status).toBe(
      401,
    );
    const again = await test.signedIn(ADA, false, [...READ_EVENTS]);

    // A type no app provides any more.
    test.entities.state.refuse = undefined;
    scriptCall(test, TOOL_NAMES.describeEntityType, { type: 'contacts.contact' });
    await test.send(again, { kind: 'message', parentId: null, text: 'Describe it.' });
    expect(toolResultsOf(test.claude.requests[5])[0]).toMatchObject({
      is_error: true,
      content: expect.stringContaining('No type `contacts.contact` now'),
    });
  });

  it('changes an entity once the person allows it, and refuses a second answer', async () => {
    const test = createArtemisTest();
    const ada = await test.signedIn(ADA, false, [...EVENTS]);
    const event = dentist(test);
    scriptCall(test, TOOL_NAMES.updateEntity, {
      ref: ref(event),
      data: { title: 'Dentist (moved)' },
      confirm: true,
    });

    const started = await start(test, ada, { kind: 'message', parentId: null, text: 'Rename it.' });
    const wait = await nextWait(test, ada, started.conversationId);
    expect(wait).toMatchObject({
      kind: 'confirmation',
      toolUseId: 'toolu_1',
      change: {
        operation: 'update',
        type: 'calendar.event',
        typeNames: { en: 'Event', fr: 'Événement' },
        title: 'Dentist',
        providerName: 'Calendar',
        fields: [{ name: 'title', before: 'Dentist', after: 'Dentist (moved)' }],
      },
    });
    // Nothing changed while the person decides.
    expect(test.entities.state.calls.some(({ method }) => method === 'PATCH')).toBe(false);

    const allowed = await answer(test, ada, started.conversationId, wait.id, {
      kind: 'confirmation',
      decision: 'allow',
    });
    expect(allowed.status).toBe(204);
    await test.follow(ada, started.conversationId);

    // The provider takes the data whole: the other fields stay.
    expect(event.data).toEqual({
      title: 'Dentist (moved)',
      start: '2026-12-08T09:00:00Z',
      end: '2026-12-08T10:00:00Z',
    });
    expect(toolResultsOf(test.claude.requests[1])[0]?.content).toMatch(
      /^The person allowed it\. Changed\./,
    );
    const again = await answer(test, ada, started.conversationId, wait.id, {
      kind: 'confirmation',
      decision: 'allow',
    });
    expect(again.status).toBe(404);
  });

  it('answers a closed wait with a conflict while the turn runs', async () => {
    const test = createArtemisTest();
    const ada = await test.signedIn(ADA, false, [...EVENTS]);
    const event = dentist(test);
    test.claude.script.push(
      {
        blocks: [
          {
            type: 'tool_use',
            id: 'toolu_1',
            name: TOOL_NAMES.deleteEntity,
            input: { ref: ref(event), confirm: true },
          },
        ],
        stopReason: 'tool_use',
      },
      {
        blocks: [
          {
            type: 'tool_use',
            id: 'toolu_2',
            name: TOOL_NAMES.updateEntity,
            input: { ref: ref(event), data: { title: 'Kept' }, confirm: true },
          },
        ],
        stopReason: 'tool_use',
      },
      { blocks: [{ type: 'text', text: 'Kept it.' }] },
    );

    const started = await start(test, ada, { kind: 'message', parentId: null, text: 'Tidy up.' });
    const first = await nextWait(test, ada, started.conversationId);
    expect(first).toMatchObject({ change: { operation: 'delete', title: 'Dentist', fields: [] } });
    const denied = await answer(test, ada, started.conversationId, first.id, {
      kind: 'confirmation',
      decision: 'deny',
    });
    expect(denied.status).toBe(204);

    const second = await nextWait(test, ada, started.conversationId, [first]);
    expect(second.toolUseId).toBe('toolu_2');
    // The first wait ended: answering it again is a conflict; a page's answer doesn't fit.
    expect(
      (
        await answer(test, ada, started.conversationId, first.id, {
          kind: 'confirmation',
          decision: 'allow',
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await answer(test, ada, started.conversationId, second.id, {
          kind: 'page-action',
          pageId: 'page-load-one',
          result: { ok: true, output: null },
        })
      ).status,
    ).toBe(400);
    // Another account can't answer it.
    const grace = await test.signedIn({
      id: 'b1e2c3d4-0000-4000-8000-000000000001',
      name: 'Grace Hopper',
    });
    expect(
      (
        await answer(test, grace, started.conversationId, second.id, {
          kind: 'confirmation',
          decision: 'allow',
        })
      ).status,
    ).toBe(404);

    // Stopping the answer ends its waits.
    await test.call(
      'DELETE',
      fillPath(ARTEMIS_API_PATHS.turn, { conversationId: started.conversationId }),
      ada,
    );
    expect(test.entities.state.entities).toContain(event);
    expect(toolResultsOf(test.claude.requests[1])[0]).toMatchObject({
      is_error: true,
      content: expect.stringContaining('declined'),
    });
    expect(test.entities.state.calls.some(({ method }) => method !== 'GET')).toBe(false);
  });

  it('allows every change of the rest of the answer at once', async () => {
    const test = createArtemisTest();
    const ada = await test.signedIn(ADA, false, [...EVENTS]);
    test.claude.script.push(
      {
        blocks: [
          {
            type: 'tool_use',
            id: 'toolu_1',
            name: TOOL_NAMES.createEntity,
            input: {
              type: 'calendar.event',
              providerId: 'calendar',
              data: { title: 'Gym', start: '2026-12-09T18:00:00Z', end: '2026-12-09T19:00:00Z' },
              confirm: true,
            },
          },
        ],
        stopReason: 'tool_use',
      },
      {
        blocks: [
          {
            type: 'tool_use',
            id: 'toolu_2',
            name: TOOL_NAMES.createEntity,
            input: {
              type: 'calendar.event',
              providerId: 'calendar',
              data: { title: 'Swim', start: '2026-12-10T18:00:00Z', end: '2026-12-10T19:00:00Z' },
              confirm: true,
            },
          },
        ],
        stopReason: 'tool_use',
      },
      { blocks: [{ type: 'text', text: 'Both added.' }] },
    );

    const started = await start(test, ada, { kind: 'message', parentId: null, text: 'Add both.' });
    const wait = await nextWait(test, ada, started.conversationId);
    expect(wait).toMatchObject({
      change: {
        operation: 'create',
        title: 'Gym',
        fields: expect.arrayContaining([{ name: 'title', after: 'Gym' }]),
      },
    });
    await answer(test, ada, started.conversationId, wait.id, {
      kind: 'confirmation',
      decision: 'allow-all',
    });
    const events = await test.follow(ada, started.conversationId);

    expect(events.filter(({ type }) => type === 'waiting')).toHaveLength(1);
    expect(
      test.entities.state.entities.map(({ data }) => (data as { title: string }).title),
    ).toEqual(['Gym', 'Swim']);
    expect(toolResultsOf(test.claude.requests[1])[0]?.content).toMatch(
      /^The person allowed it, and every other change of this answer/,
    );
    expect(toolResultsOf(test.claude.requests[2]).at(-1)?.content).toMatch(
      /^The person had allowed every change of this answer\. Created\./,
    );
  });

  it('makes a change at once when Claude asks no one', async () => {
    const test = createArtemisTest();
    const ada = await test.signedIn(ADA, false, [...EVENTS]);
    const event = dentist(test);
    scriptCall(test, TOOL_NAMES.updateEntity, { ref: ref(event), data: { title: 'Moved' } });

    const started = await start(test, ada, { kind: 'message', parentId: null, text: 'Rename it.' });
    const events = await test.follow(ada, started.conversationId);

    expect(events.some(({ type }) => type === 'waiting')).toBe(false);
    expect(event.data).toMatchObject({ title: 'Moved' });
    expect(toolResultsOf(test.claude.requests[1])[0]?.content).toMatch(/^Changed\./);
  });

  it('runs a page action on the page the message came from', async () => {
    const test = createArtemisTest();
    const ada = await test.signedIn(ADA, false, [...READ_EVENTS]);
    scriptCall(test, TOOL_NAMES.pageAction, { action: 'show_date', input: { date: '2026-12-24' } });

    const started = await start(test, ada, {
      kind: 'message',
      parentId: null,
      text: 'Show me Christmas Eve.',
      page: PAGE,
    });
    const wait = await nextWait(test, ada, started.conversationId);
    expect(wait).toMatchObject({
      kind: 'page-action',
      pageId: 'page-load-one',
      action: 'show_date',
      input: { date: '2026-12-24' },
    });
    // Another load of the page (or another page) can't answer it.
    const elsewhere = await answer(test, ada, started.conversationId, wait.id, {
      kind: 'page-action',
      pageId: 'page-load-two',
      result: { ok: true, output: null },
    });
    expect(elsewhere.status).toBe(400);
    const done = await answer(test, ada, started.conversationId, wait.id, {
      kind: 'page-action',
      pageId: 'page-load-one',
      result: { ok: true, output: { shown: '2026-12-24' } },
    });
    expect(done.status).toBe(204);
    await test.follow(ada, started.conversationId);

    const context = firstTextOf(test.claude.requests[0]);
    expect(context).toContain('<page>');
    expect(context).toContain('"app": "Calendar"');
    expect(context).toContain('"name": "show_date"');
    expect(toolResultsOf(test.claude.requests[1])[0]?.content).toContain('"shown": "2026-12-24"');

    // A message from no page: no action to run.
    scriptCall(test, TOOL_NAMES.pageAction, { action: 'show_date', input: {} });
    await test.send(
      ada,
      { kind: 'message', parentId: started.messageId, text: 'Again.' },
      started.conversationId,
    );
    expect(toolResultsOf(test.claude.requests[3]).at(-1)).toMatchObject({
      is_error: true,
      content: expect.stringContaining('came from no page'),
    });

    // An action the page doesn't offer.
    scriptCall(test, TOOL_NAMES.pageAction, { action: 'print', input: {} });
    await test.send(ada, { kind: 'message', parentId: null, text: 'Print it.', page: PAGE });
    expect(toolResultsOf(test.claude.requests[5]).at(-1)).toMatchObject({
      is_error: true,
      content: expect.stringContaining('no action `print`'),
    });
  });

  it('snapshots the entities attached to a message', async () => {
    const test = createArtemisTest();
    const ada = await test.signedIn(ADA, false, [...READ_EVENTS]);
    const event = dentist(test);

    const { started, conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Move this one?',
      entities: [{ ...ref(event), via: null }],
    });

    const person = conversation.messages[0] as PersonMessage;
    expect(person.entities).toEqual([
      { ...ref(event), via: null, title: 'Dentist', providerName: 'Calendar', file: false },
    ]);
    expect(firstTextOf(test.claude.requests[0])).toContain('<entities>');
    expect(firstTextOf(test.claude.requests[0])).toContain('"title": "Dentist"');

    // Changed since, the entity is still given as it was when the message was sent.
    event.data = { ...(event.data as object), title: 'Orthodontist' };
    await test.send(
      ada,
      { kind: 'message', parentId: started.messageId, text: 'And now?' },
      started.conversationId,
    );
    const history = JSON.stringify(messagesOf(test.claude.requests[1]));
    expect(history).toContain('Dentist');
    expect(history).not.toContain('Orthodontist');

    // Out of reach, an entity refuses the message: nothing is saved.
    const refused = await test.call('POST', ARTEMIS_API_PATHS.conversations, ada, {
      kind: 'message',
      parentId: null,
      text: 'And this?',
      entities: [{ ...ref(event), id: 'gone', via: null }],
    });
    expect(refused.status).toBe(422);
    expect(await refused.json()).toMatchObject({
      error: { message: 'An attached entity can’t be reached any more: No such entity.' },
    });
  });

  it('gives a file entity’s content as an attachment', async () => {
    const test = createArtemisTest();
    const ada = await test.signedIn(ADA, false, ['drive.item:read']);
    const item = test.entities.add(ITEM_TYPE, 'drive', ADA.id, 'item-1', {
      name: 'notes.md',
      contentType: 'text/markdown',
      size: 12,
    });
    test.entities.state.contents.set('item-1', {
      contentType: 'text/markdown',
      bytes: new TextEncoder().encode('# Shopping\n'),
    });

    const { conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Summarize it.',
      entities: [{ ...ref(item), via: null }],
    });

    const person = conversation.messages[0] as PersonMessage;
    expect(person.entities[0]).toMatchObject({ title: 'notes.md', file: true });
    // Shown as an entity, not as a file of its own.
    expect(person.files).toEqual([]);
    const [given] = [...test.claude.files.values()];
    expect(given?.name).toBe('notes.md');
    expect(firstTextOf(test.claude.requests[0])).toContain('Its content is attached as a file.');
    expect(test.entities.state.calls).toContainEqual(
      expect.objectContaining({
        path: `/api/entities/drive.item/drive/${ADA.id}/item-1/operations/content`,
      }),
    );
  });

  it('reads a file’s content when Claude asks, given at once or in its container', async () => {
    const test = createArtemisTest();
    const ada = await test.signedIn(ADA, false, ['drive.item:read']);
    const notes = test.entities.add(ITEM_TYPE, 'drive', ADA.id, 'item-1', {
      name: 'notes.md',
      contentType: 'text/markdown',
      size: 10,
    });
    test.entities.state.contents.set('item-1', {
      contentType: 'text/markdown',
      bytes: new TextEncoder().encode('# Shopping'),
    });
    const budget = test.entities.add(ITEM_TYPE, 'drive', ADA.id, 'item-2', {
      name: 'budget.xlsx',
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      size: 4,
    });
    test.entities.state.contents.set('item-2', {
      contentType: 'application/octet-stream',
      bytes: new Uint8Array([80, 75, 3, 4]),
    });
    test.claude.script.push(
      {
        blocks: [
          {
            type: 'tool_use',
            id: 'toolu_1',
            name: TOOL_NAMES.readEntityFile,
            input: { ref: ref(notes) },
          },
          {
            type: 'tool_use',
            id: 'toolu_2',
            name: TOOL_NAMES.readEntityFile,
            input: { ref: ref(budget), into: 'context' },
          },
        ],
        stopReason: 'tool_use',
      },
      { blocks: [{ type: 'text', text: 'Done.' }] },
    );

    await test.send(ada, { kind: 'message', parentId: null, text: 'What do these say?' });

    const turn = messagesOf(test.claude.requests[1]).at(-1)?.content ?? [];
    const [read, copied] = turn.filter((block) => block.type === 'tool_result') as unknown as {
      content: { type: string; text?: string; title?: string }[] | string;
    }[];
    // A text is given at once, as a document.
    expect(read?.content).toEqual([
      expect.objectContaining({ type: 'text', text: expect.stringContaining('“notes.md”') }),
      expect.objectContaining({ type: 'document', title: 'notes.md' }),
    ]);
    // A spreadsheet can't be: it goes into the container, after the results.
    expect(copied?.content).toContain('copied into your container');
    expect(turn.at(-1)).toMatchObject({ type: 'container_upload' });
    const names = [...test.claude.files.values()].map((file) => file.name);
    expect(names).toEqual(['notes.md', 'budget.xlsx']);
  });

  it('refuses to read a type that has no files', async () => {
    const test = createArtemisTest();
    const ada = await test.signedIn(ADA, false, [...READ_EVENTS]);
    const event = dentist(test);
    scriptCall(test, TOOL_NAMES.readEntityFile, { ref: ref(event) });

    await test.send(ada, { kind: 'message', parentId: null, text: 'Read it.' });

    const [result] = toolResultsOf(test.claude.requests[1]);
    expect(result?.is_error).toBe(true);
    expect(result?.content).toContain('has no files');
  });

  it('keeps temporary chats that know nothing of the person away from entities', async () => {
    const test = createArtemisTest();
    const ada = await test.signedIn(ADA, false, [...READ_EVENTS]);
    const event = dentist(test);

    await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Hello.',
      temporary: 'unpersonalized',
      page: PAGE,
    });
    const tools = (test.claude.requests[0]?.tools ?? []) as { name: string }[];
    expect(tools.map(({ name }) => name)).not.toContain(TOOL_NAMES.findEntities);
    const context = firstTextOf(test.claude.requests[0]);
    expect(context).not.toContain('<entity_types>');
    expect(context).not.toContain('<page>');

    const refused = await test.call('POST', ARTEMIS_API_PATHS.conversations, ada, {
      kind: 'message',
      parentId: null,
      text: 'This one.',
      temporary: 'unpersonalized',
      entities: [{ ...ref(event), via: null }],
    });
    expect(refused.status).toBe(400);
  });
});
