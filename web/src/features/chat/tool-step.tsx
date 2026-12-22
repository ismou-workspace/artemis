import type { ToolPart } from '@ismou-workspace/artemis-contracts';
import {
  describeToolStep,
  fileContentUrl,
  type ToolStepIcon,
  type TypePlural,
  toolResultOf,
  toolStatusOf,
} from '@ismou-workspace/artemis-contracts/client';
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
  CursorClickIcon,
  FileTextIcon,
  GlobeIcon,
  ListMagnifyingGlassIcon,
  MagnifyingGlassIcon,
  NotePencilIcon,
  PaintBrushIcon,
  PencilSimpleLineIcon,
  PlusCircleIcon,
  ShapesIcon,
  TerminalWindowIcon,
  TrashIcon,
  WrenchIcon,
} from '@phosphor-icons/react';
import type * as React from 'react';
import { useMessages } from '../../translations';

/** The icon of each kind of step. */
const STEP_ICONS: Record<ToolStepIcon, React.ReactNode> = {
  'find-entities': <ListMagnifyingGlassIcon />,
  read: <FileTextIcon />,
  type: <ShapesIcon />,
  create: <PlusCircleIcon />,
  update: <NotePencilIcon />,
  delete: <TrashIcon />,
  'page-action': <CursorClickIcon />,
  'web-search': <MagnifyingGlassIcon />,
  'web-fetch': <GlobeIcon />,
  terminal: <TerminalWindowIcon />,
  write: <PencilSimpleLineIcon />,
  memory: <BrainIcon />,
  draw: <PaintBrushIcon />,
  tool: <WrenchIcon />,
};

/**
 * One tool the assistant ran: what it did, and what came of it. A tool waiting for the person or
 * the page goes on meanwhile.
 */
export function ToolStep({
  part,
  plural,
  at,
  duration,
}: {
  part: ToolPart;
  plural: TypePlural;
  /** When it began since the message was sent, and what it took. */
  at?: string;
  duration?: string;
}) {
  const t = useMessages().chat.tools;
  const result = toolResultOf(part);
  const { icon, title, code } = describeToolStep(part, t, plural);
  // How a command that ended badly ended (0 is success; none when it didn't end).
  const failedWith = result?.exitCode || undefined;

  return (
    <ChatActivityStep
      icon={STEP_ICONS[icon]}
      title={title}
      status={toolStatusOf(part)}
      at={at}
      duration={duration}
    >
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
