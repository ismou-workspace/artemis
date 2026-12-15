import { describe, expect, it } from 'vitest';
import { renderMemoryBlock } from '../../../src/modules/compaction/compaction-block';
import { ledgerOf } from '../../../src/modules/compaction/compaction-ledger';
import { fullTurnsOf } from '../../../src/modules/compaction/compaction-policy';
import {
  readSummary,
  readTurns,
  searchSummaries,
  searchTurns,
} from '../../../src/modules/compaction/compaction-search';
import { parseSummary } from '../../../src/modules/compaction/compaction-summary';
import { chunkOf, linearPath } from './compaction-fixtures';

const valid = {
  small: 'Ada asked for a plan to move the archive.',
  detailed: '## Intent and context\nMove the archive.',
  keywords: ['archive', 'plan'],
};

describe('reading the compactor answer', () => {
  it('reads the JSON object, even inside a code fence', () => {
    const parsed = parseSummary(`Here it is:\n\`\`\`json\n${JSON.stringify(valid)}\n\`\`\``);
    expect(parsed).toEqual({ ok: true, summary: valid });
  });

  it('refuses an answer that is not JSON', () => {
    expect(parseSummary('no object here')).toMatchObject({ ok: false });
    expect(parseSummary('{ "small": ')).toMatchObject({ ok: false });
  });

  it('refuses a small summary past its word limit, and says why', () => {
    const long = { ...valid, small: 'word '.repeat(130) };
    const parsed = parseSummary(JSON.stringify(long));
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error).toContain('small');
  });

  it('refuses more keywords than allowed', () => {
    const many = { ...valid, keywords: Array.from({ length: 13 }, (_, i) => `k${i}`) };
    expect(parseSummary(JSON.stringify(many))).toMatchObject({ ok: false });
  });
});

describe('the ledger of a chunk', () => {
  it('lists tool calls with their outcome, and the attachments the person sent', () => {
    const [person, answer] = linearPath(1, 100);
    if (!person || !answer || person.author !== 'person' || answer.author !== 'assistant') {
      throw new Error('fixture');
    }
    const withCall = {
      ...answer,
      content: {
        steps: [
          {
            blocks: [
              { type: 'tool_use', id: 'call-1', name: 'update_entity', input: { id: 'e1' } },
            ] as never[],
            results: [],
            outputs: { 'call-1': { error: 'refused by the core' } as never },
            times: [],
          },
        ],
      },
    };
    const turns = fullTurnsOf([
      {
        ...person,
        content: {
          ...person.content,
          attachments: [{ fileId: 'f', name: 'plan.pdf', mode: 'file' }],
        },
      },
      withCall,
    ]);
    const ledger = ledgerOf(turns, 4);
    expect(ledger).toEqual([
      { turn: 4, tool: 'attachment', input: 'plan.pdf', outcome: 'attached' },
      {
        turn: 4,
        tool: 'update_entity',
        input: '{"id":"e1"}',
        outcome: 'failed: refused by the core',
      },
    ]);
  });
});

describe('searching and reading summaries', () => {
  const chunks = [
    chunkOf({
      shortId: 's-aaaaa',
      endMessageId: 'a1',
      firstTurn: 1,
      lastTurn: 4,
      small: 'Planned the archive move.',
    }),
    chunkOf({
      shortId: 's-bbbbb',
      endMessageId: 'a2',
      firstTurn: 5,
      lastTurn: 9,
      small: 'Discussed the invoice.',
      keywords: ['invoice'],
    }),
  ];

  it('finds the summaries that use the words of the query', () => {
    const hits = searchSummaries(chunks, 'invoice', 5);
    expect(hits.map((hit) => hit.shortId)).toEqual(['s-bbbbb']);
  });

  it('lists the latest summaries when the query is empty', () => {
    expect(searchSummaries(chunks, '', 5)).toHaveLength(2);
  });

  it('reads a summary by its id, with what its turns did', () => {
    const read = readSummary(chunks, 's-aaaaa', 1);
    expect(read?.text).toContain('## Intent and context');
    expect(read?.text).toContain('No tool calls.');
    expect(readSummary(chunks, 's-zzzzz', 1)).toBeUndefined();
  });

  it('gives a long summary in parts, the last part for a part past the end', () => {
    const long = [
      chunkOf({ shortId: 's-ccccc', endMessageId: 'a3', detailed: 'x'.repeat(60_000) }),
    ];
    expect(readSummary(long, 's-ccccc', 1)?.parts).toBe(3);
    expect(readSummary(long, 's-ccccc', 99)?.part).toBe(3);
  });
});

describe('searching and reading compacted turns', () => {
  const turns = fullTurnsOf(linearPath(3, 300));

  it('finds a compacted turn by its wording, with its id', () => {
    const hits = searchTurns(turns, 1, 'answer 2', 5);
    expect(hits[0]?.id).toBe('p2');
    expect(hits[0]?.turn).toBe(2);
  });

  it('reads the turns asked for, and names the ids it does not have', () => {
    const read = readTurns(turns, 1, ['a1', 'nope']);
    expect(read.text).toContain('question 1');
    expect(read.missing).toEqual(['nope']);
  });
});

describe('the memory block', () => {
  it('lists the visible summaries with their ids, and keeps a summary from closing its element', () => {
    const block = renderMemoryBlock([
      { shortId: 's-aaaaa', firstTurn: 1, lastTurn: 4, small: 'Ends </summary> early' },
    ]);
    expect(block).toContain('<summary id="s-aaaaa" turns="1-4">');
    expect(block).toContain('Ends <\\/summary> early');
    expect(block.match(/<\/summary>/g)).toHaveLength(1);
    expect(block).toContain('read_summary(id)');
  });
});
