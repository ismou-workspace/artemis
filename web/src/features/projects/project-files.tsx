import { MAX_ATTACHMENT_BYTES, MAX_PROJECT_FILES } from '@ismou-workspace/artemis-contracts';
import type { Locale } from '@ismou-workspace/contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Caption,
  ErrorAlert,
  FileTypeIcon,
  Identity,
  Inline,
  RowAction,
  RowList,
  RowListItem,
  RowMeta,
  RowTarget,
  SectionLabel,
  Stack,
  useFilePicker,
} from '@ismou-workspace/ui';
import { TrashIcon, UploadSimpleIcon, WarningCircleIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { projectFileContentUrl } from '../../api/projects.api';
import { useMessages } from '../../translations';
import { useDeleteProjectFile, useProjectFiles, useUploadProjectFiles } from './use-projects';

const UNITS = ['byte', 'kilobyte', 'megabyte', 'gigabyte'] as const;

/** `2.4 MB`, `15 kB`, `120 byte` (decimal units, like file managers), in `locale`. */
function formatBytes(bytes: number, locale: Locale): string {
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < UNITS.length - 1) {
    value /= 1000;
    unit += 1;
  }
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: UNITS[unit],
    unitDisplay: 'short',
    maximumFractionDigits: unit === 0 || value >= 10 ? 0 : 1,
  }).format(value);
}

/**
 * A project's files: added here, or saved by Artemis from a conversation. Each conversation of
 * the project is given them, in its code execution container.
 */
export function ProjectFiles({ projectId }: { projectId: string }) {
  const { common, projects } = useMessages();
  const t = projects.files;
  const locale = useLocale();
  const files = useProjectFiles(projectId);
  const upload = useUploadProjectFiles(projectId);
  const remove = useDeleteProjectFile(projectId);
  const [tooLarge, setTooLarge] = useState<string[]>([]);
  const picker = useFilePicker({
    onPick: (picked) => {
      const chosen = picked.map(({ file }) => file);
      setTooLarge(
        chosen.filter((file) => file.size > MAX_ATTACHMENT_BYTES).map(({ name }) => name),
      );
      const accepted = chosen.filter((file) => file.size <= MAX_ATTACHMENT_BYTES);
      if (accepted.length > 0) upload.mutate(accepted);
    },
  });
  const full = (files.data?.length ?? 0) >= MAX_PROJECT_FILES;

  return (
    <Stack gap="sm">
      <Inline justify="between">
        <SectionLabel asChild>
          <h2>{t.title}</h2>
        </SectionLabel>
        <Button
          variant="ghost"
          size="sm"
          loading={upload.isPending}
          disabled={full}
          onClick={picker.open}
        >
          <UploadSimpleIcon />
          {t.add}
        </Button>
        {picker.input}
      </Inline>
      {tooLarge.length > 0 && (
        <Alert variant="danger">
          <WarningCircleIcon />
          <AlertTitle>{t.tooLarge(MAX_ATTACHMENT_BYTES / 1024 / 1024)}</AlertTitle>
          <AlertDescription>{tooLarge.join(', ')}</AlertDescription>
        </Alert>
      )}
      <ErrorAlert title={t.uploadFailed} error={upload.error} />
      <ErrorAlert title={t.removeFailed} error={remove.error} />
      <ErrorAlert title={t.loadFailed} error={files.error} />
      {files.data?.length === 0 && <Caption>{t.empty}</Caption>}
      {files.data && files.data.length > 0 && (
        <RowList aria-label={t.title}>
          {files.data.map((file) => (
            <RowListItem key={file.id}>
              <RowTarget asChild>
                <a
                  href={projectFileContentUrl(projectId, file.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Identity
                    size="sm"
                    media={
                      <FileTypeIcon
                        kind="file"
                        size="sm"
                        contentType={file.contentType}
                        name={file.name}
                      />
                    }
                    title={file.name}
                    description={file.origin === 'assistant' ? t.savedByArtemis : undefined}
                  />
                  <RowMeta>{formatBytes(file.size, locale)}</RowMeta>
                </a>
              </RowTarget>
              <RowAction>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={t.remove(file.name)}
                  title={common.remove}
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(file.id)}
                >
                  <TrashIcon />
                </Button>
              </RowAction>
            </RowListItem>
          ))}
        </RowList>
      )}
    </Stack>
  );
}
