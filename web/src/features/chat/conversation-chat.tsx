import type { ArtemisUIMessage, Conversation, TurnInput } from '@ismou-workspace/artemis-contracts';
import {
  attachedEntitiesOf,
  attachedFilesOf,
  fileIdOf,
  isRunning,
  reactionOf,
  type Turn,
  useAttachments,
  useConversationCompaction,
  useEntityAttachments,
  useSelectBranch,
  useSendTurn,
  useStopTurn,
  useTurn,
} from '@ismou-workspace/artemis-contracts/client';
import {
  Caption,
  ChatBubble,
  ChatMessage,
  ChatThread,
  ErrorAlert,
  FileDropZone,
  Stack,
} from '@ismou-workspace/ui';
import * as React from 'react';
import { useMessages } from '../../translations';
import { useDeveloperMode } from '../settings/developer-mode';
import { AssistantMessageView } from './assistant-message';
import { CompactionSeparator } from './compaction-separator';
import { ContextGauge } from './context-gauge';
import { type ComposedMessage, MessageComposer } from './message-composer';
import { TurnBusyContext } from './message-menu';
import { type PendingSteer, steerTextsOf, unarrivedSteers } from './pending-steers';
import { PersonMessageView } from './person-message';
import { pickedFile } from './picked-file';
import { useMessageFocus } from './use-message-focus';

/** A message of the person sent again, its text edited: a new version, with what it carried. */
function editOf(message: ArtemisUIMessage, text: string): TurnInput {
  return {
    kind: 'message',
    parentId: message.metadata?.parentId ?? null,
    text,
    fileIds: attachedFilesOf(message.parts).flatMap((file) => fileIdOf(file.url) ?? []),
    entities: attachedEntitiesOf(message.parts).map(({ type, providerId, ownerId, id, via }) => ({
      type,
      providerId,
      ownerId,
      id,
      via,
    })),
  };
}

/**
 * The messages in turns: the consecutive ones of one author in a group (a small gap between
 * them), each group a turn of its own (a larger gap).
 */
function turnsOf(messages: readonly ArtemisUIMessage[]): ArtemisUIMessage[][] {
  const turns: ArtemisUIMessage[][] = [];
  for (const message of messages) {
    const current = turns.at(-1);
    if (current && current[0]?.role === message.role) current.push(message);
    else turns.push([message]);
  }
  return turns;
}

/**
 * The reaction each person's message got: the emoji its answer reacts with (`react`), which shows
 * on the message it answers (by its id).
 */
function reactionsOf(messages: readonly ArtemisUIMessage[]): ReadonlyMap<string, string> {
  const reactions = new Map<string, string>();
  for (const message of messages) {
    const answered = message.metadata?.parentId;
    if (message.role !== 'assistant' || !answered) continue;
    const emoji = reactionOf(message.parts);
    if (emoji) reactions.set(answered, emoji);
  }
  return reactions;
}

/**
 * The kept messages with the answer being written: in its place once kept, after them until then
 * (the answer keeps its id from its first text to its last).
 */
function withAnswer(
  kept: readonly ArtemisUIMessage[],
  answer: ArtemisUIMessage | undefined,
): ArtemisUIMessage[] {
  if (!answer) return [...kept];
  return kept.some((message) => message.id === answer.id)
    ? kept.map((message) => (message.id === answer.id ? answer : message))
    : [...kept, answer];
}

/** The answer not begun yet, to a message: no parts, running, so it shows as a typing bubble. */
function pendingReplyTo(parentId: string | null): ArtemisUIMessage {
  const id = `pending-${parentId ?? 'start'}`;
  return {
    id,
    role: 'assistant',
    parts: [],
    metadata: {
      parentId,
      versionIds: [id],
      createdAt: '',
      status: 'running',
    },
  };
}

/**
 * A message's key on screen. An answer is keyed by the message it answers, so its pending reply
 * and its written answer are the same element: the typing bubble becomes the text in place. A
 * message sent from this view keeps the key it was shown with (`adopted`: the server's id to that
 * key) once the server holds it: it never remounts.
 */
function keyOf(message: ArtemisUIMessage, adopted: ReadonlyMap<string, string>): string {
  if (message.role === 'user') return adopted.get(message.id) ?? message.id;
  const answered = message.metadata?.parentId;
  return `reply-${(answered ? adopted.get(answered) : undefined) ?? answered ?? message.id}`;
}

/** A message just sent, shown at once, before the server holds it. */
interface SentMessage {
  key: string;
  parentId: string | null;
  message: ArtemisUIMessage;
  /** The person's messages the conversation held when it was sent: none of them is it. */
  before: ReadonlySet<string>;
}

