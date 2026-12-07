import type { Conversation, TurnInput, TurnPage } from '@ismou-workspace/artemis-contracts';
import {
  AssistantSurface,
  AttachmentChip,
  Button,
  Caption,
  ErrorAlert,
  FloatingCard,
  Inline,
  Mascot,
  Stack,
  TextLink,
} from '@ismou-workspace/ui';
import { appPath } from '@ismou-workspace/web-kit';
import { NotePencilIcon } from '@phosphor-icons/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fileContentUrl } from '../../api/files.api';
import { ARTEMIS_WEB_PATHS, conversationPath } from '../../app.paths';
import { useMessages } from '../../translations';
import { AnswerMarkdown } from '../chat/answer-markdown';
import {
  answerText,
  confirmationsOf,
  filesOf,
  segmentsOf,
  sourcesOf,
} from '../chat/assistant-message';
import { ChangeConfirmation } from '../chat/change-confirmation';
import { type ComposedMessage, MessageComposer } from '../chat/message-composer';
import { useAttachments } from '../chat/use-attachments';
import { useEntityAttachments } from '../chat/use-entity-attachments';
import { type PageActionRunner, usePageActionWaits } from '../chat/use-page-action-waits';
import { useSendTurn, useStopTurn } from '../chat/use-send-turn';
import { useTurnEvents } from '../chat/use-turn-events';
import { useEmbedFrame } from './use-embed-frame';

/** How close to its end the answer must be read for it to follow the text as it comes. */
const FOLLOW_SLACK_PX = 32;

export interface EmbedChatProps {
  /** The tab's conversation; none for a new one, which its first message starts. */
  conversation?: Conversation;
  /** Claude is set up: messages can be sent. */
  canSend: boolean;
  /** The page the messages are written from, and how its actions run. */
  page?: TurnPage;
  runPageAction?: PageActionRunner;
  /** Each new value puts the focus in the composer (the page asked for the assistant). */
  focusRequest?: number;
  /**
   * The conversation the tab had before this load: its latest answer, done, stays closed (the
   * mascot opens it); one still being written shows.
   */
  restored?: boolean;
  onStarted: (conversationId: string) => void;
  onNewConversation: () => void;
}

/**
 * Artemis drawn over another app, in its dock's transparent frame: the composer, one line, its
 * mascot first; above it the changes waiting for the person to allow them, then the latest
 * answer, in a card shown once its text comes (closable, back with the next answer or the
 * mascot), its title opening the conversation in Artemis. While an answer is written, the mascot thinks. Escape
 * closes the answer, then gives the focus back to the page.
 */
