import type { ArtemisUIMessage, TurnPage } from '@ismou-workspace/artemis-contracts';
import {
  filesOf,
  isRunning,
  linkedFilesOf,
  segmentsOf,
  sourcesOf,
  useAttachments,
  useConversation,
  useEntityAttachments,
  useMainConversation,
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
import { ARTEMIS_WEB_PATHS, conversationPath } from '../../app.paths';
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

/** The reply to the question that followed `after` (the conversation's last message, then). */
function replyTo(
  messages: readonly ArtemisUIMessage[],
  after: string | null,
): ArtemisUIMessage | undefined {
  const question = messages.findLast(
    (message) => message.role === 'user' && (message.metadata?.parentId ?? null) === after,
  );
  if (!question) return undefined;
  return messages.findLast(
    (message) => message.role === 'assistant' && message.metadata?.parentId === question.id,
  );
}

const nothing = () => undefined;

/**
 * Artemis's panel: one question, one answer. Sent while the main conversation is idle, the question
 * goes after its last message. Sent while the main conversation writes its answer, the question
 * starts a side conversation of its own, and the panel follows that answer. Sent, the composer
 * clears and the mascot thinks; the answer's text arrives in a card under the composer, and once
 * complete, `Follow up` opens the conversation that answered (in a new tab when the panel is
 * embedded), closing the panel. The card is the answer to the panel's own question, never another
 * message's.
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
  const main = useMainConversation();
  const conversationId = main.data?.id;
  const conversation = useConversation(conversationId).data;
  const messages = conversation?.messages ?? [];
  const mainTurn = useTurn(conversationId, isRunning(messages.at(-1)));
  // The side conversation the panel last started a question in: its answer is followed while the
  // panel shows it, and it is listed in the sidebar like any side chat.
  const [sideChat, setSideChat] = useState<string>();
  const sideMessages = useConversation(sideChat).data?.messages ?? [];
  const sideTurn = useTurn(sideChat, isRunning(sideMessages.at(-1)));
  // The question the panel sent, and the conversation it is answered in (the side one, or the main
  // one after the message it followed): none until the panel asks.
  const [asked, setAsked] = useState<{ side: boolean; after: string | null }>();
  const followed = asked?.side ? sideTurn : mainTurn;
  const followedMessages = asked?.side ? sideMessages : messages;
  // The answer as it is written, then as the conversation keeps it (read again once it ends).
  const answer = asked ? (followed.answer ?? replyTo(followedMessages, asked.after)) : undefined;
  // A side conversation exists once its first question is accepted: the panel follows its answer.
  const sideStarted = (id: string) => {
    setSideChat(id);
    setAsked({ side: true, after: null });
  };
  const sendMain = useSendTurn(conversationId, nothing);
  const sendSide = useSendTurn(undefined, sideStarted);
  const stop = useStopTurn();
  const attachments = useAttachments();
  const entities = useEntityAttachments();
  usePageActionWaits(conversationId, mainTurn.answer?.parts, page?.pageId, runPageAction);
  usePageActionWaits(sideChat, sideTurn.answer?.parts, page?.pageId, runPageAction);

  const parts = useMemo(() => answer?.parts ?? [], [answer]);
  const texts = useMemo(
    () => segmentsOf(parts).flatMap((segment) => (segment.kind === 'text' ? [segment] : [])),
    [parts],
  );
  const sources = useMemo(() => sourcesOf(parts), [parts]);
  const files = useMemo(() => filesOf(parts), [parts]);
  const linked = useMemo(() => linkedFilesOf(parts), [parts]);
  const status = answer?.metadata?.status;
  const failed = status === 'failed';
  // Its card shows once it has something to show: its text, its files, how it ended.
  const showable =
    answer !== undefined && (texts.length > 0 || files.size > 0 || failed || status === 'stopped');
  const complete = answer !== undefined && !followed.running;
  const sending = sendMain.isPending || sendSide.isPending;
  const writing = mainTurn.running || sideTurn.running;
  const thinking = sending || (followed.running && texts.length === 0);
  const busy = sending || writing;

  // Reported whatever the panel's state: the button that opens it thinks while an answer is written.
  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);

  // The question goes to the main conversation, after its last message, unless it is writing its
  // answer: then to a side conversation of its own. A refused question leaves the card of the last
  // answer in place, and rejects, so the composer keeps the text to send again.
  const sendQuestion = ({ text, fileIds, entities: attached }: ComposedMessage) => {
    if (!conversationId) return;
    const question = { text, fileIds, entities: attached, page };
    if (mainTurn.running) {
      return sendSide.mutateAsync({ kind: 'message', parentId: null, ...question });
    }
    const previous = asked;
    const after = messages.at(-1)?.id ?? null;
    setAsked({ side: false, after });
    return sendMain
      .mutateAsync({ kind: 'message', parentId: after, ...question })
      .catch((error) => {
        setAsked(previous);
        throw error;
      });
  };

  const followUp = () => {
    const path = asked?.side && sideChat ? conversationPath(sideChat) : ARTEMIS_WEB_PATHS.home;
    if (embedded) window.open(appPath(path), '_blank', 'noopener');
    else navigate(path);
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
        <ErrorAlert
          title={t.chat.sendFailed}
          error={sendMain.error ?? sendSide.error ?? stop.error}
        />
        <MessageComposer
          attachments={attachments}
          entities={entities}
          placeholder={thinking ? t.assistant.thinking : t.assistant.placeholder}
          focusRequest={focusRequest}
          running={writing}
          onSend={sendQuestion}
          onStop={() => {
            if (mainTurn.running && conversationId) stop.mutate(conversationId);
            if (sideTurn.running && sideChat) stop.mutate(sideChat);
          }}
          disabled={!canSend || !conversation || sending}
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
                      files={linked}
                      streaming={followed.running && index === texts.length - 1}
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
        {complete && (
          <Inline justify="end">
            <Button onClick={followUp}>{t.assistant.followUp}</Button>
          </Inline>
        )}
      </Stack>
    </AssistantPanel>
  );
}
