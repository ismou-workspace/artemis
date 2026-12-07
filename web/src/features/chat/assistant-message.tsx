import type {
  AssistantMessage,
  AssistantPart,
  ConversationFile,
  Source,
} from '@ismou-workspace/artemis-contracts';
import {
  AttachmentChip,
  Caption,
  ChatMessage,
  ChatMessageAction,
  ChatMessageActions,
  ErrorAlert,
  Inline,
  useCopy,
} from '@ismou-workspace/ui';
import { ArrowClockwiseIcon, CheckIcon, CopyIcon } from '@phosphor-icons/react';
import type * as React from 'react';
import { useMemo } from 'react';
import { fileContentUrl } from '../../api/files.api';
import { useMessages } from '../../translations';
import { type ActivityPart, AnswerActivity } from './answer-activity';
import { AnswerMarkdown } from './answer-markdown';
import { ChangeConfirmation } from './change-confirmation';
import { MessageVersions } from './message-versions';

/** A stretch of an answer: its steps folded together, or a text. */
export type Segment =
  | { kind: 'activity'; start: number; parts: ActivityPart[] }
  | { kind: 'text'; start: number; text: string };

type TextPart = Extract<AssistantPart, { kind: 'text' }>;

/**
 * A text part as it reads, the pages it cites after it (before its closing spaces): links that
 * show as sources.
 */
function citedText({ text, sources }: TextPart): string {
  if (sources.length === 0) return text;
  const body = text.trimEnd();
  const links = sources.map((source) => ` [source](<${source.url}>)`).join('');
  return body + links + text.slice(body.length);
}

/**
 * The answer's parts as it reads: consecutive steps together, consecutive texts together (a
 * sentence citing a page is a part of its own).
 */
export function segmentsOf(parts: readonly AssistantPart[]): Segment[] {
  const segments: Segment[] = [];
  parts.forEach((part, start) => {
    const last = segments.at(-1);
    if (part.kind === 'text') {
      if (last?.kind === 'text') last.text += citedText(part);
      else segments.push({ kind: 'text', start, text: citedText(part) });
    } else if (last?.kind === 'activity') last.parts.push(part);
    else segments.push({ kind: 'activity', start, parts: [part] });
  });
  return segments;
}

/** The pages the answer found, read or cited, by address. */
export function sourcesOf(parts: readonly AssistantPart[]): ReadonlyMap<string, Source> {
  return new Map(
    parts.flatMap((part) => {
      const sources =
        part.kind === 'text' ? part.sources : part.kind === 'tool' ? part.result?.sources : [];
      return (sources ?? []).map((source) => [source.url, source] as const);
    }),
  );
}

/** The files the answer's tools made, by name: the last made of a name is the one it means. */
export function filesOf(parts: readonly AssistantPart[]): ReadonlyMap<string, ConversationFile> {
  return new Map(
    parts.flatMap((part) =>
      part.kind === 'tool' && part.result
        ? part.result.files.map((file) => [file.name, file] as const)
        : [],
    ),
  );
}

/** The changes the answer waits for the person to confirm. */
export function confirmationsOf(parts: readonly AssistantPart[]) {
  return parts.flatMap((part) =>
    part.kind === 'tool' && part.status === 'waiting' && part.wait?.kind === 'confirmation'
      ? [part.wait]
      : [],
  );
}

/** What an answer said to the person: its texts. */
export function answerText(parts: readonly AssistantPart[]): string {
  return parts
    .flatMap((part) => (part.kind === 'text' ? [part.text] : []))
    .join('\n\n')
    .trim();
}

export interface AssistantMessageViewProps {
  /** The conversation it is in: the changes it asks to confirm are answered there. */
  conversationId: string;
  message: AssistantMessage;
  /** The parts to show: the message's, or those of the answer being written. */
  parts: readonly AssistantPart[];
  /** The last message of the conversation: its actions stay in view. */
  latest: boolean;
  /** Opened from the search: marked for a moment. */
  focused?: boolean;
  /** An answer is being written in the conversation: nothing may change meanwhile. */
  busy: boolean;
  /** Beside the answer: the mascot on the latest one, `null` on the others (their gutter kept). */
  avatar?: React.ReactNode;
  onRetry: () => void;
  onSelectVersion: (messageId: string) => void;
}

/** An answer of the assistant: its steps, its texts and visuals, and what can be done with it. */
export function AssistantMessageView({
  conversationId,
  message,
  parts,
  latest,
  focused = false,
  busy,
  avatar,
  onRetry,
  onSelectVersion,
}: AssistantMessageViewProps) {
  const t = useMessages().chat;
  const { copied, copy } = useCopy();
  const running = message.status === 'running';
  const segments = useMemo(() => segmentsOf(parts), [parts]);
  const sources = useMemo(() => sourcesOf(parts), [parts]);
  const files = useMemo(() => filesOf(parts), [parts]);
  const text = answerText(parts);
  const confirmations = running ? confirmationsOf(parts) : [];

  const footer: React.ReactNode = !running && (
    <ChatMessageActions revealOnHover={!latest}>
      {text && (
        <ChatMessageAction label={copied ? t.copied : t.copy} onClick={() => copy(text)}>
          {copied ? <CheckIcon /> : <CopyIcon />}
        </ChatMessageAction>
      )}
      <ChatMessageAction label={t.retry} disabled={busy} onClick={onRetry}>
        <ArrowClockwiseIcon />
      </ChatMessageAction>
      <MessageVersions message={message} disabled={busy} onSelect={onSelectVersion} />
    </ChatMessageActions>
  );

  return (
    <ChatMessage
      author="assistant"
      avatar={avatar}
      footer={footer}
      data-message-id={message.id}
      highlighted={focused}
    >
      {segments.length === 0 && running && (
        <AnswerActivity parts={[]} active startedAt={message.createdAt} />
      )}
      {segments.map((segment, index) => {
        const last = index === segments.length - 1;
        return segment.kind === 'activity' ? (
          <AnswerActivity
            key={segment.start}
            parts={segment.parts}
            active={running && last}
            startedAt={index === 0 ? message.createdAt : undefined}
          />
        ) : (
          <AnswerMarkdown
            key={segment.start}
            text={segment.text}
            sources={sources}
            files={files}
            streaming={running && last}
          />
        );
      })}
      {confirmations.map((wait) => (
        <ChangeConfirmation key={wait.id} conversationId={conversationId} wait={wait} />
      ))}
      {files.size > 0 && (
        <Inline gap="xs" wrap>
          {[...files.values()].map((file) => (
            <AttachmentChip
              key={file.id}
              name={file.name}
              contentType={file.contentType}
              href={fileContentUrl(file.id)}
            />
          ))}
        </Inline>
      )}
      {message.status === 'stopped' && <Caption>{t.stopped}</Caption>}
      {message.status === 'failed' && (
        <ErrorAlert title={t.answerFailed} error={new Error(message.error ?? t.unknownError)} />
      )}
    </ChatMessage>
  );
}
