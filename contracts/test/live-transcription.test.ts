import { afterEach, describe, expect, it, vi } from 'vitest';
import { openLiveTranscription } from '../src/client/live-transcription.ts';

/** OpenAI's side of the socket: what it was sent, and what it says. */
class FakeSocket {
  static last: FakeSocket | undefined;
  sent: { type: string; audio?: string }[] = [];
  closed = false;
  onmessage?: (message: { data: string }) => void;
  onerror?: () => void;
  onclose?: () => void;
  url: string;
  protocols: string[];

  constructor(url: string, protocols: string[]) {
    this.url = url;
    this.protocols = protocols;
    FakeSocket.last = this;
  }

  send(data: string) {
    this.sent.push(JSON.parse(data));
  }

  close() {
    this.closed = true;
  }

  say(event: object) {
    this.onmessage?.({ data: JSON.stringify(event) });
  }
}

const delta = (text: string) => ({
  type: 'conversation.item.input_audio_transcription.delta',
  item_id: 'item-1',
  delta: text,
});

async function open() {
  vi.stubGlobal('WebSocket', FakeSocket);
  const onText = vi.fn();
  const onError = vi.fn();
  const live = openLiveTranscription(async () => 'ek_1', { onText, onError });
  await Promise.resolve();
  const socket = FakeSocket.last as FakeSocket;
  return { live, socket, onText, onError };
}

afterEach(() => vi.unstubAllGlobals());

describe('a live transcription', () => {
  it('keeps the audio until the session opens, then gives the text heard so far', async () => {
    const { live, socket, onText } = await open();
    expect(socket.url).toContain('intent=transcription');
    expect(socket.protocols).toContain('openai-insecure-api-key.ek_1');

    // A quarter of a second at twice the rate sent: two whole chunks, and a rest.
    live.append(new Float32Array(12_000), 48_000);
    expect(socket.sent).toEqual([]);
    socket.say({ type: 'session.created' });
    expect(socket.sent.map((event) => event.type)).toEqual([
      'input_audio_buffer.append',
      'input_audio_buffer.append',
    ]);

    socket.say(delta('Hello'));
    socket.say(delta(' there'));
    expect(onText).toHaveBeenLastCalledWith('Hello there');

    const finished = live.finish();
    expect(socket.sent.at(-1)?.type).toBe('input_audio_buffer.commit');
    socket.say({
      type: 'conversation.item.input_audio_transcription.completed',
      item_id: 'item-1',
      transcript: 'Hello there.',
    });
    expect(await finished).toBe('Hello there.');
    expect(socket.closed).toBe(true);
  });

  it('says when it fails, and not once cancelled', async () => {
    const failing = await open();
    failing.socket.say({ type: 'error', error: { message: 'No credit left.' } });
    expect(failing.onError).toHaveBeenCalledWith(new Error('No credit left.'));

    const cancelled = await open();
    cancelled.live.cancel();
    cancelled.socket.onclose?.();
    expect(cancelled.onError).not.toHaveBeenCalled();
  });
});
