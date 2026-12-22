import type {
  ArtemisUIMessage,
  ConversationFile,
  Source,
} from '@ismou-workspace/artemis-contracts';
import {
  confirmationsOf,
  fileContentUrl,
  filesOf,
  linkedFilesOf,
  segmentsOf,
  sourcesOf,
  textOf,
} from '@ismou-workspace/artemis-contracts/client';
import {
  AttachmentChip,
  Caption,
  ChatMessage,
  ChatReply,
  ChatTyping,
  type ContextMenuAction,
  ErrorAlert,
  Inline,
  useCopy,
} from '@ismou-workspace/ui';
import { ArrowClockwiseIcon, CopyIcon, ListBulletsIcon } from '@phosphor-icons/react';
import { memo, useCallback, useMemo, useState } from 'react';
import { useMessages } from '../../translations';
import { StepsDialog } from './answer-activity';
import { type AnswerItem, answerItemsOf } from './answer-items';
import { AnswerMarkdown } from './answer-markdown';
import { ChangeConfirmation } from './change-confirmation';
import { MessageMenu } from './message-menu';
import { versionChoicesAction } from './message-versions';
import { sameEntries } from './same-entries';
import { SteerBubble } from './steer-bubble';

/** Each bubble after the first of an answer that is written eases in a beat later. */
const STAGGER_MS = 120;

export interface AssistantMessageViewProps {
  /** The conversation it is in: the changes it asks to confirm are answered there. */
  conversationId: string;
  /** The answer: as the conversation keeps it, or as it is being written. */
  message: ArtemisUIMessage;
  /** Opened from the search: marked for a moment. */
  focused?: boolean;
  /** Writes the answer again: told which one, so the same function serves every answer. */
  onRetry: (messageId: string) => void;
  onSelectVersion: (messageId: string) => void;
}

/** One bubble of an answer, as it is drawn: what decides how it looks, and nothing else. */
interface ReplyBubbleProps {
  /** A typing bubble (dots, before the words), a card (pictures, products: no bubble), or a text. */
  variant: 'typing' | 'card' | 'text';
  markdown: string;
  /** Written after an earlier bubble of the answer: it eases in a beat later. */
  delayed: boolean;
  /** Whether its menu has anything to offer. */
  tabbable: boolean;
  label: string;
  typingLabel: string;
  sources: ReadonlyMap<string, Source>;
  files: ReadonlyMap<string, ConversationFile>;
  /** The menu's actions, given whether the turn is busy: stable while the answer does not change. */
  actionsFor: (busy: boolean) => ContextMenuAction[];
}

/**
 * A bubble of an answer. Memoised: a new bubble of the same answer does not draw this one again, so
 * the bubbles already written never move, blink or re-parse their Markdown.
 */
const ReplyBubble = memo(function ReplyBubble({
  variant,
  markdown,
  delayed,
  tabbable,
  label,
  typingLabel,
  sources,
  files,
  actionsFor,
}: ReplyBubbleProps) {
  if (variant === 'card') {
    // Cards (pictures found, products) are drawn as they are: a card has no bubble around it.
    return (
      <div className="motion-safe:animate-crossfade">
        <AnswerMarkdown text={markdown} sources={sources} files={files} />
      </div>
    );
  }
  return (
    <MessageMenu label={label} actionsFor={actionsFor}>
      <ChatReply
        tabIndex={tabbable ? 0 : undefined}
        style={delayed ? { animationDelay: `${STAGGER_MS}ms` } : undefined}
      >
        {variant === 'typing' ? (
          <ChatTyping label={typingLabel} />
        ) : (
          <div className="motion-safe:animate-crossfade">
            <AnswerMarkdown text={markdown} sources={sources} files={files} />
          </div>
        )}
      </ChatReply>
    </MessageMenu>
  );
}, sameReplyBubble);

function sameReplyBubble(before: ReplyBubbleProps, after: ReplyBubbleProps): boolean {
  return (
    before.variant === after.variant &&
    before.markdown === after.markdown &&
    before.delayed === after.delayed &&
    before.tabbable === after.tabbable &&
    before.label === after.label &&
    before.typingLabel === after.typingLabel &&
    before.actionsFor === after.actionsFor &&
    sameEntries(before.sources, after.sources) &&
    sameEntries(before.files, after.files)
  );
}

