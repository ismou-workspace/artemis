import {
  type ArtemisUIMessage,
  type ArtemisUIMessagePart,
  type ConversationFile,
  isToolPart,
  type MessageEntity,
  type Source,
  type SteerData,
  TOOL_NAMES,
  type ToolPart,
  type ToolResult,
  toolNameOf,
  type Wait,
} from '../index.ts';

/* What a message's parts (the AI SDK's UI message parts) say, as the chat shows them. */

type PartOf<Type extends ArtemisUIMessagePart['type']> = Extract<
  ArtemisUIMessagePart,
  { type: Type }
>;

export type ReasoningPart = PartOf<'reasoning'>;

export type FilePart = PartOf<'file'>;

/** What the assistant does on its way to its text: thinking, running tools. */
export type ActivityPart = ReasoningPart | ToolPart;

/** A stretch of an answer: its steps folded together, a text, or what the person sent meanwhile. */
export type Segment =
  | { kind: 'activity'; start: number; parts: ActivityPart[] }
  | { kind: 'text'; start: number; text: string }
  | { kind: 'steer'; start: number; data: SteerData };

/** What a tool's step shows of it: going on (waiting included), done, or failed. */
export type ToolStatus = 'running' | 'done' | 'failed';

/** What a tool gave, once it gave it. */
export function toolResultOf(part: ToolPart): ToolResult | undefined {
  return part.state === 'output-available' ? part.output : undefined;
}

/** A tool goes on until its result comes; it failed when it came with an error, or never came. */
export function toolStatusOf(part: ToolPart): ToolStatus {
  if (part.state === 'output-error') return 'failed';
  const result = toolResultOf(part);
  if (!result) return 'running';
  return result.error === null ? 'done' : 'failed';
}

/** The input a tool was given, as far as it came. */
export function toolInputOf(part: ToolPart): Readonly<Record<string, unknown>> {
  const input: unknown = part.input;
  return typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {};
}

/**
 * What a `send_message` call says, once its input came whole; `undefined` for any other part, and
 * for a call that says nothing.
 */
export function sentMessageOf(part: ToolPart): string | undefined {
  if (toolNameOf(part) !== TOOL_NAMES.sendMessage || part.state === 'input-streaming') {
    return undefined;
  }
  const { text } = toolInputOf(part);
  return typeof text === 'string' && text.trim() !== '' ? text.trim() : undefined;
}

/**
 * A text as it reads, the pages it cites after it (before its closing spaces): links that show
 * as sources.
 */
function citedText(text: string, sources: readonly string[]): string {
  if (sources.length === 0) return text;
  const body = text.trimEnd();
  const links = sources.map((url) => ` [source](<${url}>)`).join('');
  return body + links + text.slice(body.length);
}

/**
 * The answer's parts as it reads: consecutive steps together, consecutive texts together (a
 * sentence citing a page is a part of its own), each text with the pages it cites (its
 * `source-url` parts, right after it). Anything else (what it waits for) shows elsewhere.
 */
export function segmentsOf(parts: readonly ArtemisUIMessagePart[]): Segment[] {
  const segments: Segment[] = [];
  parts.forEach((part, start) => {
    const last = segments.at(-1);
    if (part.type === 'text') {
      const text = citedText(part.text, citationsAfter(parts, start));
      if (last?.kind === 'text') last.text += text;
      else segments.push({ kind: 'text', start, text });
    } else if (isToolPart(part) && sentMessageOf(part) !== undefined) {
      // A message sent while the answer goes on reads as a text of its own: a blank line ends it.
      const text = `\n\n${sentMessageOf(part)}\n\n`;
      if (last?.kind === 'text') last.text += text;
      else segments.push({ kind: 'text', start, text });
    } else if (part.type === 'reasoning' || isToolPart(part)) {
      if (last?.kind === 'activity') last.parts.push(part);
      else segments.push({ kind: 'activity', start, parts: [part] });
    } else if (part.type === 'data-steer') {
      segments.push({ kind: 'steer', start, data: part.data });
    }
  });
  return segments;
}

/** The pages the text at `index` cites: the `source-url` parts right after it. */
function citationsAfter(parts: readonly ArtemisUIMessagePart[], index: number): string[] {
  const urls: string[] = [];
  for (const part of parts.slice(index + 1)) {
    // What the person sent meanwhile may land between a text and its sources.
    if (part.type === 'data-queued') continue;
    if (part.type !== 'source-url') break;
    urls.push(part.url);
  }
  return urls;
}

/** The pages the answer found, read or cited, by address. */
export function sourcesOf(parts: readonly ArtemisUIMessagePart[]): ReadonlyMap<string, Source> {
  return new Map(
    parts.flatMap((part): (readonly [string, Source])[] => {
      if (part.type === 'source-url') {
        return [[part.url, { url: part.url, title: part.title ?? null }]];
      }
      if (!isToolPart(part)) return [];
      return (toolResultOf(part)?.sources ?? []).map((source) => [source.url, source] as const);
    }),
  );
}

/** The files the answer's tools made, by name: the last made of a name is the one it means. */
export function filesOf(
  parts: readonly ArtemisUIMessagePart[],
): ReadonlyMap<string, ConversationFile> {
  return new Map(
    parts.flatMap((part) =>
      isToolPart(part)
        ? (toolResultOf(part)?.files ?? []).map((file) => [file.name, file] as const)
        : [],
    ),
  );
}

/**
 * The files the answer's text may link to: those it made, by name, and those of the computer it
 * shared (`sandbox:`), by path, for which a copy could be kept.
 */
export function linkedFilesOf(
  parts: readonly ArtemisUIMessagePart[],
): ReadonlyMap<string, ConversationFile> {
  return new Map([
    ...filesOf(parts),
    ...parts.flatMap((part) =>
      part.type === 'data-file' && part.data.file
        ? [[part.data.path, part.data.file] as const]
        : [],
    ),
  ]);
}

/** What the answer being written waits for still (a change to confirm, a page's action). */
export function openWaitsOf(parts: readonly ArtemisUIMessagePart[]): Wait[] {
  return parts.flatMap((part) =>
    part.type === 'data-wait' && part.data.open ? [part.data.wait] : [],
  );
}

/** The changes the answer waits for the person to confirm. */
export function confirmationsOf(parts: readonly ArtemisUIMessagePart[]) {
  return openWaitsOf(parts).flatMap((wait) => (wait.kind === 'confirmation' ? [wait] : []));
}

/** What a message says in words: an answer's texts, or what the person wrote. */
export function textOf(parts: readonly ArtemisUIMessagePart[]): string {
  return parts
    .flatMap((part): string[] => {
      if (part.type === 'text') return [part.text];
      const sent = isToolPart(part) ? sentMessageOf(part) : undefined;
      return sent === undefined ? [] : [sent];
    })
    .join('\n\n')
    .trim();
}

/** The files a person attached to their message. */
export function attachedFilesOf(parts: readonly ArtemisUIMessagePart[]): FilePart[] {
  return parts.filter((part): part is FilePart => part.type === 'file');
}

/** The entities a person attached to their message, as they were then. */
export function attachedEntitiesOf(parts: readonly ArtemisUIMessagePart[]): MessageEntity[] {
  return parts.flatMap((part) => (part.type === 'data-entity' ? [part.data] : []));
}

/** Whether a message is an answer still being written. */
export function isRunning(message: ArtemisUIMessage | undefined): boolean {
  return message?.role === 'assistant' && message.metadata?.status === 'running';
}
