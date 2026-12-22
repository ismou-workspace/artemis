import { type AttachedEntity, MAX_ATTACHMENT_BYTES } from '@ismou-workspace/artemis-contracts';
import {
  type Attachments,
  type EntityAttachments,
  fileContentUrl,
  type PendingAttachment,
  transcribe,
  useCapabilities,
} from '@ismou-workspace/artemis-contracts/client';
import {
  AppLogo,
  AttachmentChip,
  Caption,
  ChatComposer,
  type ChatComposerDictation,
  type ChatComposerLayout,
  Inline,
  Stack,
  toast,
  useFilePicker,
} from '@ismou-workspace/ui';
import type * as React from 'react';
import { useMemo, useState } from 'react';
import { useMessages } from '../../translations';
import { AttachMenu } from './attach-menu';
import { listen } from './live-dictation';
import { pickedFile } from './picked-file';

/** What the composer sends. */
export interface ComposedMessage {
  text: string;
  fileIds: string[];
  entities: AttachedEntity[];
}

function AttachmentView({
  attachment,
  onRemove,
}: {
  attachment: PendingAttachment;
  onRemove: () => void;
}) {
  const { file } = attachment;
  const image = file?.contentType.startsWith('image/');
  return (
    <AttachmentChip
      name={attachment.name}
      contentType={attachment.contentType}
      thumbnailUrl={file && image ? fileContentUrl(file.id) : undefined}
      uploading={attachment.status === 'uploading'}
      invalid={['tooLarge', 'unsupported', 'failed'].includes(attachment.status)}
      onRemove={onRemove}
    />
  );
}

const BYTES_PER_MEGABYTE = 1024 * 1024;

/** Why a file can't go, if it can't. */
function useRefusal(attachments: readonly PendingAttachment[]): string | undefined {
  const t = useMessages().chat;
  const refused = attachments.find((attachment) =>
    ['tooLarge', 'unsupported', 'failed'].includes(attachment.status),
  );
  if (!refused) return undefined;
  if (refused.status === 'tooLarge') {
    return t.attachmentTooLarge(refused.name, MAX_ATTACHMENT_BYTES / BYTES_PER_MEGABYTE);
  }
  return refused.status === 'unsupported'
    ? t.attachmentUnsupported(refused.name)
    : t.attachmentFailed(refused.name, refused.error ?? t.unknownError);
}

export interface MessageComposerProps {
  attachments: Attachments;
  entities: EntityAttachments;
  /** Each new value puts the focus in the text (the panel opening). */
  focusRequest?: number;
  /**
   * `stacked` (a conversation) or `bar` (the assistant's panel, `icon` leading): one line, the
   * attach button, the text, the send button, until the text outgrows it.
   */
  layout?: ChatComposerLayout;
  /** In the `bar` layout, what leads the text: the assistant's mascot. */
  icon?: React.ReactNode;
  /** The send button's icon, when it is not the default one. */
  sendIcon?: React.ReactNode;
  /** What the text invites: the default names the assistant the person writes to. */
  placeholder?: string;
  /**
   * An answer is being written: with no text the button stops it; with text, sending goes on (the
   * page sends it as a steer, taken into the answer).
   */
  running: boolean;
  /** A promise is kept by the composer: rejected, the text and what is attached stay to send again. */
  onSend: (message: ComposedMessage) => unknown;
  onStop: () => void;
  /** Sending is impossible (Melious is not set up), or under way. */
  disabled?: boolean;
  autoFocus?: boolean;
  /** Drawn beside the attach button: the conversation's context, in developer mode. */
  contextGauge?: React.ReactNode;
}

/**
 * Where the person writes, or dictates (when a provider is set for it): the text, and the files
 * and entities attached to it.
 */
export function MessageComposer({
  attachments,
  entities,
  focusRequest,
  layout = 'stacked',
  icon,
  sendIcon,
  placeholder,
  running,
  onSend,
  onStop,
  disabled = false,
  autoFocus = false,
  contextGauge,
}: MessageComposerProps) {
  const t = useMessages().chat;
  const [text, setText] = useState('');
  const refusal = useRefusal(attachments.attachments);
  const picker = useFilePicker({
    onPick: (picked) => attachments.add(picked.map(({ file }) => pickedFile(file))),
  });
  const something =
    text.trim() !== '' || attachments.attachments.length > 0 || entities.entities.length > 0;
  const chips = attachments.attachments.length > 0 || entities.entities.length > 0;
  const dictationMode = useCapabilities().data?.dictation;
  const dictation = useMemo<ChatComposerDictation | undefined>(() => {
    if (!dictationMode) return undefined;
    const onError = (error: unknown) =>
      toast.error(t.dictationFailed, {
        description: error instanceof Error ? error.message : undefined,
      });
    return dictationMode === 'live' ? { listen, onError } : { transcribe, onError };
  }, [dictationMode, t.dictationFailed]);

  function submit() {
    if (!something || !attachments.ready || disabled) return;
    const message = {
      text: text.trim(),
      fileIds: attachments.fileIds,
      entities: entities.attached,
    };
    const clear = () => {
      setText('');
      attachments.clear();
      entities.clear();
    };
    const sent = onSend(message);
    // Cleared once accepted: a refused message stays in the composer.
    if (sent instanceof Promise) sent.then(clear, () => undefined);
    else clear();
  }

  return (
    <>
      {picker.input}
      <ChatComposer
        value={text}
        onValueChange={setText}
        onSubmit={submit}
        running={running}
        onStop={onStop}
        canSubmit={something && attachments.ready && !disabled}
        onPasteFiles={(files) => attachments.add(files.map(pickedFile))}
        dictation={dictation}
        placeholder={placeholder ?? t.placeholder}
        layout={layout}
        icon={icon}
        sendIcon={sendIcon}
        autoFocus={autoFocus}
        focusRequest={focusRequest}
        attachments={
          chips && (
            <Stack gap="xs">
              <Inline gap="xs" wrap>
                {entities.entities.map((entity) => (
                  <AttachmentChip
                    key={entity.key}
                    name={entity.title}
                    detail={entity.typeName}
                    icon={
                      <AppLogo src={entity.iconUrl} name={entity.provider.name} size="inline" />
                    }
                    onRemove={() => entities.remove(entity.key)}
                  />
                ))}
                {attachments.attachments.map((attachment) => (
                  <AttachmentView
                    key={attachment.key}
                    attachment={attachment}
                    onRemove={() => attachments.remove(attachment.key)}
                  />
                ))}
              </Inline>
              {refusal && <Caption>{refusal}</Caption>}
            </Stack>
          )
        }
        tools={
          <>
            <AttachMenu
              onUploadFiles={picker.open}
              filesFull={attachments.full}
              entities={entities}
            />
            {contextGauge}
          </>
        }
      />
    </>
  );
}
