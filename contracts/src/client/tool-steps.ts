import {
  type ArtemisUIMessagePart,
  isToolPart,
  TOOL_NAMES,
  type ToolPart,
  toolNameOf,
} from '../index.ts';
import { toolInputOf, toolResultOf } from './message-parts.ts';
import type { ToolStepMessages } from './tool-step-messages.ts';

/** A type's plural, lowercase, by its id ("events"). */
export type TypePlural = (typeId: string) => string;

/** What a step's icon shows: each client draws it with its own icon set. */
export type ToolStepIcon =
  | 'find-entities'
  | 'read'
  | 'type'
  | 'create'
  | 'update'
  | 'delete'
  | 'page-action'
  | 'web-search'
  | 'web-fetch'
  | 'terminal'
  | 'write'
  | 'memory'
  | 'draw'
  | 'tool';

/** A tool step as it shows: its icon, its title, and the code or command it ran, whole. */
export interface ToolStepDescription {
  icon: ToolStepIcon;
  title: string;
  code?: string;
}

/** The tools reaching the person's entities and their page: their steps name types. */
const ENTITY_TOOLS: ReadonlySet<string> = new Set([
  TOOL_NAMES.findEntities,
  TOOL_NAMES.readEntity,
  TOOL_NAMES.readEntityFile,
  TOOL_NAMES.describeEntityType,
  TOOL_NAMES.createEntity,
  TOOL_NAMES.updateEntity,
  TOOL_NAMES.deleteEntity,
  TOOL_NAMES.runEntityOperation,
]);

/** Whether some step reaches the person's entities: their types are then read for its titles. */
export function reachesEntities(parts: readonly ArtemisUIMessagePart[]): boolean {
  return parts.some((part) => isToolPart(part) && ENTITY_TOOLS.has(toolNameOf(part)));
}

/** A text the tool was given, if it was given one. */
function inputText(part: ToolPart, key: string): string {
  const value = toolInputOf(part)[key];
  return typeof value === 'string' ? value : '';
}

/** The type an entity tool was given: its own, or its entity's. */
function inputType(part: ToolPart): string {
  const ref = toolInputOf(part).ref;
  if (typeof ref === 'object' && ref !== null && 'type' in ref && typeof ref.type === 'string') {
    return ref.type;
  }
  return inputText(part, 'type');
}

/** A page action's name as words: `show_date` → "show date". */
const actionWords = (name: string) => name.replaceAll('_', ' ');

/** The site of an address, or the address when it isn't one. */
function hostOf(address: string): string {
  try {
    return new URL(address).hostname;
  } catch {
    return address;
  }
}

/** A file of the sandbox, by its name. */
const baseName = (path: string) => path.split('/').filter(Boolean).at(-1) ?? path;

/** What a file tool did to a file, by its name. */
function fileStep(
  tool: typeof TOOL_NAMES.read | typeof TOOL_NAMES.write | typeof TOOL_NAMES.edit,
  part: ToolPart,
  t: ToolStepMessages,
): ToolStepDescription {
  const name = baseName(inputText(part, 'path'));
  if (tool === TOOL_NAMES.read) return { icon: 'read', title: t.opened(name) };
  if (tool === TOOL_NAMES.write) return { icon: 'write', title: t.wrote(name) };
  return { icon: 'update', title: t.edited(name) };
}

/** A step of the answer, by tool: its icon, its title, the code or command it ran. */
export function describeToolStep(
  part: ToolPart,
  t: ToolStepMessages,
  plural: TypePlural,
): ToolStepDescription {
  const tool = toolNameOf(part);
  switch (tool) {
    case TOOL_NAMES.findEntities: {
      const search = inputText(part, 'search');
      const types = plural(inputType(part));
      return {
        icon: 'find-entities',
        title: search ? t.searchedEntities(types, search) : t.foundEntities(types),
      };
    }
    case TOOL_NAMES.readEntity:
      return { icon: 'read', title: t.readEntity(plural(inputType(part))) };
    case TOOL_NAMES.readEntityFile:
      return { icon: 'read', title: t.readEntityFile(plural(inputType(part))) };
    case TOOL_NAMES.describeEntityType:
      return { icon: 'type', title: t.describedType(plural(inputType(part))) };
    case TOOL_NAMES.createEntity:
      return { icon: 'create', title: t.createdEntity(plural(inputType(part))) };
    case TOOL_NAMES.runEntityOperation:
      return {
        icon: 'update',
        title: t.ranOperation(inputText(part, 'operation'), plural(inputType(part))),
      };
    case TOOL_NAMES.updateEntity:
      return { icon: 'update', title: t.updatedEntity(plural(inputType(part))) };
    case TOOL_NAMES.deleteEntity:
      return { icon: 'delete', title: t.deletedEntity(plural(inputType(part))) };
    case TOOL_NAMES.pageAction:
      return {
        icon: 'page-action',
        title: t.ranPageAction(actionWords(inputText(part, 'action'))),
      };
    case TOOL_NAMES.webSearch:
      return { icon: 'web-search', title: t.searched(inputText(part, 'query')) };
    case TOOL_NAMES.webFetch:
      return { icon: 'web-fetch', title: t.read(hostOf(inputText(part, 'url'))) };
    case TOOL_NAMES.bash: {
      const command = inputText(part, 'command');
      // A command of several lines shows whole: the title holds its first line only.
      return {
        icon: 'terminal',
        title: t.ran(command.split('\n')[0] ?? ''),
        code: command.includes('\n') ? command : undefined,
      };
    }
    case TOOL_NAMES.read:
    case TOOL_NAMES.write:
    case TOOL_NAMES.edit:
      return fileStep(tool, part, t);
    case TOOL_NAMES.memoryRead:
      return { icon: 'memory', title: t.memoryRead(inputText(part, 'file')) };
    case TOOL_NAMES.memoryWrite:
    case TOOL_NAMES.memoryReplace:
    case TOOL_NAMES.memoryAppend:
      return { icon: 'memory', title: t.memoryWrote(inputText(part, 'file')) };
    case TOOL_NAMES.memoryDelete:
      return { icon: 'memory', title: t.memoryForgot(inputText(part, 'file')) };
    case TOOL_NAMES.generateImage:
      // The file's name once kept (a name taken gets a number), the one asked for until then.
      return {
        icon: 'draw',
        title: t.drewImage(toolResultOf(part)?.files[0]?.name ?? inputText(part, 'name')),
      };
    case TOOL_NAMES.react:
      return { icon: 'tool', title: t.reacted(inputText(part, 'emoji')) };
    case TOOL_NAMES.staySilent:
      return { icon: 'tool', title: t.stayedSilent };
    default:
      return { icon: 'tool', title: t.used(tool) };
  }
}
