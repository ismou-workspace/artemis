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
  FileArrowDownIcon,
  FileTextIcon,
  GlobeIcon,
  MagnifyingGlassIcon,
  NotePencilIcon,
  PencilSimpleLineIcon,
  TerminalWindowIcon,
  WrenchIcon,
} from '@phosphor-icons/react';
import type * as React from 'react';
import { fileContentUrl } from '../../api/files.api';
import { useMessages } from '../../translations';

type ToolPart = Extract<AssistantPart, { kind: 'tool' }>;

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

/** One tool the assistant ran: what it did, and what came of it. */
export function ToolStep({ part }: { part: ToolPart }) {
  const t = useMessages().chat.tools;
  const { result } = part;
  const path = inputText(part, 'path');

  const described: Record<string, { icon: React.ReactNode; title: string }> = {
    [TOOL_NAMES.webSearch]: {
      icon: <MagnifyingGlassIcon />,
      title: t.searched(inputText(part, 'query')),
    },
    [TOOL_NAMES.webFetch]: { icon: <GlobeIcon />, title: t.read(hostOf(inputText(part, 'url'))) },
    [TOOL_NAMES.runCommand]: {
      icon: <TerminalWindowIcon />,
      title: t.ran(inputText(part, 'command').split('\n')[0] ?? ''),
    },
    [TOOL_NAMES.readFile]: { icon: <FileTextIcon />, title: t.opened(path) },
    [TOOL_NAMES.writeFile]: { icon: <PencilSimpleLineIcon />, title: t.wrote(path) },
    [TOOL_NAMES.editFile]: { icon: <NotePencilIcon />, title: t.edited(path) },
    [TOOL_NAMES.shareFile]: {
      icon: <FileArrowDownIcon />,
      title: t.shared(inputText(part, 'name') || path),
    },
    [TOOL_NAMES.searchMemory]: {
      icon: <BrainIcon />,
      title: t.searchedMemory(inputText(part, 'query')),
    },
    [TOOL_NAMES.askMemory]: {
      icon: <BrainIcon />,
      title: t.askedMemory(inputText(part, 'question')),
    },
    [TOOL_NAMES.saveMemory]: { icon: <BrainIcon />, title: t.savedMemory },
  };
  const { icon, title } = described[part.tool] ?? {
    icon: <WrenchIcon />,
    title: t.used(part.tool),
  };
  // A command of several lines shows whole: the title holds its first line only.
  const command = part.tool === TOOL_NAMES.runCommand ? inputText(part, 'command') : '';
  const script = command.includes('\n') ? command : undefined;
  // How a command that ended badly ended (0 is success; none when it didn't end).
  const failedWith = result?.exitCode || undefined;

  return (
    <ChatActivityStep icon={icon} title={title} status={part.status}>
      {(script || result) && (
        <Stack gap="sm">
          {script && <CodeBlock>{script}</CodeBlock>}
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
          {result?.file && (
            <AttachmentChip
              name={result.file.name}
              contentType={result.file.contentType}
              href={fileContentUrl(result.file.id)}
            />
          )}
        </Stack>
      )}
    </ChatActivityStep>
  );
}
