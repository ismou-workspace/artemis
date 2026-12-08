import {
  type ArtemisUIMessage,
  type Conversation,
  DEFAULT_EFFORT,
  type Effort,
  type TemporaryMode,
  type TurnInput,
} from '@ismou-workspace/artemis-contracts';
import { ChatThread, ErrorAlert, FileDropZone, Mascot, Stack } from '@ismou-workspace/ui';
import type * as React from 'react';
import { useState } from 'react';
import { fileIdOf } from '../../api/files.api';
import { useMessages } from '../../translations';
import { useSelectBranch } from '../conversations/use-conversations';
import { usePreferences } from '../settings/use-preferences';
import { AssistantMessageView } from './assistant-message';
import { LongConversationNote } from './long-conversation-note';
import { type ComposedMessage, MessageComposer } from './message-composer';
import { attachedEntitiesOf, attachedFilesOf, isRunning } from './message-parts';
import { PersonMessageView } from './person-message';
import { TemporaryChatNote, useKeepAlive } from './temporary-chat';
import { useAttachments } from './use-attachments';
import { useEntityAttachments } from './use-entity-attachments';
import { useMessageFocus } from './use-message-focus';
import { useSendTurn, useStopTurn } from './use-send-turn';
import { useTurn } from './use-turn';

/** A message of the person sent again, its text edited: a new version, with what it carried. */
function editOf(message: ArtemisUIMessage, text: string, effort: Effort | undefined): TurnInput {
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
    effort,
  };
}

export interface ConversationChatProps {
  /** The conversation; none for a new one, which its first message starts. */
  conversation?: Conversation;
  /** Shown before the first message. */
  intro?: React.ReactNode;
  /** Shown under the composer before the first message. */
  introFooter?: React.ReactNode;
  /** A new conversation: the project it starts in. */
  projectId?: string;
  /** A new conversation: how it is temporary, if it is. */
  temporary?: TemporaryMode;
  /** Claude is set up: messages can be sent. */
  canSend: boolean;
  /** A new conversation started: by default, the page moves to it. */
  onStarted?: (conversationId: string) => void;
}

/**
 * A conversation and its composer: the version shown, the answer being written as it is
 * written, and what can be done with each message (copy, edit, write again, other versions).
 */
export function ConversationChat({
  conversation,
  intro,
  introFooter,
  projectId,
  temporary,
  canSend,
  onStarted,
}: ConversationChatProps) {
  const t = useMessages().chat;
  const conversationId = conversation?.id;
  const kept = conversation?.messages ?? [];
  // The answer being written shows as it is written, in its place.
  const { running, answer } = useTurn(conversationId, isRunning(kept.at(-1)));
  const messages = answer
    ? kept.map((message) => (message.id === answer.id ? answer : message))
    : kept;
  const last = messages.at(-1);

  const preferences = usePreferences();
  const [pickedEffort, setPickedEffort] = useState<Effort>();
  // The effort of the latest answer, then the account's; the one the person picks from then on.
  const lastEffort = messages.findLast((message) => message.role === 'assistant')?.metadata?.effort;
  const effort = pickedEffort ?? lastEffort ?? preferences.data?.effort ?? DEFAULT_EFFORT;

  const attachments = useAttachments();
  const entities = useEntityAttachments();
  // A temporary chat that knows nothing of the person reaches none of their entities.
  const personal = (conversation?.temporary ?? temporary) !== 'unpersonalized';
  const send = useSendTurn(conversationId, onStarted);
  const stop = useStopTurn();
  const selectBranch = useSelectBranch();
  const busy = running || send.isPending;
  useKeepAlive(conversationId, conversation?.temporary != null);
  const focused = useMessageFocus(conversation, running);

  const start = (input: TurnInput) => send.mutate(input);
  const showVersion = (messageId: string) => {
    if (conversationId) selectBranch.mutate({ conversationId, messageId });
  };
  const fresh = conversationId === undefined;
  const sendMessage = ({ text, fileIds, entities: attached }: ComposedMessage) =>
    start({
      kind: 'message',
      parentId: last?.id ?? null,
      text,
      fileIds,
      entities: personal ? attached : [],
      effort: pickedEffort,
      projectId: fresh ? projectId : undefined,
      temporary: fresh ? temporary : undefined,
    });

  return (
    <FileDropZone
      label={t.dropFiles}
      disabled={!canSend}
      onDrop={(picked) => attachments.add(picked.map(({ file }) => file))}
    >
      <ChatThread
        followKey={last?.id}
        composer={
          <Stack gap="sm">
            <ErrorAlert
              title={t.sendFailed}
              error={send.error ?? stop.error ?? selectBranch.error}
            />
            <MessageComposer
              attachments={attachments}
              entities={entities}
              entitiesAllowed={personal}
              effort={effort}
              onEffortChange={setPickedEffort}
              running={running}
              onSend={sendMessage}
              onStop={() => {
                if (conversationId) stop.mutate(conversationId);
              }}
              disabled={!canSend || send.isPending}
              autoFocus
            />
          </Stack>
        }
        intro={messages.length === 0 ? intro : undefined}
        introFooter={introFooter}
        note={
          conversation && (
            <>
              {conversation.temporary && <TemporaryChatNote mode={conversation.temporary} />}
              <LongConversationNote key={conversation.id} conversation={conversation} />
            </>
          )
        }
      >
        {messages.map((message, index) => {
          const latest = index === messages.length - 1;
          return message.role === 'user' ? (
            <PersonMessageView
              key={message.id}
              message={message}
              latest={latest}
              focused={message.id === focused}
              busy={busy || !canSend}
              onSelectVersion={showVersion}
              onEdit={(text) => start(editOf(message, text, pickedEffort))}
            />
          ) : (
            <AssistantMessageView
              key={message.id}
              conversationId={conversationId ?? ''}
              message={message}
              latest={latest}
              focused={message.id === focused}
              busy={busy || !canSend}
              avatar={latest ? <Mascot size={28} thinking={running} /> : null}
              onSelectVersion={showVersion}
              onRetry={() => start({ kind: 'retry', messageId: message.id, effort: pickedEffort })}
            />
          );
        })}
      </ChatThread>
    </FileDropZone>
  );
}
