import type { PersonMessage } from '@ismou-workspace/artemis-contracts';
import {
  AttachmentChip,
  Button,
  ChatBubble,
  ChatMessage,
  ChatMessageAction,
  ChatMessageActions,
  Inline,
  Stack,
  Textarea,
  useCopy,
} from '@ismou-workspace/ui';
import { CheckIcon, CopyIcon, PencilSimpleIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { fileContentUrl } from '../../api/files.api';
import { useMessages } from '../../translations';
import { MessageVersions } from './message-versions';

/** Its files' small pictures: an image's own. */
function thumbnailOf(file: PersonMessage['files'][number]): string | undefined {
  return file.contentType.startsWith('image/') ? fileContentUrl(file.id) : undefined;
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

export interface PersonMessageViewProps {
  message: PersonMessage;
  latest: boolean;
  /** Opened from the search: marked for a moment. */
  focused?: boolean;
  /** An answer is being written in the conversation: nothing may change meanwhile. */
  busy: boolean;
  onEdit: (text: string) => void;
  onSelectVersion: (messageId: string) => void;
}

/** What the person wrote, with their files, copied, edited or seen in its other versions. */
export function PersonMessageView({
  message,
  latest,
  focused = false,
  busy,
  onEdit,
  onSelectVersion,
}: PersonMessageViewProps) {
  const t = useMessages().chat;
  const { copied, copy } = useCopy();
  const [editing, setEditing] = useState(false);

  const footer = !editing && (
    <ChatMessageActions revealOnHover={!latest}>
      {message.text && (
        <ChatMessageAction label={copied ? t.copied : t.copy} onClick={() => copy(message.text)}>
          {copied ? <CheckIcon /> : <CopyIcon />}
        </ChatMessageAction>
      )}
      <ChatMessageAction label={t.edit} disabled={busy} onClick={() => setEditing(true)}>
        <PencilSimpleIcon />
      </ChatMessageAction>
      <MessageVersions message={message} disabled={busy} onSelect={onSelectVersion} />
    </ChatMessageActions>
  );

  return (
    <ChatMessage author="person" footer={footer} data-message-id={message.id} highlighted={focused}>
      {message.files.length > 0 && (
        <Inline gap="xs" wrap justify="end">
          {message.files.map((file) => (
            <AttachmentChip
              key={file.id}
              name={file.name}
              contentType={file.contentType}
              thumbnailUrl={thumbnailOf(file)}
              href={fileContentUrl(file.id)}
            />
          ))}
        </Inline>
      )}
      {editing ? (
        <MessageEditor
          text={message.text}
          onCancel={() => setEditing(false)}
          onSend={(text) => {
            setEditing(false);
            onEdit(text);
          }}
        />
      ) : (
        message.text && <ChatBubble>{message.text}</ChatBubble>
      )}
    </ChatMessage>
  );
}
