import { appUrl, type UploadOptions, uploadForm } from '@ismou-workspace/app-client';
import { fillPath } from '@ismou-workspace/contracts';
import { ARTEMIS_API_PATHS, ConversationFileSchema } from '../index.ts';
import { appendFile, type UploadBody } from './upload-body.ts';

/** Uploads a file attached to the message being written. */
export function uploadFile(file: UploadBody, options?: UploadOptions) {
  const form = new FormData();
  appendFile(form, 'file', file);
  return uploadForm(ARTEMIS_API_PATHS.files, ConversationFileSchema, form, options);
}

/** Where a file of a conversation opens. */
export function fileContentUrl(fileId: string) {
  return appUrl(fillPath(ARTEMIS_API_PATHS.fileContent, { fileId }));
}

/** The id of a file of a conversation, from its content's address (a message's file part). */
export function fileIdOf(url: string): string | undefined {
  const [prefix = '', suffix = ''] = ARTEMIS_API_PATHS.fileContent.split(':fileId');
  if (!url.startsWith(prefix) || !url.endsWith(suffix)) return undefined;
  const id = url.slice(prefix.length, url.length - suffix.length);
  return id === '' || id.includes('/') ? undefined : decodeURIComponent(id);
}
