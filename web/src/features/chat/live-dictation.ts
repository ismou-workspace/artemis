import {
  createTranscriptionSession,
  type LiveTranscription,
  openLiveTranscription,
} from '@ismou-workspace/artemis-contracts/client';
import type { ChatComposerListeningHandlers } from '@ismou-workspace/ui';

/** Hands the microphone's samples over, a tenth of a second or so at a time. */
const CAPTURE_WORKLET = `
registerProcessor('capture', class extends AudioWorkletProcessor {
  constructor() {
    super();
    this.samples = new Float32Array(2048);
    this.length = 0;
  }
  process([input]) {
    const channel = input[0];
    if (!channel) return true;
    this.samples.set(channel, this.length);
    this.length += channel.length;
    if (this.length + channel.length > this.samples.length) {
      this.port.postMessage(this.samples.slice(0, this.length));
      this.length = 0;
    }
    return true;
  }
});
`;

/** The microphone's samples, to the transcription; what stops it is returned. */
function capture(
  microphone: MediaStream,
  live: LiveTranscription,
  onError: (error: unknown) => void,
) {
  const context = new AudioContext();
  const url = URL.createObjectURL(new Blob([CAPTURE_WORKLET], { type: 'text/javascript' }));
  let stopped = false;
  context.audioWorklet
    .addModule(url)
    .then(() => {
      if (stopped) return;
      const node = new AudioWorkletNode(context, 'capture', { numberOfOutputs: 0 });
      node.port.onmessage = ({ data }: MessageEvent<Float32Array>) =>
        live.append(data, context.sampleRate);
      context.createMediaStreamSource(microphone).connect(node);
      void context.resume();
    })
    .catch((error: unknown) => {
      if (!stopped) onError(error);
    })
    .finally(() => URL.revokeObjectURL(url));
  return () => {
    if (stopped) return;
    stopped = true;
    void context.close();
  };
}

/** Dictation written as it is spoken: the composer's `listen`, heard by OpenAI. */
export function listen(
  microphone: MediaStream,
  { onText, onError }: ChatComposerListeningHandlers,
) {
  const live = openLiveTranscription(async () => (await createTranscriptionSession()).secret, {
    onText,
    onError: (error) => {
      stop();
      onError(error);
    },
  });
  const stop = capture(microphone, live, (error) => {
    live.cancel();
    onError(error);
  });
  return {
    finish: () => {
      stop();
      return live.finish();
    },
    cancel: () => {
      stop();
      live.cancel();
    },
  };
}