function sentMessageOf(
  parentId: string | null,
  text: string,
  before: ReadonlySet<string>,
): SentMessage {
  const key = `sent-${crypto.randomUUID()}`;
  return {
    key,
    parentId,
    before,
    message: {
      id: key,
      role: 'user',
      parts: text === '' ? [] : [{ type: 'text', text }],
      metadata: { parentId, versionIds: [key], createdAt: new Date().toISOString() },
    },
  };
}

const nothing = () => undefined;

export interface ConversationChatProps {
  /** The conversation: the main one, or a side one. */
  conversationId: string;
  /** The conversation as the server keeps it; none before its first message. */
  conversation?: Conversation;
  /** The top of the thread, drawn with the answer being written (the mascot thinks, its status shows). */
  header?: (turn: Turn) => React.ReactNode;
  /** Shown before the first message, in place of the messages. */
  intro?: React.ReactNode;
  /** What the composer invites to write. */
  placeholder: string;
  /** Melious is set up: messages can be sent. */
  canSend: boolean;
}

/**
 * A conversation and its composer: the version shown, the answer being written as it is
 * written, and what can be done with each message (its right-click menu: copy, edit, write again,
 * other versions).
 */
export function ConversationChat({
  conversationId,
  conversation,
  header,
  intro,
  placeholder,
  canSend,
}: ConversationChatProps) {
  const messages = useMessages();
  const t = messages.chat;
  const held = conversation?.messages ?? [];
  // A message sent from this view shows at once; once the server holds it, it stands in its
  // place, under the key it had (no remount, no replayed entrance).
  const [sent, setSent] = React.useState<SentMessage>();
  const adopted = React.useRef(new Map<string, string>());
  const arrived = sent
    ? held.find(
        (message) =>
          message.role === 'user' &&
          !sent.before.has(message.id) &&
          (message.metadata?.parentId ?? null) === sent.parentId,
      )
    : undefined;
  if (sent && arrived) adopted.current.set(arrived.id, sent.key);
  React.useEffect(() => {
    if (arrived) setSent(undefined);
  }, [arrived]);
  const kept = sent && !arrived ? [...held, sent.message] : held;
  // The answer being written shows as it is written. Sent, and not begun yet, a pending reply
  // stands in for it: the same element once the text comes.
  const { running, answer } = useTurn(conversationId, isRunning(held.at(-1)));
  const attachments = useAttachments();
  const entities = useEntityAttachments();
  const send = useSendTurn(conversationId, nothing);
  const stop = useStopTurn();
  const selectBranch = useSelectBranch();
  // From the moment a message is sent, not from the server's reply: the typing bubble comes with
  // the message, in the same frame, so the thread grows once.
  const busy = running || send.isPending;
  const written = withAnswer(kept, answer);
  const awaiting = busy && written.at(-1)?.role !== 'assistant';
  const awaitedParent = written.at(-1)?.id ?? null;
  // A stable object per message answered: nothing downstream sees it change as the turn goes on.
  const pending = React.useMemo(() => pendingReplyTo(awaitedParent), [awaitedParent]);
  const shown = awaiting ? [...written, pending] : written;
  const reactions = reactionsOf(shown);
  const last = shown.at(-1);
  const focused = useMessageFocus(conversation, running);
  // Developer mode: each compacted span ends after its last message, where its separator goes; the
  // composer shows how far the prompt is from its next compaction.
  const developer = useDeveloperMode();
  const compaction = useConversationCompaction(
    conversationId,
    held.at(-1)?.id,
    running,
    developer && conversation !== undefined,
  );
  const spanEnds = new Map((compaction.data?.spans ?? []).map((span) => [span.endMessageId, span]));
  const measuredTokens =
    held.findLast((message) => message.role === 'assistant')?.metadata?.promptTokens ?? null;

  const { mutate: sendTurn } = send;
  const { mutate: selectVersion } = selectBranch;
  const editMessage = React.useCallback(
    (message: ArtemisUIMessage, text: string) => sendTurn(editOf(message, text)),
    [sendTurn],
  );
  const retryMessage = React.useCallback(
    (messageId: string) => sendTurn({ kind: 'retry', messageId }),
    [sendTurn],
  );
  // The server took the message once its answer is followed, or came: "seen", on the last one.
  const seen = (running && !send.isPending) || shown.at(-1)?.role === 'assistant';
  const showVersion = React.useCallback(
    (messageId: string) => selectVersion({ conversationId, messageId }),
    [selectVersion, conversationId],
  );
  // Only a message sent from this view rises out of the composer; the thread's own stay still.
  const [sentHere, setSentHere] = React.useState(false);
  const personMessages = shown.filter((message) => message.role === 'user').length;
  const lastPerson = shown.findLast((message) => message.role === 'user')?.id;
  // What is sent while the answer is written: a steer, shown after the answer until the answer
  // takes it in (its `data-steer` part). Nothing is pending once no answer is written.
  const [pendingSteers, setPendingSteers] = React.useState<PendingSteer[]>([]);
  React.useEffect(() => {
    if (!running) setPendingSteers([]);
  }, [running]);
  const awaitingSteers = unarrivedSteers(pendingSteers, steerTextsOf(answer?.parts ?? []));
  const sendSteer = ({ text, fileIds, entities: attached }: ComposedMessage) => {
    const steer: PendingSteer = { key: crypto.randomUUID(), text };
    if (text !== '') setPendingSteers((list) => [...list, steer]);
    send.mutate(
      { kind: 'steer', text, fileIds, entities: attached },
      { onError: () => setPendingSteers((list) => list.filter((s) => s.key !== steer.key)) },
    );
  };
  const sendMessage = (composed: ComposedMessage) => {
    if (running) {
      sendSteer(composed);
      return;
    }
    // The previous message is still on its way: this one would answer nothing yet.
    if (send.isPending) return Promise.reject(new Error('sending'));
    const { text, fileIds, entities: attached } = composed;
    const parentId = last?.id ?? null;
    setSentHere(true);
    setSent(
      sentMessageOf(
        parentId,
        text,
        new Set(held.filter((m) => m.role === 'user').map((m) => m.id)),
      ),
    );
    send.mutate(
      { kind: 'message', parentId, text, fileIds, entities: attached },
      { onError: () => setSent(undefined) },
    );
    return undefined;
  };
  return (
    <FileDropZone
      label={t.dropFiles}
      disabled={!canSend}
      onDrop={(picked) => attachments.add(picked.map(({ file }) => pickedFile(file)))}
    >
      <TurnBusyContext.Provider value={busy || !canSend}>
        <ChatThread
          // What the person sends takes the thread to the end, even from further up; what Artemis
          // writes follows only a thread already at its end, and tells a reader it came (`arrivalKey`).
          followKey={`${conversationId}:${personMessages}:${pendingSteers.length}`}
          arrivalKey={shown.length + (answer?.parts.length ?? 0)}
          header={header?.({ running: busy, answer })}
          composer={
            <Stack gap="sm">
              <ErrorAlert
                title={t.sendFailed}
                error={send.error ?? stop.error ?? selectBranch.error}
              />
              <MessageComposer
                attachments={attachments}
                entities={entities}
                running={running}
                onSend={sendMessage}
                onStop={() => stop.mutate(conversationId)}
                placeholder={placeholder}
                disabled={!canSend}
                autoFocus
                contextGauge={
                  developer && (
                    <ContextGauge compaction={compaction.data} measuredTokens={measuredTokens} />
                  )
                }
              />
            </Stack>
          }
          intro={shown.length === 0 ? intro : undefined}
        >
          {turnsOf(shown).map((turn) => (
            <Stack key={turn[0] ? keyOf(turn[0], adopted.current) : ''} gap="xs">
              {turn.flatMap((message) => {
                const element =
                  message.role === 'user' ? (
                    <PersonMessageView
                      key={keyOf(message, adopted.current)}
                      message={message}
                      focused={message.id === focused}
                      arriving={sentHere && message.id === lastPerson}
                      seen={seen && message.id === lastPerson}
                      reaction={reactions.get(message.id)}
                      onSelectVersion={showVersion}
                      onEdit={editMessage}
                    />
                  ) : (
                    <AssistantMessageView
                      key={keyOf(message, adopted.current)}
                      conversationId={conversationId}
                      message={message}
                      focused={message.id === focused}
                      onSelectVersion={showVersion}
                      onRetry={retryMessage}
                    />
                  );
                const span = spanEnds.get(message.id);
                return span
                  ? [element, <CompactionSeparator key={`span-${span.id}`} group={span} />]
                  : [element];
              })}
            </Stack>
          ))}
          {awaitingSteers.length > 0 && (
            <Stack gap="xs">
              {awaitingSteers.map((steer) => (
                <ChatMessage key={steer.key} author="person">
                  <ChatBubble className="bg-muted text-muted-foreground">{steer.text}</ChatBubble>
                  <Caption className="self-end">{t.steerPending}</Caption>
                </ChatMessage>
              ))}
            </Stack>
          )}
        </ChatThread>
      </TurnBusyContext.Provider>
    </FileDropZone>
  );
}
