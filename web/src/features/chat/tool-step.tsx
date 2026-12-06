import { type AssistantPart, TOOL_NAMES } from '@ismou-workspace/artemis-contracts';
import {
  AttachmentChip,
  Caption,
  ChatActivityStep,
  CodeBlock,
  Inline,
  SourceBadge,
  Stack,
} from '@ismou-workspace/ui';
import {
  BrainIcon,
  CodeIcon,
  FileTextIcon,
  FolderPlusIcon,
  GlobeIcon,
  MagnifyingGlassIcon,
  NotePencilIcon,
  PaintBrushIcon,
  PencilSimpleLineIcon,
  TerminalWindowIcon,
  WrenchIcon,
} from '@phosphor-icons/react';
import type * as React from 'react';
import { fileContentUrl } from '../../api/files.api';
import { useMessages } from '../../translations';
import type { ArtemisMessages } from '../../translations/en';
import { isMemoryFolder, memoryFileName } from '../settings/memory-file-name';

type ToolPart = Extract<AssistantPart, { kind: 'tool' }>;

type ToolMessages = ArtemisMessages['chat']['tools'];

/** A text the tool was given, if it was given one. */
function inputText(part: ToolPart, key: string): string {
  const value = part.input[key];
  return typeof value === 'string' ? value : '';
}

/** The site of an address, or the address when it isn't one. */
function hostOf(address: string): string {
  try {
    return new URL(address).hostname;
  } catch {
    return address;
  }
}

/** A file of the code execution container, by its name. */
const baseName = (path: string) => path.split('/').filter(Boolean).at(-1) ?? path;

/** What a command of Claude's file editor did (`view`, `create`, `str_replace`). */
function editorTitle(part: ToolPart, t: ToolMessages): string {
  const name = baseName(inputText(part, 'path'));
  switch (inputText(part, 'command')) {
    case 'view':
      return t.opened(name);
    case 'create':
      return t.wrote(name);
    default:
      return t.edited(name);
  }
}

/** What a command of Claude's memory tool did. */
function memoryTitle(part: ToolPart, t: ToolMessages): string {
  const path = inputText(part, 'path');
  const name = memoryFileName(path);
  switch (inputText(part, 'command')) {
    case 'view':
      return isMemoryFolder(path) ? t.memoryLooked : t.memoryRead(name);
    case 'delete':
      return t.memoryForgot(name);
    case 'rename':
      return t.memoryRenamed(
        memoryFileName(inputText(part, 'old_path')),
        memoryFileName(inputText(part, 'new_path')),
      );
    default:
      return t.memoryWrote(name);
  }
}

/** The icon and title of a tool step, by tool; the code or command it ran, shown whole. */
function describe(
  part: ToolPart,
  t: ToolMessages,
): { icon: React.ReactNode; title: string; code?: string } {
  switch (part.tool) {
    case TOOL_NAMES.webSearch:
      return { icon: <MagnifyingGlassIcon />, title: t.searched(inputText(part, 'query')) };
    case TOOL_NAMES.webFetch:
      return { icon: <GlobeIcon />, title: t.read(hostOf(inputText(part, 'url'))) };
    case TOOL_NAMES.codeExecution:
      return { icon: <CodeIcon />, title: t.ranCode, code: inputText(part, 'code') || undefined };
    case TOOL_NAMES.bash: {
      const command = inputText(part, 'command');
      // A command of several lines shows whole: the title holds its first line only.
      return {
        icon: <TerminalWindowIcon />,
        title: t.ran(command.split('\n')[0] ?? ''),
        code: command.includes('\n') ? command : undefined,
      };
    }
    case TOOL_NAMES.textEditor: {
      const command = inputText(part, 'command');
      const icon =
        command === 'view' ? (
          <FileTextIcon />
        ) : command === 'create' ? (
          <PencilSimpleLineIcon />
        ) : (
          <NotePencilIcon />
        );
      return { icon, title: editorTitle(part, t) };
    }
    case TOOL_NAMES.memory:
      return { icon: <BrainIcon />, title: memoryTitle(part, t) };
    case TOOL_NAMES.saveToProject:
      return {
        icon: <FolderPlusIcon />,
        title: t.savedToProject(inputText(part, 'name') || inputText(part, 'file')),
      };
    case TOOL_NAMES.generateImage:
      // The file's name once kept (a name taken gets a number), the one asked for until then.
      return {
        icon: <PaintBrushIcon />,
        title: t.drewImage(part.result?.files[0]?.name ?? inputText(part, 'name')),
      };
    default:
      return { icon: <WrenchIcon />, title: t.used(part.tool) };
  }
}

/** What a tool step says it did, in a few words. */
export function toolTitle(part: ToolPart, t: ToolMessages): string {
  return describe(part, t).title;
}

/** One tool the assistant ran: what it did, and what came of it. */
export function ToolStep({ part }: { part: ToolPart }) {
  const t = useMessages().chat.tools;
  const { result } = part;
  const { icon, title, code } = describe(part, t);
  // How a command that ended badly ended (0 is success; none when it didn't end).
  const failedWith = result?.exitCode || undefined;

  return (
    <ChatActivityStep icon={icon} title={title} status={part.status}>
      {(code || result) && (
        <Stack gap="sm">
          {code && <CodeBlock>{code}</CodeBlock>}
          {result && result.sources.length > 0 && (
            <Inline gap="xs" wrap>
              {result.sources.map((source) => (
                <SourceBadge key={source.url} href={source.url} title={source.title ?? undefined} />
              ))}
            </Inline>
          )}
          {result?.output && <CodeBlock>{result.output}</CodeBlock>}
          {failedWith !== undefined && <Caption>{t.exitCode(failedWith)}</Caption>}
          {result?.error && <Caption>{result.error}</Caption>}
          {result && result.files.length > 0 && (
            <Inline gap="xs" wrap>
              {result.files.map((file) => (
                <AttachmentChip
                  key={file.id}
                  name={file.name}
                  contentType={file.contentType}
                  href={fileContentUrl(file.id)}
                />
              ))}
            </Inline>
          )}
        </Stack>
      )}
    </ChatActivityStep>
  );
}
