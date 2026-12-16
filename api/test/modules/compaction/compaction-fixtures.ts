import type { ContentBlock } from '@anthropic-ai/sdk/resources/messages';
import type { ChunkRecord } from '../../../src/modules/compaction/compaction.repository';
import type {
  AnswerRecord,
  PersonMessageRecord,
} from '../../../src/modules/conversations/message.repository';
import type { AnswerStep } from '../../../src/modules/conversations/message-content';

export const CONVERSATION = 'conversation';

/** A person's message, after `parentId`; `context` is what the assistant was given with it. */
export function personRecord(
  id: string,
  parentId: string | null,
  text: string,
  context = '<system_context_abc now="2026-12-16T10:00:00.000Z"/>',
): PersonMessageRecord {
  return {
    id,
    conversationId: CONVERSATION,
    parentId,
    createdAt: new Date(0),
    visitedAt: null,
    author: 'person',
    content: { text, attachments: [], context },
  };
}

/** An answer to `parentId`, with one text step of `text`, in the given status. */
export function answerRecord(
  id: string,
  parentId: string,
  text: string,
  status: AnswerRecord['status'] = 'complete',
  steps: AnswerStep[] = [
    {
      blocks: [{ type: 'text', text, citations: null } as ContentBlock],
      results: [],
      outputs: {},
      times: [],
    },
  ],
): AnswerRecord {
  return {
    id,
    conversationId: CONVERSATION,
    parentId,
    createdAt: new Date(0),
    visitedAt: null,
    author: 'assistant',
    model: 'glm-5.3-flash',
    status,
    error: null,
    content: { steps },
  };
}

/** A conversation of `count` complete turns of `size` characters each, as one path. */
export function linearPath(count: number, size: number) {
  const records: (PersonMessageRecord | AnswerRecord)[] = [];
  let parent: string | null = null;
  for (let turn = 1; turn <= count; turn++) {
    const person = personRecord(`p${turn}`, parent, `question ${turn} `.padEnd(size, 'q'));
    const answer = answerRecord(`a${turn}`, person.id, `answer ${turn} `.padEnd(size, 'a'));
    records.push(person, answer);
    parent = answer.id;
  }
  return records;
}

export function chunkOf(
  overrides: Partial<ChunkRecord> & Pick<ChunkRecord, 'shortId' | 'endMessageId'>,
): ChunkRecord {
  return {
    id: `chunk-${overrides.shortId}`,
    conversationId: CONVERSATION,
    parentId: null,
    firstTurn: 1,
    lastTurn: 1,
    small: 'A short summary.',
    detailed: '## Intent and context\nDetailed text.',
    keywords: [],
    ledger: [],
    model: 'glm-5.3-flash',
    inputTokens: 0,
    outputTokens: 0,
    createdAt: new Date(0),
    ...overrides,
  };
}
