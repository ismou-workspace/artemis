import type { AssistantMessage, Conversation } from '@ismou-workspace/artemis-contracts';
import { describe, expect, it } from 'vitest';
import type { MessageRecord } from '../../../src/modules/conversations/message.repository';
import { jevTranscript } from '../../../src/modules/effort/effort.service';
import { createArtemisTest } from '../../support/artemis-test-app';

const answerOf = (conversation: Conversation) => conversation.messages.at(-1) as AssistantMessage;

describe('effort', () => {
  it('writes an Auto answer at medium while TypeSafe is not set', async () => {
    const test = createArtemisTest();
    const { conversation } = await test.send(test.signedIn(), {
      kind: 'message',
      parentId: null,
      text: 'Hello',
    });

    expect(answerOf(conversation)).toMatchObject({ effort: 'auto', effortLevel: 'medium' });
    expect(test.claude.requests[0]?.output_config).toEqual({ effort: 'medium' });
    expect(test.typesafe.requests).toEqual([]);
  });

  it("lets Jev pick an Auto answer's level from what was said", async () => {
    const test = createArtemisTest({ services: { anthropic: true, typesafe: true } });
    test.typesafe.level = 'high';
    const { conversation } = await test.send(test.signedIn(), {
      kind: 'message',
      parentId: null,
      text: 'Prove that there are infinitely many primes.',
    });

    expect(answerOf(conversation)).toMatchObject({ effort: 'auto', effortLevel: 'high' });
    expect(test.claude.requests[0]?.output_config).toEqual({ effort: 'high' });
    expect(test.typesafe.requests).toEqual([
      {
        model: 'jev-latest',
        state: {
          transcript: [{ role: 'user', text: 'Prove that there are infinitely many primes.' }],
        },
        questions: {
          reasoning_effort: expect.objectContaining({
            type: 'choice',
            criteria: expect.objectContaining({
              low: expect.any(String),
              medium: expect.any(String),
              high: expect.any(String),
            }),
          }),
        },
      },
    ]);
  });

  it('writes an Auto answer at medium when Jev gives no level', async () => {
    const test = createArtemisTest({ services: { anthropic: true, typesafe: true } });
    test.typesafe.status = 503;
    const { conversation } = await test.send(test.signedIn(), {
      kind: 'message',
      parentId: null,
      text: 'Hello',
    });

    expect(answerOf(conversation)).toMatchObject({
      status: 'complete',
      effort: 'auto',
      effortLevel: 'medium',
    });
  });

  it('keeps a chosen level for the next answers, without asking Jev', async () => {
    const test = createArtemisTest({ services: { anthropic: true, typesafe: true } });
    const ada = test.signedIn();
    const first = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Hello',
      effort: 'low',
    });
    const next = await test.send(
      ada,
      { kind: 'message', parentId: answerOf(first.conversation).id, text: 'And then?' },
      first.started.conversationId,
    );

    expect(answerOf(next.conversation)).toMatchObject({ effort: 'low', effortLevel: 'low' });
    expect(test.claude.requests.map((request) => request.output_config)).toEqual([
      { effort: 'low' },
      { effort: 'low' },
    ]);
    expect(test.typesafe.requests).toEqual([]);
  });
});

describe("Jev's transcript", () => {
  const at = new Date('2026-12-06T10:00:00Z');
  const person = (id: string, text: string, fileIds: string[] = []): MessageRecord => ({
    id,
    conversationId: 'c',
    parentId: null,
    createdAt: at,
    author: 'person',
    content: {
      text,
      attachments: fileIds.map((fileId) => ({ fileId, mode: 'text', sandboxPath: null })),
      memories: [],
      context: '',
    },
  });
  const answer = (id: string, text: string): MessageRecord => ({
    id,
    conversationId: 'c',
    parentId: null,
    createdAt: at,
    author: 'assistant',
    model: 'claude-opus-5-5',
    effort: 'auto',
    effortLevel: 'medium',
    status: 'complete',
    error: null,
    content: {
      steps: [
        { blocks: [{ type: 'text', text, citations: null }], results: [], outputs: {}, times: [] },
      ],
    },
  });

  it("names the person's files, never sends their contents, and cuts long messages", () => {
    const transcript = jevTranscript(
      [person('1', 'x'.repeat(5_000), ['f1']), answer('2', 'Read it.')],
      new Map([['f1', 'notes.txt']]),
    );

    expect(transcript).toEqual([
      { role: 'user', text: 'x'.repeat(1_000), files: ['notes.txt'] },
      { role: 'assistant', text: 'Read it.' },
    ]);
  });

  it('keeps the latest messages that fit', () => {
    const path = Array.from({ length: 10 }, (_, index) =>
      index % 2 === 0
        ? person(String(index), 'q'.repeat(900))
        : answer(String(index), 'a'.repeat(900)),
    );

    const transcript = jevTranscript(path, new Map());
    expect(transcript.length).toBeLessThan(path.length);
    expect(transcript.at(-1)).toEqual({ role: 'assistant', text: 'a'.repeat(900) });
    expect(JSON.stringify(transcript).length).toBeLessThanOrEqual(2_000);
  });
});
