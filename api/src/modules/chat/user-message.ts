import type { ContentBlockParam, ImageBlockParam } from '@anthropic-ai/sdk/resources/messages';
import type {
  Attachment,
  EntitySnapshot,
  PersonContent,
  Steer,
} from '../conversations/message-content';
import { attachmentPath } from '../sandbox/sandbox.service';
import { baseType, imageBlockOf, type LocalMessageFile, readableTextOf } from './file-content';
import { attributesOf, escapeBody, sizeOf } from './xml';

/** A line of the message, or a picture Melious sees in its place. */
type Piece = string | ImageBlockParam;

/**
 * A file, as the message gives it: its path when it is on the person's computer (`onComputer`),
 * else its text, its picture, or only its name when Melious can't read it.
 */
function filePieces(
  fileId: string,
  file: LocalMessageFile,
  entity: string | undefined,
  onComputer: ReadonlySet<string>,
): Piece[] {
  const path = onComputer.has(fileId) ? attachmentPath(file.name, fileId) : undefined;
  const attributes = attributesOf({
    type: 'file',
    name: file.name,
    mime: baseType(file.contentType),
    size: sizeOf(file.content.byteLength),
    entity,
    path,
  });
  if (path) return [`<attachment${attributes}/>`];
  const picture = imageBlockOf(file);
  if (picture) return [`<attachment${attributes}/>`, picture];
  const text = readableTextOf(file);
  if (text !== undefined) return [`<attachment${attributes}>\n${escapeBody(text)}\n</attachment>`];
  return [`<attachment${attributes} readable="no"/>`];
}

/**
 * An entity attached to the message, with its data as it was when the message was sent. Its ref
 * is all its attributes, as the entity tools take it; `via` is the share it was reached through.
 */
function entityPiece(entity: EntitySnapshot, file: string | undefined): string {
  const attributes = attributesOf({
    type: 'entity',
    entityType: entity.type,
    provider: entity.providerName,
    providerId: entity.providerId,
    ownerId: entity.ownerId,
    id: entity.id,
    title: entity.title,
    via: entity.via ? JSON.stringify(entity.via) : undefined,
    file,
    cut: entity.cut ? 'yes' : undefined,
    note: entity.fileNote ?? undefined,
  });
  return `<attachment${attributes}>\n${escapeBody(entity.data)}\n</attachment>`;
}

/**
 * What Melious is given for a person's message, in its user turn: the system context as it was
 * written, then the message as one `<user_message>` element. Its files come first, then each
 * attached entity with its file, then the text. A file Melious can't read is still announced.
 */
export function userMessageBlocks(
  content: PersonContent,
  files: ReadonlyMap<string, LocalMessageFile>,
  onComputer: ReadonlySet<string> = new Set(),
): ContentBlockParam[] {
  const fileOf = (attachment: Attachment) => files.get(attachment.fileId);
  const pieces: Piece[] = ['<user_message>'];
  for (const attachment of content.attachments) {
    const file = attachment.fromEntity ? undefined : fileOf(attachment);
    if (file) pieces.push(...filePieces(attachment.fileId, file, undefined, onComputer));
  }

  // The file an entity brings is kept with it: the first one of the entity's id, in order.
  const entityFiles = content.attachments.filter((attachment) => attachment.fromEntity);
  for (const entity of content.entities ?? []) {
    const index = entityFiles.findIndex((attachment) => attachment.entityId === entity.id);
    const paired = index === -1 ? undefined : entityFiles.splice(index, 1)[0];
    const file = paired && fileOf(paired);
    pieces.push(entityPiece(entity, file?.name));
    if (paired && file) pieces.push(...filePieces(paired.fileId, file, entity.id, onComputer));
  }
  for (const attachment of entityFiles) {
    const file = fileOf(attachment);
    if (file) pieces.push(...filePieces(attachment.fileId, file, undefined, onComputer));
  }

  pieces.push(`<content>\n${escapeBody(content.text)}\n</content>`, '</user_message>');
  return [
    ...(content.context ? [{ type: 'text' as const, text: content.context }] : []),
    ...blocksOf(pieces),
  ];
}

/**
 * What Melious is given for what the person sent while an answer went on (a steer): a message of
 * its own, with its files and entities as a message has them, and no system context (the first
 * message of the conversation carries it).
 */
export function steerBlocks(
  steer: Pick<Steer, 'text' | 'fileIds' | 'entities'>,
  files: ReadonlyMap<string, LocalMessageFile>,
  onComputer: ReadonlySet<string> = new Set(),
): ContentBlockParam[] {
  const pieces: Piece[] = ['<user_message>'];
  for (const fileId of steer.fileIds) {
    const file = files.get(fileId);
    if (file) pieces.push(...filePieces(fileId, file, undefined, onComputer));
  }
  for (const entity of steer.entities) pieces.push(entityPiece(entity, undefined));
  pieces.push(`<content>\n${escapeBody(steer.text)}\n</content>`, '</user_message>');
  return blocksOf(pieces);
}

/** The pieces as blocks: the text lines between pictures, joined, each picture a block of its own. */
function blocksOf(pieces: readonly Piece[]): ContentBlockParam[] {
  const blocks: ContentBlockParam[] = [];
  let lines: string[] = [];
  const flush = () => {
    if (lines.length === 0) return;
    blocks.push({ type: 'text', text: lines.join('\n') });
    lines = [];
  };
  for (const piece of pieces) {
    if (typeof piece === 'string') {
      lines.push(piece);
    } else {
      flush();
      blocks.push(piece);
    }
  }
  flush();
  return blocks;
}
