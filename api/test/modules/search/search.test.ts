import {
  ARTEMIS_API_PATHS,
  type ConversationSummary,
  type MessageResult,
  SEARCH_KIND_COUNT,
  SEARCH_PREVIEW_COUNT,
  type SearchKind,
  type SearchResults,
  TOOL_NAMES,
} from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { createMessageRepository } from '../../../src/modules/conversations/message.repository';
import { readableText } from '../../../src/modules/search/message-search-text';
import { type ArtemisTest, createArtemisTest, GRACE } from '../../support/artemis-test-app';

async function search(test: ArtemisTest, cookie: string, q: string, kind?: SearchKind) {
  const params = new URLSearchParams({ q });
  if (kind) params.set('kind', kind);
  const response = await test.call('GET', `${ARTEMIS_API_PATHS.search}?${params}`, cookie);
  expect(response.status).toBe(200);
  return (await response.json()) as SearchResults;
}

const conversationsOf = (results: SearchResults) =>
  (results.groups.find((group) => group.kind === 'conversations')?.items ??
    []) as ConversationSummary[];

const messagesOf = (results: SearchResults) =>
  (results.groups.find((group) => group.kind === 'messages')?.items ?? []) as MessageResult[];

const totals = (results: SearchResults) =>
  Object.fromEntries(results.groups.map((group) => [group.kind, group.total]));

/** Starts a conversation named `title`, the person writing `text`, Claude answering `answer`. */
async function talk(
  test: ArtemisTest,
  cookie: string,
  title: string,
  text: string,
  answer = 'Done.',
) {
  test.claude.title = title;
  test.claude.script.push({ blocks: [{ type: 'text', text: answer }] });
  return test.send(cookie, { kind: 'message', parentId: null, text });
}

