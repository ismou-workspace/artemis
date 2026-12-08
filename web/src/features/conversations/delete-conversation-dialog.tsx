import type { ConversationSummary } from '@ismou-workspace/artemis-contracts';
import { useDeleteConversation } from '@ismou-workspace/artemis-contracts/client';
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
} from '@ismou-workspace/ui';
import { useMessages } from '../../translations';

export interface DeleteConversationDialogProps {
  conversation: ConversationSummary;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called once the conversation is deleted. */
  onDeleted: () => void;
}

/** Deletes a conversation, with its files and what memory learned from it. */
export function DeleteConversationDialog({
  conversation,
  open,
  onOpenChange,
  onDeleted,
}: DeleteConversationDialogProps) {
  const t = useMessages();
  const remove = useDeleteConversation();

  function handleOpenChange(nextOpen: boolean) {
    remove.reset();
    onOpenChange(nextOpen);
  }

  async function handleDelete() {
    try {
      await remove.mutateAsync(conversation.id);
    } catch {
      return; // Shown by the alert below.
    }
    onOpenChange(false);
    onDeleted();
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {t.conversations.delete.title(conversation.title ?? t.conversations.untitled)}
          </DialogTitle>
          <DialogDescription>{t.conversations.delete.description}</DialogDescription>
        </DialogHeader>
        <ErrorAlert title={t.conversations.delete.failed} error={remove.error} />
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{t.common.cancel}</Button>
          </DialogClose>
          <Button variant="destructive" loading={remove.isPending} onClick={handleDelete}>
            {t.common.delete}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