/**
 * An answer of the assistant: its texts and visuals, each in a bubble of its own, a typing bubble in
 * place of the text not yet written, and a right-click menu on each bubble (copy the whole answer,
 * write it again, see its steps, its versions).
 */
export function AssistantMessageView({
  conversationId,
  message,
  focused = false,
  onRetry,
  onSelectVersion,
}: AssistantMessageViewProps) {
  const messages = useMessages();
  const t = messages.chat;
  const { copy } = useCopy();
  const [stepsOpen, setStepsOpen] = useState(false);
  const openSteps = useCallback(() => setStepsOpen(true), []);
  const { parts, metadata } = message;
  const status = metadata?.status;
  const running = status === 'running';
  const segments = useMemo(() => segmentsOf(parts), [parts]);
  const sources = useMemo(() => sourcesOf(parts), [parts]);
  const files = useMemo(() => filesOf(parts), [parts]);
  const linked = useMemo(() => linkedFilesOf(parts), [parts]);
  const steps = useMemo(
    () => segments.flatMap((segment) => (segment.kind === 'activity' ? segment.parts : [])),
    [segments],
  );
  const items = useMemo(() => answerItemsOf(segments, running), [segments, running]);
  const text = textOf(parts);
  const confirmations = running ? confirmationsOf(parts) : [];

  // The menu's inputs, as primitives: the menu (and the bubbles it belongs to) changes when one of
  // them does, not at each chunk. The text is copied only once the answer is written.
  const messageId = message.id;
  const versionIds = message.metadata?.versionIds ?? [message.id];
  const versionsKey = versionIds.join('\n');
  const copyText = running ? '' : text;
  const hasSteps =
    steps.length > 0 ||
    metadata?.effortChoice !== undefined ||
    metadata?.preparation?.computer === true;
  const actionsFor = useMemo(
    () =>
      (busy: boolean): ContextMenuAction[] => {
        const versions = versionChoicesAction(messageId, versionsKey.split('\n'), {
          title: t.versions,
          version: t.version,
          disabled: busy,
          onSelect: onSelectVersion,
        });
        return [
          ...(copyText
            ? [
                {
                  id: 'copy',
                  label: t.copyFullAnswer,
                  icon: <CopyIcon />,
                  onSelect: () => copy(copyText),
                },
              ]
            : []),
          ...(running
            ? []
            : [
                {
                  id: 'regenerate',
                  label: t.regenerate,
                  icon: <ArrowClockwiseIcon />,
                  disabled: busy,
                  onSelect: () => onRetry(messageId),
                },
              ]),
          ...(hasSteps
            ? [{ id: 'steps', label: t.seeSteps, icon: <ListBulletsIcon />, onSelect: openSteps }]
            : []),
          ...(versions ? [versions] : []),
        ];
      },
    [
      copy,
      copyText,
      hasSteps,
      messageId,
      onRetry,
      onSelectVersion,
      openSteps,
      running,
      t,
      versionsKey,
    ],
  );
  const tabbable = actionsFor(false).length > 0;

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
            return (
              <SteerBubble
                key={item.key}
                conversationId={conversationId}
                steerId={item.id}
                text={item.text}
              />
            );
          }
          const { bubble } = item;
          const variant =
            bubble === null
              ? 'typing'
              : bubble.kind === 'block' && bubble.block === 'card'
                ? 'card'
                : 'text';
          return (
            <ReplyBubble
              key={item.key}
              variant={variant}
              markdown={bubble?.markdown ?? ''}
              delayed={running && index > 0}
              tabbable={tabbable}
              label={t.answerActions}
              typingLabel={messages.assistant.thinking}
              sources={sources}
              files={linked}
              actionsFor={actionsFor}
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
      <StepsDialog
        open={stepsOpen}
        onOpenChange={setStepsOpen}
        segments={segments}
        parts={parts}
        sentAt={metadata?.createdAt}
        effort={metadata?.effortChoice}
        preparation={metadata?.preparation}
        sources={sources}
        files={linked}
        active={running}
      />
    </>
  );
}
