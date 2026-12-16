import { ARTEMIS_API_PATHS, type ConversationCompaction } from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { compactionGroupOf } from '../../../src/modules/compaction/compaction.routes';
import { ADA, createArtemisTest, GRACE } from '../../support/artemis-test-app';
import { chunkOf } from './compaction-fixtures';

describe('a compacted span, as the API says it', () => {
  it('keeps its turns, its summaries and its ledger, and its date as text', () => {
    const group = compactionGroupOf(
      chunkOf({
        shortId: 's-ab23c',
        endMessageId: 'answer-6',
        firstTurn: 1,
        lastTurn: 6,
        ledger: [{ turn: 2, tool: 'web_search', input: 'engines', outcome: 'done' }],
        createdAt: new Date('2026-12-16T10:00:00.000Z'),
      }),
    );

    expect(group).toEqual({
      id: 's-ab23c',
      endMessageId: 'answer-6',
      firstTurn: 1,
      lastTurn: 6,
      small: 'A short summary.',
      detailed: '## Intent and context\nDetailed text.',
      keywords: [],
      ledger: [{ turn: 2, tool: 'web_search', input: 'engines', outcome: 'done' }],
      model: 'glm-5.3-flash',
      inputTokens: 0,
      outputTokens: 0,
      createdAt: '2026-12-16T10:00:00.000Z',
    });
  });
});

describe('the compacted spans of a conversation, for developer mode', () => {
  it('are read by an administrator who turned developer mode on, and by no one else', async () => {
    const test = createArtemisTest();
    const administrator = test.signedIn(ADA, true);
    const member = test.signedIn(GRACE);
    const { conversation } = await test.send(administrator, {
      kind: 'message',
      parentId: null,
      text: 'Hello',
    });
    const path = fillPath(ARTEMIS_API_PATHS.compaction, { conversationId: conversation.id });
    const read = (cookie: string) => test.call('GET', path, cookie);

    // Off until the administrator turns developer mode on.
    expect((await read(administrator)).status).toBe(403);

    const saved = await test.call('PUT', ARTEMIS_API_PATHS.preferences, administrator, {
      instructions: '',
      memory: true,
      developerMode: true,
    });
    expect(saved.status).toBe(200);

    const shown = await read(administrator);
    expect(shown.status).toBe(200);
    const body = (await shown.json()) as ConversationCompaction;
    // Nothing is compacted in a short conversation: one full turn, which cannot be compacted yet.
    expect(body.status).toBe('idle');
    expect(body.spans).toEqual([]);
    expect(body.budget).toMatchObject({
      turns: 1,
      compactedTurns: 0,
      summariesShown: 0,
      compactable: false,
      triggerTokens: 60_000,
      windowTokens: 1_000_000,
    });
    expect(body.budget.tokens).toBe(
      body.budget.turnTokens + body.budget.summaryTokens + body.budget.overheadTokens,
    );

    // Another account, even one that turned developer mode on, is not an administrator.
    await test.call('PUT', ARTEMIS_API_PATHS.preferences, member, {
      instructions: '',
      memory: true,
      developerMode: true,
    });
    expect((await read(member)).status).toBe(403);
  });

  it('is refused for a conversation of another account', async () => {
    const test = createArtemisTest();
    const administrator = test.signedIn(ADA, true);
    const other = test.signedIn(GRACE, true);
    await test.call('PUT', ARTEMIS_API_PATHS.preferences, other, {
      instructions: '',
      memory: true,
      developerMode: true,
    });
    const { conversation } = await test.send(administrator, {
      kind: 'message',
      parentId: null,
      text: 'Hello',
    });
    const path = fillPath(ARTEMIS_API_PATHS.compaction, { conversationId: conversation.id });

    expect((await test.call('GET', path, other)).status).toBe(404);
  });
});
