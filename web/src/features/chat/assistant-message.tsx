import type { ArtemisUIMessage } from '@ismou-workspace/artemis-contracts';
import {
  confirmationsOf,
  fileContentUrl,
  filesOf,
  segmentsOf,
  sourcesOf,
  textOf,
} from '@ismou-workspace/artemis-contracts/client';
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
import { useMessages } from '../../translations';
import { AnswerActivity } from './answer-activity';
import { AnswerMarkdown } from './answer-markdown';
import { ChangeConfirmation } from './change-confirmation';
import { MessageVersions } from './message-versions';

export interface AssistantMessageViewProps {
  /** The conversation it is in: the changes it asks to confirm are answered there. */
  conversationId: string;
  /** The answer: as the conversation keeps it, or as it is being written. */
  message: ArtemisUIMessage;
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
  latest,
  focused = false,
  busy,
  avatar,
  onRetry,
  onSelectVersion,
}: AssistantMessageViewProps) {
  const t = useMessages().chat;
  const { copied, copy } = useCopy();
  const { parts, metadata } = message;
  const status = metadata?.status;
  const running = status === 'running';
  const segments = useMemo(() => segmentsOf(parts), [parts]);
  const sources = useMemo(() => sourcesOf(parts), [parts]);
  const files = useMemo(() => filesOf(parts), [parts]);
  const text = textOf(parts);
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
        <AnswerActivity parts={[]} active startedAt={metadata?.createdAt} />
      )}
      {segments.map((segment, index) => {
        const last = index === segments.length - 1;
        return segment.kind === 'activity' ? (
          <AnswerActivity
            key={segment.start}
            parts={segment.parts}
            active={running && last}
            startedAt={index === 0 ? metadata?.createdAt : undefined}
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
      {status === 'stopped' && <Caption>{t.stopped}</Caption>}
      {status === 'failed' && (
        <ErrorAlert title={t.answerFailed} error={new Error(metadata?.error ?? t.unknownError)} />
      )}
    </ChatMessage>
  );
}
