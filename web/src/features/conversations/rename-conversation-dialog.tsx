import {
  type ConversationSummary,
  ConversationUpdateSchema,
} from '@ismou-workspace/artemis-contracts';
import { useUpdateConversation } from '@ismou-workspace/artemis-contracts/client';
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ErrorAlert,
  FormField,
  Input,
  Stack,
} from '@ismou-workspace/ui';
import { parseForm } from '@ismou-workspace/web-kit';
import { type FormEvent, useState } from 'react';
import { useMessages } from '../../translations';

interface RenameFormProps {
  conversation: ConversationSummary;
  onRenamed: () => void;
}

function RenameForm({ conversation, onRenamed }: RenameFormProps) {
  const t = useMessages();
  const rename = useUpdateConversation();
  const [title, setTitle] = useState(conversation.title ?? '');
  const [error, setError] = useState<string>();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = parseForm(
      ConversationUpdateSchema,
      { title },
      { title: t.conversations.rename.invalidTitle },
    );
    if (!result.success) {
      setError(result.fieldErrors.title);
      return;
    }
    setError(undefined);
    rename.mutate(
      { conversationId: conversation.id, update: result.data },
      { onSuccess: onRenamed },
    );
  }

  return (
    <Stack asChild gap="lg">
      <form noValidate onSubmit={handleSubmit}>
        <DialogHeader>
          <DialogTitle>{t.conversations.rename.title}</DialogTitle>
        </DialogHeader>
        <FormField label={t.conversations.rename.name} htmlFor="conversation-title" error={error}>
          <Input
            id="conversation-title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            autoComplete="off"
            autoFocus
          />
        </FormField>
        <ErrorAlert title={t.conversations.rename.failed} error={rename.error} />
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{t.common.cancel}</Button>
          </DialogClose>
          <Button type="submit" loading={rename.isPending}>
            {t.common.rename}
          </Button>
        </DialogFooter>
      </form>
    </Stack>
  );
}

export interface RenameConversationDialogProps {
  conversation: ConversationSummary;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Names a conversation otherwise than Artemis did. */
export function RenameConversationDialog({
  conversation,
  open,
  onOpenChange,
}: RenameConversationDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {/* Remounted on every opening, so it always starts from the current title. */}
        <RenameForm conversation={conversation} onRenamed={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}
