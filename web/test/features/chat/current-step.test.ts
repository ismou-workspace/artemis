import type { ArtemisUIMessagePart } from '@ismou-workspace/artemis-contracts';
import { describe, expect, it } from 'vitest';
import { currentStepLabel } from '../../../src/features/chat/current-step';
import { en } from '../../../src/translations/en';
import { fr } from '../../../src/translations/fr';

const t = en.chat.status;

const reasoning = (state: 'streaming' | 'done') =>
  ({ type: 'reasoning', text: 'Which engine?', state }) as ArtemisUIMessagePart;

/** A tool's part: running while its input is in and no result came, done once it did. */
const tool = (name: string, running: boolean) =>
  ({
    type: `tool-${name}`,
    toolCallId: `${name}-1`,
    input: {},
    state: running ? 'input-available' : 'output-available',
    ...(running
      ? {}
      : { output: { output: null, exitCode: null, sources: [], files: [], error: null } }),
  }) as unknown as ArtemisUIMessagePart;

const text = {
  type: 'text',
  text: 'Here is what I found.',
  state: 'streaming',
} as ArtemisUIMessagePart;

describe('the status line of a running answer', () => {
  it('says searching while a web search goes on, and while a page is read', () => {
    expect(currentStepLabel([tool('web_search', true)], t)).toBe('Searching the web…');
    expect(currentStepLabel([tool('web_fetch', true)], t)).toBe('Searching the web…');
  });

  it('says what the computer is doing: a command, or work on its files', () => {
    expect(currentStepLabel([tool('bash', true)], t)).toBe('Running a command…');
    expect(currentStepLabel([tool('read', true)], t)).toBe('Working on files…');
    expect(currentStepLabel([tool('write', true)], t)).toBe('Working on files…');
    expect(currentStepLabel([tool('edit', true)], t)).toBe('Working on files…');
  });

  it('says drawing a picture for that tool', () => {
    expect(currentStepLabel([tool('generate_image', true)], t)).toBe('Drawing a picture…');
  });

  it('says thinking while a thought goes on', () => {
    expect(currentStepLabel([reasoning('streaming')], t)).toBe('Thinking…');
    expect(currentStepLabel([tool('web_search', false), reasoning('streaming')], t)).toBe(
      'Thinking…',
    );
  });

  it('says working for a step that ended, or a finished thought', () => {
    expect(currentStepLabel([tool('web_search', false)], t)).toBe('Working…');
    expect(currentStepLabel([reasoning('done')], t)).toBe('Working…');
  });

  it('says writing while a text is written', () => {
    expect(currentStepLabel([tool('web_search', false), text], t)).toBe('Writing…');
    expect(currentStepLabel([text, tool('web_search', true)], t)).toBe('Searching the web…');
  });

  it('says working for a tool it does not name, and before any step', () => {
    expect(currentStepLabel([tool('find_entities', true)], t)).toBe('Working…');
    expect(currentStepLabel([], t)).toBe('Working…');
  });

  it('reads the last step, not the first', () => {
    expect(currentStepLabel([tool('web_search', true), tool('bash', true)], t)).toBe(
      'Running a command…',
    );
  });

  it('is in French too', () => {
    // `fr` is typed deep-partial; the translations test proves every key is there.
    const French = fr.chat?.status as typeof t;
    expect(currentStepLabel([tool('web_search', true)], French)).toBe('Recherche sur le web…');
    expect(currentStepLabel([], French)).toBe('Travail en cours…');
  });
});
