import type {
  ArtemisUIMessageChunk,
  MessageMetadata,
  ToolName,
  Wait,
} from '@ismou-workspace/artemis-contracts';
import { entityOf } from '../conversations/answer-parts';
import { NO_TOOL_RESULT, timingMetadata } from '../conversations/ui-messages';
import type { TurnEvent } from './turn-registry';

/** What was sent of one part of the answer, so each chunk tells only what is new. */
interface SentPart {
  kind: 'thinking' | 'text' | 'tool' | 'steer' | 'file';
  /** The id of a text or reasoning part's chunks. */
  id: string;
  /** How much of its text went. */
  sent: number;
  ended: boolean;
  /** A tool's input and output, as last sent (JSON). */
  input?: string;
  output?: string;
}

/**
 * Tells an answer's events as the AI SDK's UI message chunks: `start` with the answer's id and
 * metadata, then its parts (each text and reasoning started, grown and ended, each tool's input
 * then its output), its waits (`data-wait`), the title (`data-title`, transient), and `finish`
 * with how it ended. One writer per stream: each stream tells the answer from its start.
 */
export function createUIChunkWriter(messageId: string, metadata: MessageMetadata) {
  const parts = new Map<number, SentPart>();
  const waits = new Map<string, Wait>();
  let started = false;

  const endOpen = (): ArtemisUIMessageChunk[] =>
    [...parts.values()].flatMap((sent): ArtemisUIMessageChunk[] => {
      if (sent.kind === 'tool' || sent.ended) return [];
      sent.ended = true;
      return [{ type: sent.kind === 'text' ? 'text-end' : 'reasoning-end', id: sent.id }];
    });

  function partChunks(index: number, part: TurnEvent & { type: 'part' }): ArtemisUIMessageChunk[] {
    const { part: current } = part;
    if (current.kind === 'steer') {
      // A steer is told once, where it joined the answer: it is never grown.
      if (parts.has(index)) return [];
      parts.set(index, { kind: 'steer', id: '', sent: 0, ended: true });
      return [
        {
          type: 'data-steer',
          data: {
            id: current.id,
            text: current.text,
            fileIds: current.fileIds,
            entities: current.entities,
            at: current.at,
          },
        },
      ];
    }
    if (current.kind === 'file') {
      if (parts.has(index)) return [];
      parts.set(index, { kind: 'file', id: '', sent: 0, ended: true });
      return [{ type: 'data-file', data: { path: current.path, file: current.file } }];
    }
    const chunks: ArtemisUIMessageChunk[] = [];
    let sent = parts.get(index);
    if (current.kind === 'tool') {
      const tool = {
        toolCallId: current.id,
        providerExecuted: current.providerExecuted,
      };
      if (!sent) {
        sent = { kind: 'tool', id: current.id, sent: 0, ended: false };
        parts.set(index, sent);
        chunks.push({
          type: 'tool-input-start',
          ...tool,
          toolName: current.tool as ToolName,
          providerMetadata: timingMetadata(current.startedAt, null),
        });
      }
      const input = JSON.stringify(current.input);
      if (input !== sent.input && Object.keys(current.input).length > 0) {
        sent.input = input;
        chunks.push({
          type: 'tool-input-available',
          ...tool,
          toolName: current.tool as ToolName,
          input: current.input,
          providerMetadata: timingMetadata(current.startedAt, null),
        });
      }
      if (current.status === 'done' || current.status === 'failed') {
        const providerMetadata = timingMetadata(null, current.endedAt, current.queuedMs);
        const output = JSON.stringify(current.result);
        if (output !== sent.output) {
          sent.output = output;
          chunks.push(
            current.status === 'failed'
              ? {
                  type: 'tool-output-error',
                  ...tool,
                  errorText: current.result?.error ?? NO_TOOL_RESULT,
                  providerMetadata,
                }
              : current.result
                ? {
                    type: 'tool-output-available',
                    ...tool,
                    output: current.result,
                    providerMetadata,
                  }
                : {
                    type: 'tool-output-error',
                    ...tool,
                    errorText: NO_TOOL_RESULT,
                    providerMetadata,
                  },
          );
        }
      }
      return chunks;
    }

    const kind = current.kind;
    if (!sent) {
      sent = { kind, id: `${messageId}-${index}`, sent: 0, ended: false };
      parts.set(index, sent);
      chunks.push({
        type: kind === 'text' ? 'text-start' : 'reasoning-start',
        id: sent.id,
        providerMetadata: timingMetadata(current.startedAt, null),
      });
    }
    if (current.text.length > sent.sent) {
      chunks.push({
        type: kind === 'text' ? 'text-delta' : 'reasoning-delta',
        id: sent.id,
        delta: current.text.slice(sent.sent),
      });
      sent.sent = current.text.length;
    }
    if (current.endedAt !== null && !sent.ended) {
      sent.ended = true;
      chunks.push({
        type: kind === 'text' ? 'text-end' : 'reasoning-end',
        id: sent.id,
        providerMetadata: timingMetadata(current.startedAt, current.endedAt),
      });
      if (current.kind === 'text') {
        for (const source of current.sources) {
          chunks.push({
            type: 'source-url',
            sourceId: source.url,
            url: source.url,
            ...(source.title !== null && { title: source.title }),
          });
        }
      }
    }
    return chunks;
  }

  /** The answer's start, told once: before anything else. */
  const start = (): ArtemisUIMessageChunk[] => {
    if (started) return [];
    started = true;
    return [{ type: 'start', messageId, messageMetadata: metadata }];
  };

  return {
    start,

    /** The chunks telling `event`, after what was told before. */
    write(event: TurnEvent): ArtemisUIMessageChunk[] {
      const chunks = start();
      switch (event.type) {
        case 'part':
          chunks.push(...partChunks(event.index, event));
          break;
        case 'delta': {
          const sent = parts.get(event.index);
          if (sent && (sent.kind === 'text' || sent.kind === 'thinking')) {
            sent.sent += event.text.length;
            chunks.push({
              type: sent.kind === 'text' ? 'text-delta' : 'reasoning-delta',
              id: sent.id,
              delta: event.text,
            });
          }
          break;
        }
        case 'queued': {
          const { steer } = event;
          const id = steer.id ?? steer.at;
          chunks.push({
            type: 'data-queued',
            id,
            data: {
              id,
              text: steer.text,
              fileIds: steer.fileIds,
              entities: steer.entities.map(entityOf),
              at: steer.at,
            },
          });
          break;
        }
        case 'preparation':
          chunks.push({
            type: 'message-metadata',
            messageMetadata: { ...metadata, preparation: event.preparation },
          });
          break;
        case 'effort':
          chunks.push({
            type: 'message-metadata',
            messageMetadata: { ...metadata, effortChoice: event.choice },
          });
          break;
        case 'title':
          chunks.push({ type: 'data-title', data: { title: event.title }, transient: true });
          break;
        case 'waiting':
          waits.set(event.wait.id, event.wait);
          chunks.push({
            type: 'data-wait',
            id: event.wait.id,
            data: { wait: event.wait, open: true },
          });
          break;
        case 'waited': {
          const wait = waits.get(event.waitId);
          if (wait) {
            chunks.push({ type: 'data-wait', id: wait.id, data: { wait, open: false } });
          }
          break;
        }
        case 'end':
          chunks.push(...endOpen(), {
            type: 'finish',
            messageMetadata: {
              ...metadata,
              status: event.status,
              error: event.error,
              promptTokens: event.promptTokens,
            },
          });
          break;
      }
      return chunks;
    },
  };
}
