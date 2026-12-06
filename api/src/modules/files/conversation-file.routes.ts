import type { Platform } from '@ismou-workspace/app-server';
import {
  ARTEMIS_API_PATHS,
  type ConversationFile,
  MAX_ATTACHMENT_BYTES,
} from '@ismou-workspace/artemis-contracts';
import { limitUploadSize, validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import type { ConversationFileService } from './conversation-file.service';

/** What browsers may render by themselves: anything else is downloaded, as bytes of no type. */
const INLINE_TYPES: readonly string[] = [
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/avif',
  'application/pdf',
];

const FileParamsSchema = z.object({ fileId: z.string() });

/** RFC 6266: a plain ASCII fallback, then the exact UTF-8 name for the browsers reading it. */
function contentDisposition(disposition: 'inline' | 'attachment', name: string): string {
  const fallback = name.replace(/[^\x20-\x7e]|["\\]/g, '_');
  return `${disposition}; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

/** The headers of a file's content: only what browsers render harmlessly keeps its type. */
export function contentHeaders(
  file: Pick<ConversationFile, 'name' | 'contentType'>,
  stored: Response,
): Headers {
  const type = file.contentType.split(';')[0]?.trim() ?? '';
  const inline = INLINE_TYPES.includes(type);
  const headers = new Headers({
    'Content-Type': inline ? type : 'application/octet-stream',
    'Content-Disposition': contentDisposition(inline ? 'inline' : 'attachment', file.name),
    'Cache-Control': 'private, max-age=3600',
  });
  const length = stored.headers.get('content-length');
  if (length) headers.set('Content-Length', length);
  return headers;
}

export interface ConversationFileRoutesOptions {
  fileService: ConversationFileService;
  requirePermissions: Platform['requirePermissions'];
}

/** Files people attach to their messages, and the files of their conversations. */
export function createConversationFileRoutes({
  fileService,
  requirePermissions,
}: ConversationFileRoutesOptions) {
  return new Hono()
    .post(
      ARTEMIS_API_PATHS.files,
      requirePermissions(),
      limitUploadSize(MAX_ATTACHMENT_BYTES),
      async (context) => {
        const form = await context.req.formData().catch(() => undefined);
        const file = form?.get('file');
        if (!(file instanceof File)) {
          throw new HTTPException(400, { message: 'Expected a form with the file as `file`.' });
        }
        const uploaded = await fileService.upload(context.get('current').account.id, file);
        return context.json(uploaded satisfies ConversationFile, 201);
      },
    )
    .get(
      ARTEMIS_API_PATHS.fileContent,
      requirePermissions(),
      validate('param', FileParamsSchema),
      async (context) => {
        const { file, response } = await fileService.read(
          context.get('current').account.id,
          context.req.valid('param').fileId,
        );
        return new Response(response.body, { headers: contentHeaders(file, response) });
      },
    );
}