describe('search', () => {
  it('finds conversations by their title, and messages by what people and Claude wrote', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const lisbon = await talk(
      test,
      ada,
      'Été à Lisbonne',
      'Where should I eat in Lisbon?',
      'Try the **pastéis** de nata in Belém.',
    );
    await talk(test, ada, 'Analytical engines', 'Tell me about Babbage.');

    const byTitle = await search(test, ada, 'ete LISB');
    expect(conversationsOf(byTitle)).toEqual([
      {
        id: lisbon.started.conversationId,
        title: 'Été à Lisbonne',
        projectId: null,
        temporary: null,
        updatedAt: expect.any(String),
        running: false,
        unread: false,
      },
    ]);

    const byText = await search(test, ada, 'PASTEIS');
    expect(conversationsOf(byText)).toEqual([]);
    const answer = lisbon.conversation.messages[1];
    expect(messagesOf(byText)).toEqual([
      {
        id: answer?.id,
        conversation: { id: lisbon.started.conversationId, title: 'Été à Lisbonne' },
        author: 'assistant',
        createdAt: answer?.metadata?.createdAt,
        // Its Markdown as it reads.
        excerpt: 'Try the pastéis de nata in Belém.',
      },
    ]);

    // A word's start finds it, as it is typed.
    const person = await search(test, ada, 'lisb');
    expect(messagesOf(person).map((message) => [message.id, message.author])).toEqual([
      [lisbon.conversation.messages[0]?.id, 'person'],
    ]);
    expect(totals(person)).toEqual({ conversations: 1, messages: 1 });
  });

  it('cuts long messages around what matched', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const filler = Array.from({ length: 40 }, (_, index) => `word${index}`).join(' ');
    await talk(test, ada, 'Long', `${filler} kettle ${filler}`);

    const [found] = messagesOf(await search(test, ada, 'kettle'));
    expect(found?.excerpt).toContain('kettle');
    expect(found?.excerpt.startsWith('…')).toBe(true);
    expect(found?.excerpt.endsWith('…')).toBe(true);
    expect(found?.excerpt.split(' ').length).toBeLessThan(20);
  });

  it("leaves out Claude's reasoning, what its tools gave, and the visuals' data", async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    test.claude.script.push({
      blocks: [
        { type: 'thinking', thinking: 'The zebra is striped.' },
        {
          type: 'server_tool_use',
          id: 'srvtoolu_search',
          name: TOOL_NAMES.webSearch,
          input: { query: 'giraffe' },
        },
        {
          type: 'result',
          block: {
            type: 'web_search_tool_result',
            tool_use_id: 'srvtoolu_search',
            content: [
              {
                type: 'web_search_result',
                title: 'Giraffes of Kenya',
                url: 'https://example.org/giraffe',
                encrypted_content: 'encrypted',
                page_age: null,
              },
            ],
          },
        },
        {
          type: 'text',
          text: 'Here they are.\n\n```images\n{"queries":["okapi"]}\n```\n\n```python\nprint("ocelot")\n```',
        },
      ],
    });
    await test.send(ada, { kind: 'message', parentId: null, text: 'Show me animals.' });

    for (const word of ['zebra', 'giraffe', 'okapi']) {
      expect(totals(await search(test, ada, word))).toEqual({ conversations: 0, messages: 0 });
    }
    // Code Claude wrote is its text.
    expect(totals(await search(test, ada, 'ocelot')).messages).toBe(1);
  });

  it("never finds temporary conversations, nor other accounts'", async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const grace = test.signedIn(GRACE);
    test.claude.title = 'Secret plans';
    await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'A secret kettle.',
      temporary: 'personalized',
    });
    await talk(test, grace, 'Secret kettle', 'Grace’s kettle.');
    const kept = await talk(test, ada, 'Tea', 'A kettle for tea.');

    const found = await search(test, ada, 'kettle');
    expect(totals(found)).toEqual({ conversations: 0, messages: 1 });
    expect(messagesOf(found)[0]?.conversation.id).toBe(kept.started.conversationId);
    expect(totals(await search(test, ada, 'secret'))).toEqual({ conversations: 0, messages: 0 });

    // With no query: the account's latest conversations, kept ones only.
    const recent = await search(test, ada, '');
    expect(recent.groups).toEqual([
      { kind: 'conversations', total: 1, items: [expect.objectContaining({ title: 'Tea' })] },
    ]);
  });

  it('gives a few results of each kind, or more of the kind asked for', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const count = SEARCH_PREVIEW_COUNT + 2;
    for (let index = 0; index < count; index++) {
      await talk(test, ada, `Garden ${index}`, `Roses, take ${index}.`);
    }

    const all = await search(test, ada, 'garden roses');
    // Each word must match: no conversation's title holds "roses", no message "garden".
    expect(totals(all)).toEqual({ conversations: 0, messages: 0 });

    const gardens = await search(test, ada, 'garden');
    expect(totals(gardens)).toEqual({ conversations: count, messages: 0 });
    expect(conversationsOf(gardens)).toHaveLength(SEARCH_PREVIEW_COUNT);
    // Latest first.
    expect(conversationsOf(gardens)[0]?.title).toBe(`Garden ${count - 1}`);

    const roses = await search(test, ada, 'roses');
    expect(totals(roses)).toEqual({ conversations: 0, messages: count });
    expect(messagesOf(roses)).toHaveLength(SEARCH_PREVIEW_COUNT);

    const onlyRoses = await search(test, ada, 'roses', 'messages');
    expect(totals(onlyRoses)).toEqual({ conversations: 0, messages: count });
    expect(conversationsOf(onlyRoses)).toEqual([]);
    expect(messagesOf(onlyRoses)).toHaveLength(Math.min(count, SEARCH_KIND_COUNT));

    expect(conversationsOf(await search(test, ada, 'garden', 'conversations'))).toHaveLength(count);
    expect(conversationsOf(await search(test, ada, ''))).toHaveLength(SEARCH_PREVIEW_COUNT);
    expect(totals(await search(test, ada, '?!'))).toEqual({ conversations: 0, messages: 0 });
    expect((await test.call('GET', `${ARTEMIS_API_PATHS.search}?q=a&kind=files`, ada)).status).toBe(
      400,
    );
  });

  it('follows the messages as they are written, edited, written again and deleted', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const first = await talk(test, ada, 'Kettles', 'Which kettle?', 'The copper one.');
    const conversationId = first.started.conversationId;
    const [question, answer] = first.conversation.messages;

    // An answer written again: both versions are found.
    test.claude.script.push({ blocks: [{ type: 'text', text: 'The steel one.' }] });
    await test.send(ada, { kind: 'retry', messageId: answer?.id ?? '' }, conversationId);
    expect(totals(await search(test, ada, 'copper')).messages).toBe(1);
    expect(totals(await search(test, ada, 'steel')).messages).toBe(1);

    // A message edited: its new version too.
    await test.send(
      ada,
      { kind: 'message', parentId: question?.metadata?.parentId ?? null, text: 'Which teapot?' },
      conversationId,
    );
    expect(totals(await search(test, ada, 'teapot')).messages).toBe(1);
    expect(totals(await search(test, ada, 'kettle')).messages).toBe(1);

    const deleted = await test.call(
      'DELETE',
      fillPath(ARTEMIS_API_PATHS.conversation, { conversationId }),
      ada,
    );
    expect(deleted.status).toBe(204);
    for (const word of ['copper', 'steel', 'teapot', 'kettle']) {
      expect(totals(await search(test, ada, word))).toEqual({ conversations: 0, messages: 0 });
    }
    const left = test.database.get<{ entries: number; rows: number }>(
      sql`SELECT (SELECT count(*) FROM message_search_entries) AS entries,
        (SELECT count(*) FROM message_search) AS rows`,
    );
    expect(left).toEqual({ entries: 0, rows: 0 });
  });

  it('indexes the messages written before the index', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    await talk(test, ada, 'Kettles', 'Which kettle?', 'The copper one.');
    test.database.run(sql`DELETE FROM message_search`);
    test.database.run(sql`DELETE FROM message_search_entries`);
    expect(totals(await search(test, ada, 'copper')).messages).toBe(0);

    expect(createMessageRepository(test.database).indexMissing()).toBe(2);
    expect(totals(await search(test, ada, 'copper')).messages).toBe(1);
    expect(createMessageRepository(test.database).indexMissing()).toBe(0);
  });
});

describe('readableText', () => {
  it('keeps the words of Markdown, without its marks nor the visuals', () => {
    expect(
      readableText(
        '# Title\n\n> A **bold** [link](https://example.org) and `code`.\n\n- one\n- two\n\n```chart\n{"x":1}\n```\n',
      ),
    ).toBe('Title\n\nA bold link and code.\n\none\ntwo');
  });
});
