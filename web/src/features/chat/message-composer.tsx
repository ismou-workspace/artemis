import {
  type AttachedEntity,
  type Effort,
  MAX_ATTACHMENT_BYTES,
} from '@ismou-workspace/artemis-contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import {
  AppLogo,
  AttachmentChip,
  Caption,
  ChatComposer,
  type ChatComposerDictation,
  Inline,
  Stack,
  toast,
  useFilePicker,
} from '@ismou-workspace/ui';
import type * as React from 'react';
import { useMemo, useState } from 'react';
import { fileContentUrl } from '../../api/files.api';
import { transcribe } from '../../api/transcriptions.api';
import { useMessages } from '../../translations';
import { useCapabilities } from '../settings/use-capabilities';
import { AttachMenu } from './attach-menu';
import { EffortSelect } from './effort-select';
import type { Attachments, PendingAttachment } from './use-attachments';
import type { EntityAttachments } from './use-entity-attachments';

/** What the composer sends. */
export interface ComposedMessage {
  text: string;
  fileIds: string[];
  entities: AttachedEntity[];
}

/** The assistant's dock: one line, no tools, its icon (the mascot) before the text. */
export interface ComposerBar {
  icon: React.ReactNode;
  placeholder: string;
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
      invalid={attachment.status === 'tooLarge' || attachment.status === 'failed'}
      onRemove={onRemove}
    />
  );
}

const BYTES_PER_MEGABYTE = 1024 * 1024;

/** Why a file can't go, if it can't. */
function useRefusal(attachments: readonly PendingAttachment[]): string | undefined {
  const t = useMessages().chat;
  const refused = attachments.find(
    (attachment) => attachment.status === 'tooLarge' || attachment.status === 'failed',
  );
  if (!refused) return undefined;
  return refused.status === 'tooLarge'
    ? t.attachmentTooLarge(refused.name, MAX_ATTACHMENT_BYTES / BYTES_PER_MEGABYTE)
    : t.attachmentFailed(refused.name, refused.error ?? t.unknownError);
}

export interface MessageComposerProps {
  attachments: Attachments;
  entities: EntityAttachments;
  /** Entities may be attached: none in a temporary chat that knows nothing of the person. */
  entitiesAllowed: boolean;
  /** Each new value puts the focus in the text (the dock opening). */
  focusRequest?: number;
  /** How much Claude thinks before it answers: picked beside the send button, when given. */
  effort?: Effort;
  onEffortChange?: (effort: Effort) => void;
  /** One line, as the assistant's dock shows it. */
  bar?: ComposerBar;
  /** An answer is being written: sending waits, stopping is offered. */
  running: boolean;
  onSend: (message: ComposedMessage) => void;
  onStop: () => void;
  /** Sending is impossible (Claude is not set up), or under way. */
  disabled?: boolean;
  autoFocus?: boolean;
}

/**
 * Where the person writes, or dictates (when Groq is set up): the text, the files attached, the
 * effort of the answer.
 */
export function MessageComposer({
  attachments,
  entities,
  entitiesAllowed,
  focusRequest,
  effort,
  onEffortChange,
  bar,
  running,
  onSend,
  onStop,
  disabled = false,
  autoFocus = false,
}: MessageComposerProps) {
  const t = useMessages().chat;
  const [text, setText] = useState('');
  const refusal = useRefusal(attachments.attachments);
  const picker = useFilePicker({
    onPick: (picked) => attachments.add(picked.map(({ file }) => file)),
  });
  const something =
    text.trim() !== '' || attachments.attachments.length > 0 || entities.entities.length > 0;
  const chips = attachments.attachments.length > 0 || entities.entities.length > 0;
  const locale = useLocale();
  const canDictate = useCapabilities().data?.dictation ?? false;
  const dictation = useMemo<ChatComposerDictation | undefined>(
    () =>
      canDictate
        ? {
            transcribe: (audio) => transcribe(audio, locale),
            onError: (error) =>
              toast.error(t.dictationFailed, {
                description: error instanceof Error ? error.message : undefined,
              }),
          }
        : undefined,
    [canDictate, locale, t.dictationFailed],
  );

  function submit() {
    if (!something || !attachments.ready || running || disabled) return;
    onSend({ text: text.trim(), fileIds: attachments.fileIds, entities: entities.attached });
    setText('');
    attachments.clear();
    entities.clear();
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
        onPasteFiles={attachments.add}
        dictation={dictation}
        placeholder={bar?.placeholder ?? t.placeholder}
        layout={bar ? 'bar' : 'stacked'}
        icon={bar?.icon}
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
          !bar && (
            <Inline gap="xs">
              <AttachMenu
                onUploadFiles={picker.open}
                filesFull={attachments.full}
                entities={entities}
                entitiesAllowed={entitiesAllowed}
              />
              {effort && onEffortChange && (
                <EffortSelect size="sm" effort={effort} onEffortChange={onEffortChange} />
              )}
            </Inline>
          )
        }
      />
    </>
  );
}
