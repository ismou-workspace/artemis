import type { TurnPage } from '@ismou-workspace/artemis-contracts';
import {
  filesOf,
  segmentsOf,
  sourcesOf,
  useAttachments,
  useConversation,
  useEntityAttachments,
  useSendTurn,
  useStopTurn,
  useTurn,
} from '@ismou-workspace/artemis-contracts/client';
import {
  AssistantMascot,
  AssistantPanel,
  AttachmentChip,
  Button,
  Caption,
  Card,
  CardContent,
  ErrorAlert,
  Inline,
  Stack,
} from '@ismou-workspace/ui';
import { appPath } from '@ismou-workspace/web-kit';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { conversationPath } from '../../app.paths';
import { useMessages } from '../../translations';
import { AnswerMarkdown } from '../chat/answer-markdown';
import { type ComposedMessage, MessageComposer } from '../chat/message-composer';
import { type PageActionRunner, usePageActionWaits } from '../chat/use-page-action-waits';
import { ArtemisMascot } from './artemis-mascot';

/** An entity the page shows and has selected: a chip above the composer. */
export interface PanelSelection {
  key: string;
  title: string;
}

export interface ArtemisPanelProps {
  open: boolean;
  onClose: () => void;
  /** Each new value puts the focus in the composer (the panel opened). */
  focusRequest?: number;
  /** The panel is in another app's dock: the follow-up opens in a new tab. */
  embedded?: boolean;
  /** The page framing the panel, which its messages are written from. */
  page?: TurnPage;
  /** Runs the page's actions, when the panel is in a page that has some. */
  runPageAction?: PageActionRunner;
  /** What the page shows and has selected: the chips above the composer. */
  selection?: readonly PanelSelection[];
  /** Melious is set up: messages can be sent. */
  canSend: boolean;
  /** Whether an answer is being sent or written, the panel open or not (its button thinks). */
  onBusyChange?: (busy: boolean) => void;
  /** The panel has closed (its exit has played): the button it closed into can show again. */
  onExited?: () => void;
}

/**
 * Artemis's panel: one question, one answer. Sent, the composer clears and the mascot thinks;
 * the answer's text arrives in a card under the composer, and once complete, `Follow up` opens its
 * conversation (in a new tab when the panel is embedded), closing the panel. Sending again starts
 * a new conversation and replaces the card.
 */
export function ArtemisPanel({
  open,
  onClose,
  focusRequest,
  embedded = false,
  page,
  runPageAction,
  selection = [],
  canSend,
  onBusyChange,
  onExited,
}: ArtemisPanelProps) {
  const t = useMessages();
  const navigate = useNavigate();
  const [conversationId, setConversationId] = useState<string>();
  const turn = useTurn(conversationId, false);
  const { running } = turn;
  // The answer as it is written, then as the conversation keeps it: the turn's answer goes once
  // its stream has ended and the conversation is read again.
  const kept = useConversation(conversationId).data;
  const answer = turn.answer ?? kept?.messages.findLast((message) => message.role === 'assistant');
  const send = useSendTurn(undefined, setConversationId);
  const stop = useStopTurn();
  const attachments = useAttachments();
  const entities = useEntityAttachments();
  usePageActionWaits(conversationId, turn.answer?.parts, page?.pageId, runPageAction);

  const parts = useMemo(() => answer?.parts ?? [], [answer]);
  const texts = useMemo(
    () => segmentsOf(parts).flatMap((segment) => (segment.kind === 'text' ? [segment] : [])),
    [parts],
  );
  const sources = useMemo(() => sourcesOf(parts), [parts]);
  const files = useMemo(() => filesOf(parts), [parts]);
  const status = answer?.metadata?.status;
  const failed = status === 'failed';
  // Its card shows once it has something to show: its text, its files, how it ended.
  const showable =
    answer !== undefined && (texts.length > 0 || files.size > 0 || failed || status === 'stopped');
  const complete = answer !== undefined && !running;
  const thinking = send.isPending || (running && texts.length === 0);
  const busy = send.isPending || running;

  // Reported whatever the panel's state: the button that opens it thinks while an answer is written.
  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);

  // A new question starts a new conversation, whose id replaces the card of the last one once the
  // server accepts it (`onStarted`): a refused question leaves that card in place.
  const sendMessage = ({ text, fileIds, entities: attached }: ComposedMessage) => {
    send.mutate({
      kind: 'message',
      parentId: null,
      text,
      fileIds,
      entities: attached,
      page,
    });
  };

  const followUp = () => {
    if (!conversationId) return;
    if (embedded) window.open(appPath(conversationPath(conversationId)), '_blank', 'noopener');
    else navigate(conversationPath(conversationId));
    onClose();
  };

  return (
    <AssistantPanel open={open} onClose={onClose} onExited={onExited} primary="pink">
      <Stack gap="sm">
        {/* Artemis itself, centred above its composer: thinking while the answer is written. It
            flies in from its button, and back to it. */}
        <Inline justify="center">
          <AssistantMascot>
            {/* Once the answer is complete, Artemis wiggles happily. */}
            <span className={complete ? 'motion-safe:animate-happy-wiggle' : undefined}>
              <ArtemisMascot size={56} thinking={thinking} />
            </span>
          </AssistantMascot>
        </Inline>
        {selection.length > 0 && (
          <Inline gap="xs" wrap justify="center">
            {selection.map((entity) => (
              <AttachmentChip key={entity.key} name={entity.title} />
            ))}
          </Inline>
        )}
        <ErrorAlert title={t.chat.sendFailed} error={send.error ?? stop.error} />
        <MessageComposer
          attachments={attachments}
          entities={entities}
          placeholder={thinking ? t.assistant.thinking : t.assistant.placeholder}
          focusRequest={focusRequest}
          running={running}
          onSend={sendMessage}
          onStop={() => {
            if (conversationId) stop.mutate(conversationId);
          }}
          disabled={!canSend || send.isPending}
          autoFocus
        />
        {showable && answer && (
          // The card springs in as the answer starts; once complete, it pulses once.
          <div className="motion-safe:animate-bubble-spring">
            <Card
              aria-label={t.assistant.answer}
              className={complete ? 'motion-safe:animate-settle' : undefined}
            >
              <CardContent>
                <Stack gap="sm">
                  {texts.map((segment, index) => (
                    <AnswerMarkdown
                      key={segment.start}
                      text={segment.text}
                      sources={sources}
                      files={files}
                      streaming={running && index === texts.length - 1}
                    />
                  ))}
                  {status === 'stopped' && <Caption>{t.chat.stopped}</Caption>}
                  {failed && (
                    <ErrorAlert
                      title={t.chat.answerFailed}
                      error={new Error(answer.metadata?.error ?? t.chat.unknownError)}
                    />
                  )}
                </Stack>
              </CardContent>
            </Card>
          </div>
        )}
        {complete && conversationId && (
          <Inline justify="end">
            <Button onClick={followUp}>{t.assistant.followUp}</Button>
          </Inline>
        )}
      </Stack>
    </AssistantPanel>
  );
}
