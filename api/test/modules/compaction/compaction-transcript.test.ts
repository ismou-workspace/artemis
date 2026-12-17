import { describe, expect, it } from 'vitest';
import type { Turn } from '../../../src/modules/compaction/compaction-policy';
import { renderTurn } from '../../../src/modules/compaction/compaction-transcript';

/** A turn as the summarizer reads it: only what the transcript writes is given. */
const turn = {
  person: {
    id: 'person-1',
    content: {
      context: '<system_context/>',
      text: 'Compare the engines.',
      attachments: [{ name: 'engines.csv' }],
    },
  },
  answer: {
    id: 'answer-1',
    content: {
      steps: [
        {
          blocks: [
            { type: 'text', text: 'Searching.' },
            { type: 'tool_use', id: 'call-1', name: 'memory', input: { command: 'view' } },
            { type: 'server_tool_use', id: 'srv-1', name: 'web_search', input: { query: 'x' } },
          ],
          results: [{ type: 'tool_result', tool_use_id: 'call-1', content: 'y'.repeat(30) }],
          outputs: { 'srv-1': { output: 'found it' } },
          steers: [{ text: 'Also costs.' }],
        },
      ],
    },
  },
} as unknown as Turn;

describe('a turn as text for the summarizer', () => {
  it('writes its context, message, attachments by name, calls with their results, and steers', () => {
    const text = renderTurn(turn, 4, 1000);

    expect(text.split('\n')).toEqual([
      '<turn n="4" id="person-1" answer="answer-1">',
      '<system_context/>',
      '<person_message>',
      '<attachment name="engines.csv"/>',
      'Compare the engines.',
      '</person_message>',
      '<answer>',
      'Searching.',
      `<tool name="memory" input="{"command":"view"}">${'y'.repeat(30)}</tool>`,
      '<tool name="web_search" input="{"query":"x"}">found it</tool>',
      '<steer>',
      'Also costs.',
      '</steer>',
      '</answer>',
      '</turn>',
    ]);
  });

  it('cuts a long result, saying how much was left out', () => {
    const text = renderTurn(turn, 1, 10);

    expect(text).toContain(`${'y'.repeat(10)}… [cut: 20 more characters]</tool>`);
  });
});
