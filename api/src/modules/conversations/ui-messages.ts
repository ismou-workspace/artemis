import {
  ARTEMIS_API_PATHS,
  ARTEMIS_METADATA_KEY,
  type ArtemisUIMessage,
  type ArtemisUIMessagePart,
  type ConversationFile,
  type MessageEntity,
  type MessageMetadata,
  type ToolName,
} from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { type AssistantPart, answerParts } from './answer-parts';
import type { AnswerRecord, PersonMessageRecord } from './message.repository';

/** What a tool ended without, when the answer ended before its result came. */
export const NO_TOOL_RESULT = 'The answer ended before this tool gave its result.';

/** A part's times, as its provider metadata carries them (see `PartTimingSchema`). */
export function timingMetadata(
  startedAt: string | null,
  endedAt: string | null,
  queuedMs?: number,
) {
  const timing = { startedAt, endedAt, ...(queuedMs !== undefined && { queuedMs }) };
  return { [ARTEMIS_METADATA_KEY]: timing };
}

type ToolAssistantPart = Extract<AssistantPart, { kind: 'tool' }>;

/** A tool's part: running (or waiting) with its input, then with its result, or failed without. */
function toolPart(part: ToolAssistantPart): ArtemisUIMessagePart {
  const base = {
    type: `tool-${part.tool as ToolName}` as const,
    toolCallId: part.id,
    input: part.input,
    providerExecuted: part.providerExecuted,
    callProviderMetadata: timingMetadata(part.startedAt, null),
  };
  // TypeScript can't match a type naming any tool against the union of every tool's part.
  const as = (state: object) => ({ ...base, ...state }) as unknown as ArtemisUIMessagePart;
  if (part.status === 'running' || part.status === 'waiting') {
    return as({ state: 'input-available' });
  }
  const resultProviderMetadata = timingMetadata(null, part.endedAt, part.queuedMs);
  if (part.result?.error === null) {
    return as({ state: 'output-available', output: part.result, resultProviderMetadata });
  }
  return as({
    state: 'output-error',
    errorText: part.result?.error ?? NO_TOOL_RESULT,
    resultProviderMetadata,
  });
}

/**
 * An answer's parts as UI message parts: its reasoning, its text followed by the pages it cites
 * (`source-url`), its tools with what came of them.
 */
export function uiPartsOf(parts: readonly AssistantPart[]): ArtemisUIMessagePart[] {
  return parts.flatMap((part): ArtemisUIMessagePart[] => {
    if (part.kind === 'steer') {
      return [
        {
          type: 'data-steer',
          data: {
            id: part.id,
            text: part.text,
            fileIds: part.fileIds,
            entities: part.entities,
            at: part.at,
          },
        },
      ];
    }
    if (part.kind === 'file') {
      return [{ type: 'data-file', data: { path: part.path, file: part.file } }];
    }
    const state = part.endedAt === null ? 'streaming' : 'done';
    const providerMetadata = timingMetadata(part.startedAt, part.endedAt);
    switch (part.kind) {
      case 'thinking':
        return [{ type: 'reasoning', text: part.text, state, providerMetadata }];
      case 'text':
        return [
          { type: 'text', text: part.text, state, providerMetadata },
          ...part.sources.map((source) => ({
            type: 'source-url' as const,
            sourceId: source.url,
            url: source.url,
            ...(source.title !== null && { title: source.title }),
          })),
        ];
      default:
        return [toolPart(part)];
    }
  });
}

/** Where a message stands in its conversation. */
interface Placement {
  /** Every version of the message, oldest first. */
  versionIds: string[];
}

function baseMetadata(
  message: PersonMessageRecord | AnswerRecord,
  { versionIds }: Placement,
): MessageMetadata {
  return {
    parentId: message.parentId,
    versionIds,
    createdAt: message.createdAt.toISOString(),
  };
}

/** What a client is told of an answer besides its parts. */
export function answerMetadata(answer: AnswerRecord, placement: Placement): MessageMetadata {
  return {
    ...baseMetadata(answer, placement),
    model: answer.model,
    status: answer.status,
    error: answer.error,
    promptTokens: answer.content.promptTokens ?? null,
    ...(answer.content.preparation && { preparation: answer.content.preparation }),
    ...(answer.content.effortChoice && { effortChoice: answer.content.effortChoice }),
  };
}

/** The content of a file of the conversation, as clients reach it. */
export function fileUrlOf(fileId: string): string {
  return fillPath(ARTEMIS_API_PATHS.fileContent, { fileId });
}

/**
 * A person's message as a UI message: its text, its files (each reached at its content's
 * address) and the entities attached with it, as they were then.
 */
export function personUIMessage(
  message: PersonMessageRecord,
  files: readonly ConversationFile[],
  entities: readonly MessageEntity[],
  placement: Placement,
): ArtemisUIMessage {
  const parts: ArtemisUIMessagePart[] = [];
  if (message.content.text) parts.push({ type: 'text', text: message.content.text });
  for (const file of files) {
    parts.push({
      type: 'file',
      mediaType: file.contentType,
      filename: file.name,
      url: fileUrlOf(file.id),
    });
  }
  for (const entity of entities) parts.push({ type: 'data-entity', data: entity });
  return {
    id: message.id,
    role: 'user',
    metadata: baseMetadata(message, placement),
    parts,
  };
}

/** An answer as a UI message: what was written of it so far, while it is. */
export function answerUIMessage(answer: AnswerRecord, placement: Placement): ArtemisUIMessage {
  return {
    id: answer.id,
    role: 'assistant',
    metadata: answerMetadata(answer, placement),
    parts: uiPartsOf(answerParts(answer.content, answer.status === 'running')),
  };
}
