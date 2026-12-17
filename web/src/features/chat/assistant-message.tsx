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
  ChatBubble,
  ChatMessage,
  ChatReply,
  ChatTyping,
  ContextMenu,
  type ContextMenuAction,
  ErrorAlert,
  Inline,
  useCopy,
} from '@ismou-workspace/ui';
import { ArrowClockwiseIcon, CopyIcon, ListBulletsIcon } from '@phosphor-icons/react';
import { memo, useMemo, useState } from 'react';
import { useMessages } from '../../translations';
import { StepsDialog } from './answer-activity';
import { type AnswerItem, answerItemsOf } from './answer-items';
import { AnswerMarkdown } from './answer-markdown';
import { ChangeConfirmation } from './change-confirmation';
import { versionsAction } from './message-versions';

/** Each bubble after the first of an answer that is written eases in a beat later. */
const STAGGER_MS = 120;

export interface AssistantMessageViewProps {
  /** The conversation it is in: the changes it asks to confirm are answered there. */
  conversationId: string;
  /** The answer: as the conversation keeps it, or as it is being written. */
  message: ArtemisUIMessage;
  /** Opened from the search: marked for a moment. */
  focused?: boolean;
  /** An answer is being written in the conversation: nothing may change meanwhile. */
  busy: boolean;
  /** Writes the answer again: told which one, so the same function serves every answer. */
  onRetry: (messageId: string) => void;
  onSelectVersion: (messageId: string) => void;
}

/**
 * An answer of the assistant: its texts and visuals, each in a bubble of its own, a typing bubble in
 * place of the text not yet written, and a right-click menu on each bubble (copy the whole answer,
 * write it again, see its steps, its versions).
 */
export const AssistantMessageView = memo(function AssistantMessageView({
  conversationId,
  message,
  focused = false,
  busy,
  onRetry,
  onSelectVersion,
}: AssistantMessageViewProps) {
  const messages = useMessages();
  const t = messages.chat;
  const { copy } = useCopy();
  const [stepsOpen, setStepsOpen] = useState(false);
  const { parts, metadata } = message;
  const status = metadata?.status;
  const running = status === 'running';
  const segments = useMemo(() => segmentsOf(parts), [parts]);
  const sources = useMemo(() => sourcesOf(parts), [parts]);
  const files = useMemo(() => filesOf(parts), [parts]);
  const steps = useMemo(
    () => segments.flatMap((segment) => (segment.kind === 'activity' ? segment.parts : [])),
    [segments],
  );
  const items = useMemo(() => answerItemsOf(segments, running), [segments, running]);
  const text = textOf(parts);
  const confirmations = running ? confirmationsOf(parts) : [];

  const versions = versionsAction(message, {
    title: t.versions,
    version: t.version,
    disabled: busy,
    onSelect: onSelectVersion,
  });
  // Copy and write again are for a finished answer; the steps, once there are some.
  const actions: ContextMenuAction[] = [
    ...(running || !text
      ? []
      : [{ id: 'copy', label: t.copyFullAnswer, icon: <CopyIcon />, onSelect: () => copy(text) }]),
    ...(running
      ? []
      : [
          {
            id: 'regenerate',
            label: t.regenerate,
            icon: <ArrowClockwiseIcon />,
            disabled: busy,
            onSelect: () => onRetry(message.id),
          },
        ]),
    ...(steps.length > 0
      ? [
          {
            id: 'steps',
            label: t.seeSteps,
            icon: <ListBulletsIcon />,
            onSelect: () => setStepsOpen(true),
          },
        ]
      : []),
    ...(versions ? [versions] : []),
  ];

  // While the answer runs, a message arrives whole: only its finished paragraphs and blocks show
  // (see `answerItemsOf`), and a typing bubble trails them until the run ends. That bubble stays
  // mounted through the run (a new one only where a paragraph starts), so it never appears twice.
  const replies = items.filter((item) => item.kind === 'reply').length;
  const shown: AnswerItem[] = running
    ? [...items, { kind: 'reply', key: `reply-${replies}`, bubble: null }]
    : items;
  // An answer that is only a reaction leaves no message here: the reaction shows on the person's.
  if (shown.length === 0 && files.size === 0 && !running && status === 'complete') return null;

  return (
    <>
      <ChatMessage author="assistant" data-message-id={message.id} highlighted={focused}>
        {shown.map((item, index) => {
          if (item.kind === 'steer') {
            return <ChatBubble key={item.key}>{item.text}</ChatBubble>;
          }
          const { bubble } = item;
          // Cards (pictures found, products) are drawn as they are: a card has no bubble around it.
          if (bubble?.kind === 'block' && bubble.block === 'card') {
            return (
              <div key={item.key} className="motion-safe:animate-crossfade">
                <AnswerMarkdown text={bubble.markdown} sources={sources} files={files} />
              </div>
            );
          }
          return (
            <ContextMenu key={item.key} label={t.answerActions} actions={actions}>
              <ChatReply
                tabIndex={actions.length > 0 ? 0 : undefined}
                style={running && index > 0 ? { animationDelay: `${STAGGER_MS}ms` } : undefined}
              >
                {bubble === null ? (
                  <ChatTyping label={messages.assistant.thinking} />
                ) : (
                  <div className="motion-safe:animate-crossfade">
                    <AnswerMarkdown text={bubble.markdown} sources={sources} files={files} />
                  </div>
                )}
              </ChatReply>
            </ContextMenu>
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
      <StepsDialog
        open={stepsOpen}
        onOpenChange={setStepsOpen}
        segments={segments}
        sources={sources}
        files={files}
        active={running}
      />
    </>
  );
});
