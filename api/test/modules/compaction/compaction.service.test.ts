import type { Logger } from '@ismou-workspace/server-kit';
import { describe, expect, it, vi } from 'vitest';
import type { ChunkRecord, NewChunk } from '../../../src/modules/compaction/compaction.repository';
import {
  type CompactionServiceOptions,
  createCompactionService,
} from '../../../src/modules/compaction/compaction.service';
import type { MessageRecord } from '../../../src/modules/conversations/message.repository';
import { answerRecord, CONVERSATION, linearPath, personRecord } from './compaction-fixtures';

const summary = JSON.stringify({
  small: 'Ada moved the archive.',
  detailed: '## Intent and context\nMove the archive.',
  keywords: ['archive'],
});

const logger = { info: () => {}, warn: () => {}, error: () => {} } as unknown as Logger;

function fakeChunks() {
  const rows: ChunkRecord[] = [];
  return {
    rows,
    create(chunk: NewChunk): ChunkRecord {
      const row: ChunkRecord = { ...chunk, id: `chunk-${rows.length + 1}`, createdAt: new Date() };
      rows.push(row);
      return row;
    },
    listByConversation: (conversationId: string) =>
      rows.filter((row) => row.conversationId === conversationId),
    deleteByConversation: () => {},
  };
}

function fakeSummarizer(text = summary) {
  return {
    summarize: vi.fn(
      async (
        _model: string | null,
        _request: { system: string; user: string; signal: AbortSignal },
      ) => ({
        text,
        inputTokens: 10,
        outputTokens: 5,
      }),
    ),
  };
}

function setup(messages: MessageRecord[], summarizer = fakeSummarizer(), running = false) {
  const onCompacted = vi.fn(async () => {});
  const chunks = fakeChunks();
  const options: CompactionServiceOptions = {
    chunks,
    messages: { listByConversation: () => messages },
    summarizer,
    turns: { isRunning: () => running },
    logger,
    onCompacted,
  };
  return { service: createCompactionService(options), chunks, summarizer, onCompacted };
}

const schedule = (service: ReturnType<typeof createCompactionService>, leafId: string) =>
  service.schedule({ conversationId: CONVERSATION, leafId, model: null });

describe('scheduling a chunk', () => {
  it('does nothing below the trigger', async () => {
    const { service, summarizer } = setup(linearPath(2, 3_000));
    schedule(service, 'a2');
    await service.idle();
    expect(summarizer.summarize).not.toHaveBeenCalled();
  });

  it('does nothing with a single full turn, however large', async () => {
    const { service, summarizer } = setup(linearPath(1, 400_000));
    schedule(service, 'a1');
    await service.idle();
    expect(summarizer.summarize).not.toHaveBeenCalled();
  });

  it('compacts the turns before the tail, with the newest kept verbatim', async () => {
    const { service, chunks } = setup(linearPath(6, 40_000));
    schedule(service, 'a6');
    await service.idle();
    expect(chunks.rows).toHaveLength(1);
    const [chunk] = chunks.rows;
    expect(chunk).toMatchObject({ endMessageId: 'a5', firstTurn: 1, lastTurn: 5, parentId: null });
    const state = service.stateOf(CONVERSATION, 'a6');
    expect(state.active?.id).toBe(chunk?.id);
    expect(state.path.slice(state.keptFrom).map((message) => message.id)).toEqual(['p6', 'a6']);
  });

  it('tells once a conversation is compacted, and keeps its chunk if what follows fails', async () => {
    const { service, chunks, onCompacted } = setup(linearPath(6, 40_000));
    onCompacted.mockRejectedValueOnce(new Error('No computer.'));
    schedule(service, 'a6');
    await service.idle();
    expect(onCompacted).toHaveBeenCalledWith(CONVERSATION);
    expect(chunks.rows).toHaveLength(1);
  });

  it('is not scheduled while the conversation has a turn running', async () => {
    const { service, summarizer } = setup(linearPath(6, 40_000), undefined, true);
    schedule(service, 'a6');
    await service.idle();
    expect(summarizer.summarize).not.toHaveBeenCalled();
  });

  it('gives the summarizer the previous summary, and links the new chunk to it', async () => {
    const messages = linearPath(6, 40_000);
    const { service, chunks, summarizer } = setup(messages);
    schedule(service, 'a6');
    await service.idle();
    // Six more turns follow: the next chunk continues from the first one.
    messages.push(...linearPath(12, 40_000).slice(messages.length));
    schedule(service, 'a12');
    await service.idle();
    expect(chunks.rows).toHaveLength(2);
    const [first, second] = chunks.rows;
    expect(second?.parentId).toBe(first?.id);
    expect(second?.firstTurn).toBe(6);
    expect(summarizer.summarize.mock.calls[1]?.[1].user).toContain('<previous_summary>');
  });
});

describe('a chunk on another branch', () => {
  it('is not used by a path that edits a message before its cut', async () => {
    const messages = linearPath(6, 40_000);
    const { service, chunks } = setup(messages);
    schedule(service, 'a6');
    await service.idle();
    expect(chunks.rows).toHaveLength(1);
    // An edit of the second person message: a branch from a1 that never reaches a5.
    const edited = [
      ...messages,
      personRecord('p2b', 'a1', 'an edited question'),
      answerRecord('a2b', 'p2b', 'an edited answer'),
    ];
    const branch = createCompactionService({
      chunks,
      messages: { listByConversation: () => edited },
      summarizer: fakeSummarizer(),
      turns: { isRunning: () => false },
      logger,
    });
    expect(branch.stateOf(CONVERSATION, 'a2b').chunks).toEqual([]);
    expect(branch.stateOf(CONVERSATION, 'a6').chunks).toHaveLength(1);
  });
});

describe('failures', () => {
  it('writes no chunk when the summary is refused twice', async () => {
    const { service, chunks, summarizer } = setup(
      linearPath(6, 40_000),
      fakeSummarizer('not json'),
    );
    schedule(service, 'a6');
    await service.idle();
    expect(chunks.rows).toHaveLength(0);
    expect(summarizer.summarize).toHaveBeenCalledTimes(2);
  });

  it('pauses after three failures in a row', async () => {
    const { service, summarizer } = setup(linearPath(6, 40_000), fakeSummarizer('not json'));
    for (let attempt = 0; attempt < 3; attempt++) {
      schedule(service, 'a6');
      await service.idle();
    }
    const calls = summarizer.summarize.mock.calls.length;
    schedule(service, 'a6');
    await service.idle();
    expect(summarizer.summarize.mock.calls.length).toBe(calls);
  });
});

describe('the scope of the answer tools', () => {
  it('searches the summaries and reads the compacted turns of the path', async () => {
    const { service } = setup(linearPath(6, 40_000));
    schedule(service, 'a6');
    await service.idle();
    const scope = service.scopeOf(service.stateOf(CONVERSATION, 'a6'));
    expect(scope.hasSummaries).toBe(true);
    expect(scope.searchSummaries('archive', 5)).toHaveLength(1);
    expect(scope.readSummary('s-missing', 1)).toBeUndefined();
    expect(scope.readTurns(['a1']).text).toContain('question 1');
  });
});