export function EmbedChat({
  conversation,
  canSend,
  page,
  runPageAction,
  focusRequest,
  restored = false,
  onStarted,
  onNewConversation,
}: EmbedChatProps) {
  const t = useMessages();
  const root = useRef<HTMLDivElement>(null);
  useEmbedFrame(root);

  const conversationId = conversation?.id;
  const messages = conversation?.messages ?? [];
  const last = messages.at(-1);
  const answer = last?.author === 'assistant' ? last : undefined;
  const running = answer?.status === 'running';

  const attachments = useAttachments();
  const entities = useEntityAttachments();
  // A temporary chat that knows nothing of the person reaches none of their entities, nor the page.
  const personal = conversation?.temporary !== 'unpersonalized';
  const send = useSendTurn(conversationId, onStarted);
  const stop = useStopTurn();
  const liveParts = useTurnEvents(conversationId, running);
  usePageActionWaits(conversationId, liveParts, page?.pageId, runPageAction);

  const parts = useMemo(
    () => (running ? (liveParts ?? answer?.parts) : answer?.parts) ?? [],
    [running, liveParts, answer],
  );
  const texts = useMemo(
    () => segmentsOf(parts).flatMap((segment) => (segment.kind === 'text' ? [segment] : [])),
    [parts],
  );
  const sources = useMemo(() => sourcesOf(parts), [parts]);
  const files = useMemo(() => filesOf(parts), [parts]);
  const confirmations = running ? confirmationsOf(parts) : [];

  // The answer the person closed (or the tab's, done, on a reload): the next one comes back.
  const [dismissed, setDismissed] = useState(() => (restored && !running ? answer?.id : undefined));
  const failed = answer?.status === 'failed';
  // It has something to show: its text, its files, how it ended.
  const showable =
    answer !== undefined &&
    (texts.length > 0 || files.size > 0 || failed || answer.status === 'stopped');
  const shown = showable && answer.id !== dismissed;

  // The answer follows its text as it comes, unless the person scrolled up in it.
  const answerBody = useRef<HTMLDivElement>(null);
  const text = answerText(parts);
  useEffect(() => {
    const body = answerBody.current?.closest<HTMLElement>('[data-slot="floating-card-body"]');
    if (!body || !running || text === '') return;
    const behind = body.scrollHeight - body.scrollTop - body.clientHeight;
    if (behind <= body.clientHeight / 2 + FOLLOW_SLACK_PX) body.scrollTop = body.scrollHeight;
  }, [text, running]);

  const sendMessage = ({ text, fileIds, entities: attached }: ComposedMessage) => {
    const input: TurnInput = {
      kind: 'message',
      parentId: last?.id ?? null,
      text,
      fileIds,
      entities: personal ? attached : [],
      page: personal ? page : undefined,
    };
    send.mutate(input);
  };

  const error = send.error ?? stop.error;
  // Artemis's mascot, in the app's colour, thinking while it answers: it opens the answer.
  const mascot = <Mascot size={20} thinking={running || send.isPending} />;
  const openHref = appPath(
    conversationId ? conversationPath(conversationId) : ARTEMIS_WEB_PATHS.home,
  );

  return (
    <AssistantSurface
      ref={root}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !shown) return;
        // The answer closes first; the next Escape gives the focus back to the page.
        event.preventDefault();
        setDismissed(answer.id);
      }}
    >
      {error && (
        <FloatingCard>
          <ErrorAlert title={t.chat.sendFailed} error={error} />
        </FloatingCard>
      )}
      {conversationId &&
        confirmations.map((wait) => (
          <ChangeConfirmation key={wait.id} conversationId={conversationId} wait={wait} floating />
        ))}
      {shown && (
        <FloatingCard
          aria-label={t.embed.answer}
          // Its title opens the conversation in Artemis, in a new tab.
          title={
            <TextLink href={openHref} external muted>
              {conversation?.title || t.embed.answer}
            </TextLink>
          }
          actions={
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={t.embed.newConversation}
              title={t.embed.newConversation}
              onClick={onNewConversation}
              className="text-muted-foreground"
            >
              <NotePencilIcon />
            </Button>
          }
          onClose={() => setDismissed(answer.id)}
        >
          <Stack ref={answerBody} gap="sm">
            {texts.map((segment, index) => (
              <AnswerMarkdown
                key={segment.start}
                text={segment.text}
                sources={sources}
                files={files}
                streaming={running && index === texts.length - 1}
              />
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
            {answer.status === 'stopped' && <Caption>{t.chat.stopped}</Caption>}
            {failed && (
              <ErrorAlert
                title={t.chat.answerFailed}
                error={new Error(answer.error ?? t.chat.unknownError)}
              />
            )}
          </Stack>
        </FloatingCard>
      )}
      <MessageComposer
        attachments={attachments}
        entities={entities}
        entitiesAllowed={personal}
        focusRequest={focusRequest}
        running={running || send.isPending}
        onSend={sendMessage}
        onStop={() => {
          if (conversationId) stop.mutate(conversationId);
        }}
        disabled={!canSend}
        bar={{
          icon: showable ? (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t.embed.answer}
              title={t.embed.answer}
              aria-expanded={shown}
              onClick={() => setDismissed(shown ? answer.id : undefined)}
            >
              {mascot}
            </Button>
          ) : (
            <span aria-hidden>{mascot}</span>
          ),
          placeholder: t.embed.placeholder,
        }}
      />
    </AssistantSurface>
  );
}
