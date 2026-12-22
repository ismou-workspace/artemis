/*
 * A transcription written as the person speaks, straight from the client to OpenAI's realtime API,
 * opened with a short-lived secret Artemis's server gives (its key stays there). The client feeds
 * it the microphone's samples; it sends them as the 24 kHz PCM the API takes, and gives back
 * everything heard so far.
 */

/** The rate of the audio sent (mono, 16-bit PCM). */
export const LIVE_TRANSCRIPTION_RATE = 24_000;

const URL = 'wss://api.openai.com/v1/realtime?intent=transcription';

/** A tenth of a second of audio per message. */
const CHUNK_SAMPLES = LIVE_TRANSCRIPTION_RATE / 10;

/** The API commits no less than this. */
const MIN_COMMIT_SAMPLES = LIVE_TRANSCRIPTION_RATE / 10;

/** How long the last words are awaited before what was heard is kept as it is. */
const FINISH_TIMEOUT_MS = 8_000;

export interface LiveTranscriptionHandlers {
  /** Everything heard so far, the whole of it each time. */
  onText: (text: string) => void;
  /** The transcription failed: nothing more is heard. */
  onError: (error: Error) => void;
}

export interface LiveTranscription {
  /** The microphone's samples (mono, from -1 to 1), at their own rate. */
  append(samples: Float32Array, sampleRate: number): void;
  /** No more audio: the whole text, once the last words are written. */
  finish(): Promise<string>;
  /** Closes it, its text forgotten. */
  cancel(): void;
}

interface ServerEvent {
  type?: string;
  item_id?: string;
  delta?: string;
  transcript?: string;
  error?: { message?: string };
}

/** Linear resampling: speech loses nothing that matters to its transcription. */
function resample(samples: Float32Array, from: number): Float32Array {
  if (from === LIVE_TRANSCRIPTION_RATE) return samples;
  const ratio = from / LIVE_TRANSCRIPTION_RATE;
  const output = new Float32Array(Math.floor(samples.length / ratio));
  for (let index = 0; index < output.length; index++) {
    const at = index * ratio;
    const before = Math.floor(at);
    const first = samples[before] ?? 0;
    const second = samples[before + 1] ?? first;
    output[index] = first + (second - first) * (at - before);
  }
  return output;
}

/** Samples as the API takes them: little-endian 16-bit PCM, in base64. */
function encode(samples: Float32Array): string {
  const bytes = new DataView(new ArrayBuffer(samples.length * 2));
  for (let index = 0; index < samples.length; index++) {
    const sample = Math.max(-1, Math.min(1, samples[index] ?? 0));
    bytes.setInt16(index * 2, sample * 0x7fff, true);
  }
  let binary = '';
  for (const byte of new Uint8Array(bytes.buffer)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/**
 * Opens a live transcription. Audio may be given at once: it is kept until the connection is open,
 * so no word is lost while the secret is fetched.
 */
export function openLiveTranscription(
  secret: () => Promise<string>,
  { onText, onError }: LiveTranscriptionHandlers,
): LiveTranscription {
  let socket: WebSocket | undefined;
  let ready = false;
  let closed = false;
  // Audio not sent yet: whole chunks to send, and the samples short of one.
  const queue: string[] = [];
  let pending: number[] = [];
  let sampled = 0;
  // Each turn's text, in the order the turns began.
  const items = new Map<string, string>();
  let finished: ((text: string) => void) | undefined;
  let failed: Error | undefined;

  const text = () =>
    [...items.values()]
      .map((item) => item.trim())
      .filter(Boolean)
      .join(' ');

  const close = () => {
    closed = true;
    queue.length = 0;
    pending = [];
    socket?.close();
  };

  const settle = () => {
    finished?.(text());
    finished = undefined;
    close();
  };

  const fail = (message: string) => {
    if (closed) return;
    // Asked to finish, what was heard is the result.
    if (finished) return settle();
    failed = new Error(message);
    close();
    onError(failed);
  };

  const send = (event: object) => socket?.send(JSON.stringify(event));

  const flush = () => {
    if (!ready || closed) return;
    for (const audio of queue.splice(0)) send({ type: 'input_audio_buffer.append', audio });
  };

  const chunk = (count: number) => {
    if (count === 0) return;
    queue.push(encode(Float32Array.from(pending.slice(0, count))));
    pending = pending.slice(count);
  };

  const commit = () => {
    chunk(pending.length);
    flush();
    if (sampled < MIN_COMMIT_SAMPLES) return settle();
    send({ type: 'input_audio_buffer.commit' });
  };

  const receive = (event: ServerEvent) => {
    const id = event.item_id ?? '';
    switch (event.type) {
      case 'session.created':
        ready = true;
        flush();
        if (finished) commit();
        break;
      case 'conversation.item.input_audio_transcription.delta':
        items.set(id, `${items.get(id) ?? ''}${event.delta ?? ''}`);
        onText(text());
        break;
      case 'conversation.item.input_audio_transcription.completed':
        items.set(id, event.transcript ?? items.get(id) ?? '');
        onText(text());
        if (finished) settle();
        break;
      case 'conversation.item.input_audio_transcription.failed':
      case 'error':
        fail(event.error?.message ?? 'The transcription failed.');
        break;
    }
  };

  secret().then(
    (value) => {
      if (closed) return;
      // A browser gives a WebSocket no header: the secret goes as a subprotocol.
      socket = new WebSocket(URL, ['realtime', `openai-insecure-api-key.${value}`]);
      socket.onmessage = (message) => receive(JSON.parse(String(message.data)) as ServerEvent);
      socket.onerror = () => fail('The transcription could not be reached.');
      socket.onclose = () => fail('The transcription was interrupted.');
    },
    (error: unknown) => fail(error instanceof Error ? error.message : String(error)),
  );

  return {
    append(samples, sampleRate) {
      if (closed || finished) return;
      const resampled = resample(samples, sampleRate);
      sampled += resampled.length;
      for (const sample of resampled) pending.push(sample);
      while (pending.length >= CHUNK_SAMPLES) chunk(CHUNK_SAMPLES);
      flush();
    },

    finish() {
      if (failed) return Promise.reject(failed);
      if (closed) return Promise.resolve(text());
      return new Promise<string>((resolve) => {
        const timer = setTimeout(settle, FINISH_TIMEOUT_MS);
        finished = (result) => {
          clearTimeout(timer);
          resolve(result);
        };
        if (ready) commit();
      });
    },

    cancel() {
      finished = undefined;
      close();
    },
  };
}
