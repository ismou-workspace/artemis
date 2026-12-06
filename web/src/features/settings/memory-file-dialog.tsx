import {
  MAX_MEMORY_FILE_LENGTH,
  type MemoryFile,
  MemoryFileInputSchema,
} from '@ismou-workspace/artemis-contracts';
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ErrorAlert,
  FormField,
  Skeleton,
  Stack,
  Textarea,
} from '@ismou-workspace/ui';
import { parseForm } from '@ismou-workspace/web-kit';
import { type FormEvent, useState } from 'react';
import { useMessages } from '../../translations';
import { memoryFileName } from './memory-file-name';
import { useMemoryFile, useWriteMemoryFile } from './use-memories';

interface MemoryFileFormProps {
  file: MemoryFile;
  content: string;
  onSaved: () => void;
}

function MemoryFileForm({ file, content, onSaved }: MemoryFileFormProps) {
  const { common, settings } = useMessages();
  const t = settings.memory;
  const write = useWriteMemoryFile();
  const [text, setText] = useState(content);
  const [error, setError] = useState<string>();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = parseForm(
      MemoryFileInputSchema,
      { content: text },
      { content: t.tooLong(MAX_MEMORY_FILE_LENGTH) },
    );
    if (!result.success) {
      setError(result.fieldErrors.content);
      return;
    }
    setError(undefined);
    write.mutate({ fileId: file.id, content: result.data.content }, { onSuccess: onSaved });
  }

  return (
    <Stack asChild gap="lg">
      <form noValidate onSubmit={handleSubmit}>
        <FormField label={t.content} htmlFor="memory-content" error={error}>
          <Textarea
            id="memory-content"
            rows={14}
            value={text}
            aria-invalid={error ? true : undefined}
            onChange={(change) => setText(change.target.value)}
          />
        </FormField>
        <ErrorAlert title={t.saveFailed} error={write.error} />
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{common.cancel}</Button>
          </DialogClose>
          <Button type="submit" loading={write.isPending} disabled={text === content}>
            {common.save}
          </Button>
        </DialogFooter>
      </form>
    </Stack>
  );
}

export interface MemoryFileDialogProps {
  /** The file opened (kept while the dialog closes). */
  file: MemoryFile | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** A file of memory, read and rewritten by the person it is about. */
export function MemoryFileDialog({ file, open, onOpenChange }: MemoryFileDialogProps) {
  const t = useMessages().settings.memory;
  const opened = useMemoryFile(open ? file?.id : undefined);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{file ? memoryFileName(file.path) : ''}</DialogTitle>
          <DialogDescription>{t.fileDescription}</DialogDescription>
        </DialogHeader>
        <ErrorAlert title={t.loadFailed} error={opened.error} />
        {open && opened.isPending && <Skeleton className="h-72" />}
        {/* Remounted for each file as loaded, so it starts from the file as it is. */}
        {file && opened.data && (
          <MemoryFileForm
            key={`${file.id}-${opened.dataUpdatedAt}`}
            file={file}
            content={opened.data.content}
            onSaved={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
