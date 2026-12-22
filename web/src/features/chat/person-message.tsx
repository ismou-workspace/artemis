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
  type ContextMenuAction,
  Inline,
  Stack,
  Textarea,
  useCopy,
} from '@ismou-workspace/ui';
import { appPath } from '@ismou-workspace/web-kit';
import { CheckIcon, CodeIcon, CopyIcon, PencilSimpleIcon } from '@phosphor-icons/react';
import { memo, useState } from 'react';
import { useMessages } from '../../translations';
import { useDeveloperMode } from '../settings/developer-mode';
import { MessageMenu } from './message-menu';
import { versionsAction } from './message-versions';
import { RawMessageDialog } from './raw-message-dialog';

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
 * twice as wide as high), ringed in the panel's colour. Its place is the bubble's: the caller
 * hangs it over the bubble's bottom edge, at its start side. It pops in a beat after the bubble.
 */
function ReactionBadge({ emoji, label }: { emoji: string; label: string }) {
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      style={{ animationDelay: '250ms' }}
      className="flex shrink-0 items-center justify-center rounded-full border-2 border-panel bg-muted px-2 py-1 text-sm leading-none motion-safe:animate-bubble-spring"
    >
      {emoji}
    </span>
  );
}

/** "Seen" under a person's message: it slides in once, at the end of the receipt row. */
function SeenCaption({ label }: { label: string }) {
  return (
    <Caption className="ms-auto shrink-0 whitespace-nowrap leading-4 motion-safe:animate-receipt-in">
      {label}
    </Caption>
  );
}

/** Under this many characters, a message's bubble is too narrow to hold its reaction and "Seen" side by side. */
const CRAMPED_TEXT_LENGTH = 10;

export interface PersonMessageViewProps {
  conversationId: string;
  message: ArtemisUIMessage;
  /** Opened from the search: marked for a moment. */
  focused?: boolean;
  /** The message just sent: its bubble rises out of the composer. */
  arriving?: boolean;
  /** The server took the message and its answer is on its way, or came: "seen" under the bubble. */
  seen?: boolean;
  /** The emoji Artemis reacts with to this message (its answer's `react` call). */
  reaction?: string;
  /** The message edited and sent again (the one function for every message: the views stay still). */
  onEdit: (message: ArtemisUIMessage, text: string) => void;
  onSelectVersion: (messageId: string) => void;
}

/**
 * What the person wrote, with their files. Its bubble's right-click menu copies it, edits it, and
 * shows its other versions. Under the bubble, a receipt row of fixed height: Artemis's reaction hangs
 * over the bubble's edge at the start, "Seen" sits at the end. The row is there whatever comes, so
 * neither moves anything.
 */
export const PersonMessageView = memo(function PersonMessageView({
  conversationId,
  message,
  focused = false,
  arriving = false,
  seen = false,
  reaction,
  onEdit,
  onSelectVersion,
}: PersonMessageViewProps) {
  const t = useMessages().chat;
  const { copied, copy } = useCopy();
  const [editing, setEditing] = useState(false);
  const developer = useDeveloperMode();
  const [raw, setRaw] = useState(false);
  const text = textOf(message.parts);
  const cramped =
    Boolean(reaction) && text.trim().length > 0 && text.trim().length < CRAMPED_TEXT_LENGTH;
  const files = attachedFilesOf(message.parts);
  const entities = attachedEntitiesOf(message.parts);

  const versions = versionsAction(message, {
    title: t.versions,
    version: t.version,
    disabled: false,
    onSelect: onSelectVersion,
  });
  const actionsFor = (busy: boolean): ContextMenuAction[] => [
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
    ...(versions ? [{ ...versions, disabled: busy }] : []),
    // Once the server holds it, under the id it gave it.
    ...(developer && !message.id.startsWith('sent-')
      ? [{ id: 'raw', label: t.seeRaw, icon: <CodeIcon />, onSelect: () => setRaw(true) }]
      : []),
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
          <div className="flex min-w-0 max-w-bubble flex-col items-end self-end">
            {text && (
              // The bubble's own box, so the reaction hangs on its bottom edge, not the column's.
              <div className="relative max-w-full">
                <MessageMenu label={t.messageActions} actionsFor={actionsFor}>
                  <ChatBubble tabIndex={0} arriving={arriving} className="max-w-full">
                    {text}
                  </ChatBubble>
                </MessageMenu>
                {reaction && (
                  // A third of the pill over the bubble's bottom edge, 12px in from its start side.
                  <div className="absolute start-3 top-full -translate-y-2.5">
                    <ReactionBadge emoji={reaction} label={t.reaction} />
                  </div>
                )}
              </div>
            )}
            {/* The receipt row: always there under a message's text, of a fixed height. */}
            <div className="flex h-4 w-full min-w-0 items-start gap-2">
              {reaction && !text && <ReactionBadge emoji={reaction} label={t.reaction} />}
              {seen && !cramped && <SeenCaption label={t.seen} />}
            </div>
            {/* A short message with a reaction has no room for both: "Seen" drops to its own line. */}
            {cramped && (
              <div className="flex h-4 w-full min-w-0 justify-end">
                {seen && <SeenCaption label={t.seen} />}
              </div>
            )}
          </div>
        )
      )}
      {developer && (
        <RawMessageDialog
          conversationId={conversationId}
          messageId={message.id}
          open={raw}
          onOpenChange={setRaw}
        />
      )}
    </ChatMessage>
  );
});
