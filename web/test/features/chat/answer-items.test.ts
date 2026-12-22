import type { ArtemisUIMessagePart } from '@ismou-workspace/artemis-contracts';
import { segmentsOf } from '@ismou-workspace/artemis-contracts/client';
import { describe, expect, it } from 'vitest';
import { answerItemsOf } from '../../../src/features/chat/answer-items';

const text = (value: string) => ({ type: 'text', text: value }) as ArtemisUIMessagePart;

const steer = (value: string) =>
  ({
    type: 'data-steer',
    data: { id: value, text: value, fileIds: [], entities: [], at: '2026-12-17T10:00:00.000Z' },
  }) as ArtemisUIMessagePart;

const step = {
  type: 'tool-web_search',
  toolCallId: 'search-1',
  input: { query: 'weather' },
  providerExecuted: true,
  state: 'output-available',
  output: { output: null, exitCode: null, sources: [], files: [], error: null },
} as unknown as ArtemisUIMessagePart;

const items = (parts: ArtemisUIMessagePart[], running: boolean) =>
  answerItemsOf(segmentsOf(parts), running).map((item) =>
    item.kind === 'steer' ? `steer:${item.text}` : item.bubble?.markdown,
  );

describe('the bubbles of an answer', () => {
  it('holds back the unfinished last paragraph of a running answer', () => {
    expect(items([text('First.\n\nSecond, still written')], true)).toEqual(['First.']);
  });

  it('shows every paragraph of a text a step follows, the last one included', () => {
    // The last text, after the step, is still being written: its paragraph waits for its blank line.
    expect(items([text('First.\n\nSecond, still written'), step, text('Then')], true)).toEqual([
      'First.',
      'Second, still written',
    ]);
  });

  it('shows every paragraph of a text a steer follows', () => {
    expect(items([text('Starting on it.'), steer('Also the garden'), text('Done')], true)).toEqual([
      'Starting on it.',
      'steer:Also the garden',
    ]);
  });

  it('shows every paragraph once the answer is over', () => {
    expect(items([text('First.\n\nLast')], false)).toEqual(['First.', 'Last']);
  });

  it('keeps a steer between the texts around it, in order', () => {
    const parts = [text('Before.'), steer('Change of plan'), step, text('After.')];
    expect(items(parts, false)).toEqual(['Before.', 'steer:Change of plan', 'After.']);
  });

  it('drops a steer with no text', () => {
    expect(items([text('Here.'), steer('   ')], false)).toEqual(['Here.']);
  });

  it('leaves out the reaction of the answer: it shows on the person’s message', () => {
    const react = {
      type: 'tool-react',
      toolCallId: 'react-1',
      state: 'input-available',
      input: { emoji: '😂' },
    } as unknown as ArtemisUIMessagePart;
    expect(items([react, text('Ha, indeed.')], false)).toEqual(['Ha, indeed.']);
    expect(items([react], false)).toEqual([]);
  });

  it('shows a message sent with send_message in a bubble of its own', () => {
    const sent = {
      type: 'tool-send_message',
      toolCallId: 'message-1',
      state: 'input-available',
      input: { text: 'Checking the weather.' },
    } as unknown as ArtemisUIMessagePart;
    expect(items([text('Let me look.'), sent, step, text('Sunny.')], false)).toEqual([
      'Let me look.',
      'Checking the weather.',
      'Sunny.',
    ]);
  });
});
