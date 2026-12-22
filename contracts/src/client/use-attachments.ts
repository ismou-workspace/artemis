import { useState } from 'react';
import { type ConversationFile, MAX_ATTACHMENT_BYTES, MAX_ATTACHMENTS } from '../index.ts';
import { uploadFile } from './files.api.ts';
import type { UploadBody } from './upload-body.ts';

/** A file picked to attach: what it is, and what its upload sends. */
export interface PickedFile {
  name: string;
  contentType: string;
  /** In bytes. */
  size: number;
  body: UploadBody;
}

/** A file attached to the message being written: on its way, ready, or refused. */
export interface PendingAttachment {
  key: string;
  name: string;
  contentType: string;
  /** `unsupported`: a file the assistant can't read, and there is no computer to open it on. */
  status: 'uploading' | 'ready' | 'tooLarge' | 'unsupported' | 'failed';
  /** Once uploaded. */
  file?: ConversationFile;
  /** Why the upload failed, as the server said. */
  error?: string;
}

/** The server refused the file's type (415). */
const isUnsupported = (error: unknown) =>
  typeof error === 'object' && error !== null && 'status' in error && error.status === 415;

/**
 * The files attached to the message being written, each uploaded as soon as it is picked. The
 * message goes once they are all ready; a refused one stays, outlined, until removed. A file
 * uploaded then removed is left to the server, which drops attachments never sent.
 */
export function useAttachments() {
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);

  const update = (key: string, change: Partial<PendingAttachment>) =>
    setAttachments((current) =>
      current.map((attachment) =>
        attachment.key === key ? { ...attachment, ...change } : attachment,
      ),
    );

  function add(files: readonly PickedFile[]) {
    const picked = files.slice(0, Math.max(0, MAX_ATTACHMENTS - attachments.length));
    const added = picked.map(
      (file): PendingAttachment => ({
        key: crypto.randomUUID(),
        name: file.name,
        contentType: file.contentType,
        status: file.size > MAX_ATTACHMENT_BYTES ? 'tooLarge' : 'uploading',
      }),
    );
    setAttachments((current) => [...current, ...added]);
    added.forEach((attachment, index) => {
      const file = picked[index];
      if (attachment.status !== 'uploading' || !file) return;
      uploadFile(file.body).then(
        (uploaded) => update(attachment.key, { status: 'ready', file: uploaded }),
        (error: unknown) =>
          update(attachment.key, {
            status: isUnsupported(error) ? 'unsupported' : 'failed',
            error: error instanceof Error ? error.message : undefined,
          }),
      );
    });
  }

  return {
    attachments,
    add,
    remove: (key: string) =>
      setAttachments((current) => current.filter((attachment) => attachment.key !== key)),
    clear: () => setAttachments([]),
    /** Every file is uploaded: the message may go. */
    ready: attachments.every((attachment) => attachment.status === 'ready'),
    /** No more files may be attached. */
    full: attachments.length >= MAX_ATTACHMENTS,
    fileIds: attachments.flatMap((attachment) => (attachment.file ? [attachment.file.id] : [])),
  };
}

export type Attachments = ReturnType<typeof useAttachments>;
