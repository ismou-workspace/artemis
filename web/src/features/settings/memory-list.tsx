import type { MemoryFile } from '@ismou-workspace/artemis-contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import {
  Button,
  EmptyState,
  ErrorAlert,
  FileTypeIcon,
  Identity,
  RowAction,
  RowList,
  RowListItem,
  RowListSkeleton,
  RowTarget,
} from '@ismou-workspace/ui';
import { BrainIcon, TrashIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { useMessages } from '../../translations';
import { MemoryFileDialog } from './memory-file-dialog';
import { memoryFileName } from './memory-file-name';
import { useForgetMemoryFile, useMemoryFiles } from './use-memories';

interface MemoryRowProps {
  file: MemoryFile;
  forgetting: boolean;
  onOpen: () => void;
  onForget: () => void;
}

function MemoryRow({ file, forgetting, onOpen, onForget }: MemoryRowProps) {
  const t = useMessages().settings.memory;
  const locale = useLocale();
  const name = memoryFileName(file.path);
  const updated = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(
    new Date(file.updatedAt),
  );
  return (
    <RowListItem>
      <RowTarget onClick={onOpen}>
        <Identity
          size="sm"
          media={<FileTypeIcon kind="file" size="sm" contentType="text/markdown" name={name} />}
          title={name}
          description={t.updated(updated)}
        />
      </RowTarget>
      <RowAction>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={t.forget(name)}
          title={t.forget(name)}
          loading={forgetting}
          onClick={onForget}
        >
          <TrashIcon />
        </Button>
      </RowAction>
    </RowListItem>
  );
}

/** The files Artemis keeps of what it remembers about the account: read, changed, forgotten. */
export function MemoryList() {
  const t = useMessages().settings.memory;
  const files = useMemoryFiles();
  const forget = useForgetMemoryFile();
  const [opened, setOpened] = useState<MemoryFile>();
  const [open, setOpen] = useState(false);

  return (
    <>
      <ErrorAlert title={t.loadFailed} error={files.error} />
      <ErrorAlert title={t.forgetFailed} error={forget.error} />
      {files.isPending && <RowListSkeleton label={t.loading} rows={3} />}
      {files.data?.length === 0 && (
        <EmptyState
          variant="plain"
          icon={<BrainIcon />}
          title={t.empty}
          description={t.emptyDescription}
        />
      )}
      {files.data && files.data.length > 0 && (
        <RowList aria-label={t.title}>
          {files.data.map((file) => (
            <MemoryRow
              key={file.id}
              file={file}
              forgetting={forget.isPending && forget.variables === file.id}
              onOpen={() => {
                setOpened(file);
                setOpen(true);
              }}
              onForget={() => forget.mutate(file.id)}
            />
          ))}
        </RowList>
      )}
      <MemoryFileDialog file={opened} open={open} onOpenChange={setOpen} />
    </>
  );
}
