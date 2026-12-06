import { ARTEMIS_API_PATHS, ConversationFileSchema } from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { appPath, type UploadOptions, uploadForm } from '@ismou-workspace/web-kit';

export function uploadFile(file: File, options?: UploadOptions) {
  const form = new FormData();
  form.set('file', file);
  return uploadForm(ARTEMIS_API_PATHS.files, ConversationFileSchema, form, options);
}

/** Where a file of a conversation opens. */
export function fileContentUrl(fileId: string) {
  return appPath(fillPath(ARTEMIS_API_PATHS.fileContent, { fileId }));
}
