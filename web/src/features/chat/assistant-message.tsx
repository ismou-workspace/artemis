import type { AssistantMessage, AssistantPart, Source } from '@ismou-workspace/artemis-contracts';
import {
  Caption,
  ChatMessage,
  ChatMessageAction,
  ChatMessageActions,
  ErrorAlert,
  useCopy,
} from '@ismou-workspace/ui';
import { ArrowClockwiseIcon, CheckIcon, CopyIcon } from '@phosphor-icons/react';
import type * as React from 'react';
import { useMemo } from 'react';
import { useMessages } from '../../translations';
import { type ActivityPart, AnswerActivity } from './answer-activity';
import { AnswerMarkdown } from './answer-markdown';
import { MessageVersions } from './message-versions';

/** A stretch of an answer: its steps folded together, or a text. */
type Segment =
  | { kind: 'activity'; start: number; parts: ActivityPart[] }
  | { kind: 'text'; start: number; text: string };

/** The answer's parts as it reads: consecutive steps together, then each text. */
function segmentsOf(parts: readonly AssistantPart[]): Segment[] {
  const segments: Segment[] = [];
  parts.forEach((part, start) => {
    const last = segments.at(-1);
    if (part.kind === 'text') segments.push({ kind: 'text', start, text: part.text });
    else if (last?.kind === 'activity') last.parts.push(part);
    else segments.push({ kind: 'activity', start, parts: [part] });
  });
  return segments;
}

/** The pages the answer's tools found or read, by address. */
function sourcesOf(parts: readonly AssistantPart[]): ReadonlyMap<string, Source> {
  return new Map(
    parts.flatMap((part) =>
      part.kind === 'tool' && part.result
        ? part.result.sources.map((source) => [source.url, source] as const)
        : [],
    ),
  );
}

/** What an answer said to the person: its texts. */
function answerText(parts: readonly AssistantPart[]): string {
  return parts
    .flatMap((part) => (part.kind === 'text' ? [part.text] : []))
    .join('\n\n')
    .trim();
}

export interface AssistantMessageViewProps {
  message: AssistantMessage;
  /** The parts to show: the message's, or those of the answer being written. */
  parts: readonly AssistantPart[];
  /** The last message of the conversation: its actions stay in view. */
  latest: boolean;
  /** An answer is being written in the conversation: nothing may change meanwhile. */
  busy: boolean;
  /** Beside the answer: the mascot on the latest one, `null` on the others (their gutter kept). */
  avatar?: React.ReactNode;
  onRetry: () => void;
  onSelectVersion: (messageId: string) => void;
}

/** An answer of the assistant: its steps, its texts and visuals, and what can be done with it. */
export function AssistantMessageView({
  message,
  parts,
  latest,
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
  const text = answerText(parts);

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
    <ChatMessage author="assistant" avatar={avatar} footer={footer}>
      {segments.length === 0 && running && <AnswerActivity parts={[]} active />}
      {segments.map((segment, index) => {
        const last = index === segments.length - 1;
        return segment.kind === 'activity' ? (
          <AnswerActivity key={segment.start} parts={segment.parts} active={running && last} />
        ) : (
          <AnswerMarkdown
            key={segment.start}
            text={segment.text}
            sources={sources}
            streaming={running && last}
          />
        );
      })}
      {message.status === 'stopped' && <Caption>{t.stopped}</Caption>}
      {message.status === 'failed' && (
        <ErrorAlert title={t.answerFailed} error={new Error(message.error ?? t.unknownError)} />
      )}
    </ChatMessage>
  );
}
