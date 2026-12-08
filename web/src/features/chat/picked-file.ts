import type { PickedFile } from '@ismou-workspace/artemis-contracts/client';

/** A file the page was given (picked, dropped, pasted), as the attachments take it. */
export function pickedFile(file: File): PickedFile {
  return { name: file.name, contentType: file.type, size: file.size, body: file };
}
