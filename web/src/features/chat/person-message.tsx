import { useEntityProviders, useEntityTypes } from '@ismou-workspace/app-react';
import type { ArtemisUIMessage, MessageEntity } from '@ismou-workspace/artemis-contracts';
import {
  attachedEntitiesOf,
  attachedFilesOf,
  type FilePart,
  textOf,
} from '@ismou-workspace/artemis-contracts/client';
import { entityTypeMessages } from '@ismou-workspace/contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import {
  AppLogo,
  AttachmentChip,
  Button,
  Caption,
  ChatBubble,
  ChatMessage,
  ContextMenu,
  type ContextMenuAction,
  Inline,
  Stack,
  Textarea,
  useCopy,
} from '@ismou-workspace/ui';
import { appPath } from '@ismou-workspace/web-kit';
import { CheckIcon, CopyIcon, PencilSimpleIcon } from '@phosphor-icons/react';
import { memo, useState } from 'react';
import { useMessages } from '../../translations';
import { versionsAction } from './message-versions';

/** Its files' small pictures: an image's own. */
function thumbnailOf(file: FilePart): string | undefined {
  return file.mediaType.startsWith('image/') ? appPath(file.url) : undefined;
}

/** An entity sent with the message, as it was then: its title, its type, its app's icon. */
function EntityChip({ entity }: { entity: MessageEntity }) {
  const locale = useLocale();
  const type = useEntityTypes()?.get(entity.type);
  const provider = useEntityProviders()?.find(
    (entry) => entry.type === entity.type && entry.provider.id === entity.providerId,
  )?.provider;
  return (
    <AttachmentChip
      name={entity.title}
      detail={type ? entityTypeMessages(type, locale).name : undefined}
      icon={<AppLogo src={provider?.iconUrl} name={entity.providerName} size="inline" />}
    />
  );
}

interface MessageEditorProps {
  text: string;
  onCancel: () => void;
  onSend: (text: string) => void;
}

/** A message being edited in place: sent again, it becomes a new version, answered anew. */
function MessageEditor({ text: initialText, onCancel, onSend }: MessageEditorProps) {
  const t = useMessages();
  const [text, setText] = useState(initialText);
  return (
    <Stack gap="sm" className="w-full">
      <Textarea
        aria-label={t.chat.editMessage}
        value={text}
        autoFocus
        onChange={(event) => setText(event.target.value)}
      />
      <Inline justify="end">
        <Button variant="outline" size="sm" onClick={onCancel}>
          {t.common.cancel}
        </Button>
        <Button size="sm" disabled={text.trim() === ''} onClick={() => onSend(text.trim())}>
          {t.chat.send}
        </Button>
      </Inline>
    </Stack>
  );
}

/**
 * Artemis's reaction to a message: its emoji in a small pill like its own bubbles (muted, padded
 * twice as wide as high), ringed in the panel's colour, a third over the bottom edge of the bubble,
 * at its start side. The wrapper of the bubble leaves room under it for the rest. It pops in a
 * beat after the bubble.
 */
function ReactionBadge({ emoji, label }: { emoji: string; label: string }) {
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      style={{ animationDelay: '250ms' }}
      className="absolute start-3 top-full flex -translate-y-3 items-center justify-center rounded-full border-2 border-panel bg-muted px-2 py-1 text-sm leading-none motion-safe:animate-bubble-spring"
    >
      {emoji}
    </span>
  );
}

export interface PersonMessageViewProps {
  message: ArtemisUIMessage;
  /** Opened from the search: marked for a moment. */
  focused?: boolean;
  /** An answer is being written in the conversation: nothing may change meanwhile. */
  busy: boolean;
  /** The message just sent: its bubble rises out of the composer. */
  arriving?: boolean;
  /**
   * The server took the message and its answer is on its way, or came: "seen", under the bubble's
   * end. It hangs in the room between this message and the next, so it moves nothing.
   */
  seen?: boolean;
  /** The emoji Artemis reacts with to this message (its answer's `react` call). */
  reaction?: string;
  /** The message edited and sent again (the one function for every message: the views stay still). */
  onEdit: (message: ArtemisUIMessage, text: string) => void;
  onSelectVersion: (messageId: string) => void;
}

/**
 * What the person wrote, with their files. Its bubble's right-click menu copies it, edits it, and
 * shows its other versions. Artemis's reaction, when it gave one, hangs over the bubble's bottom edge.
 */
export const PersonMessageView = memo(function PersonMessageView({
  message,
  focused = false,
  busy,
  arriving = false,
  seen = false,
  reaction,
  onEdit,
  onSelectVersion,
}: PersonMessageViewProps) {
  const t = useMessages().chat;
  const { copied, copy } = useCopy();
  const [editing, setEditing] = useState(false);
  const text = textOf(message.parts);
  const files = attachedFilesOf(message.parts);
  const entities = attachedEntitiesOf(message.parts);

  const versions = versionsAction(message, {
    title: t.versions,
    version: t.version,
    disabled: busy,
    onSelect: onSelectVersion,
  });
  const actions: ContextMenuAction[] = [
    {
      id: 'copy',
      label: copied ? t.copied : t.copy,
      icon: copied ? <CheckIcon /> : <CopyIcon />,
      onSelect: () => copy(text),
    },
    {
      id: 'edit',
      label: t.edit,
      icon: <PencilSimpleIcon />,
      disabled: busy,
      onSelect: () => setEditing(true),
    },
    ...(versions ? [versions] : []),
  ];

  return (
    <ChatMessage author="person" data-message-id={message.id} highlighted={focused}>
      {(files.length > 0 || entities.length > 0) && (
        <Inline gap="xs" wrap justify="end">
          {entities.map((entity) => (
            <EntityChip
              key={`${entity.type}:${entity.providerId}:${entity.ownerId}:${entity.id}`}
              entity={entity}
            />
          ))}
          {files.map((file) => (
            <AttachmentChip
              key={file.url}
              name={file.filename ?? ''}
              contentType={file.mediaType}
              thumbnailUrl={thumbnailOf(file)}
              href={appPath(file.url)}
            />
          ))}
        </Inline>
      )}
      {editing ? (
        <MessageEditor
          text={text}
          onCancel={() => setEditing(false)}
          onSend={(text) => {
            setEditing(false);
            onEdit(message, text);
          }}
        />
      ) : (
        (text || reaction) && (
          // The same box whatever comes: a reaction or a receipt hang under it, in the room between
          // messages, so neither changes its width nor pushes what follows.
          <div className="relative flex max-w-bubble min-w-0 flex-col items-end self-end">
            {text && (
              <ContextMenu label={t.messageActions} actions={actions}>
                <ChatBubble tabIndex={0} arriving={arriving} className="max-w-full">
                  {text}
                </ChatBubble>
              </ContextMenu>
            )}
            {reaction && <ReactionBadge emoji={reaction} label={t.reaction} />}
            {seen && text && (
              <Caption className="absolute end-0 top-full pt-1 leading-4 motion-safe:animate-receipt-in">
                {t.seen}
              </Caption>
            )}
          </div>
        )
      )}
    </ChatMessage>
  );
});
