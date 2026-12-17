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

  it('says running code while code goes on, in any of its tools', () => {
    expect(currentStepLabel([tool('code_execution', true)], t)).toBe('Running code…');
    expect(currentStepLabel([tool('bash_code_execution', true)], t)).toBe('Running code…');
    expect(currentStepLabel([tool('text_editor_code_execution', true)], t)).toBe('Running code…');
  });

  it('says consulting its memory, and drawing a picture, for those tools', () => {
    expect(currentStepLabel([tool('memory', true)], t)).toBe('Consulting its memory…');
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
    expect(currentStepLabel([tool('web_search', true), tool('code_execution', true)], t)).toBe(
      'Running code…',
    );
  });

  it('is in French too', () => {
    // `fr` is typed deep-partial; the translations test proves every key is there.
    const French = fr.chat?.status as typeof t;
    expect(currentStepLabel([tool('web_search', true)], French)).toBe('Recherche sur le web…');
    expect(currentStepLabel([], French)).toBe('Travail en cours…');
  });
});
