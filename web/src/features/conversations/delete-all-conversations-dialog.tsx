import { useDeleteAllConversations } from '@ismou-workspace/artemis-contracts/client';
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
import { useNavigate } from 'react-router';
import { ARTEMIS_WEB_PATHS } from '../../app.paths';
import { useMessages } from '../../translations';

export interface DeleteAllConversationsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Deletes every conversation of the account, the main one included: Artemis's chat starts empty. */
export function DeleteAllConversationsDialog({
  open,
  onOpenChange,
}: DeleteAllConversationsDialogProps) {
  const t = useMessages();
  const messages = t.settings.conversations;
  const navigate = useNavigate();
  const remove = useDeleteAllConversations();

  function handleOpenChange(nextOpen: boolean) {
    remove.reset();
    onOpenChange(nextOpen);
  }

  async function handleDelete() {
    try {
      await remove.mutateAsync();
    } catch {
      return; // Shown by the alert below.
    }
    onOpenChange(false);
    navigate(ARTEMIS_WEB_PATHS.home);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{messages.dialogTitle}</DialogTitle>
          <DialogDescription>{messages.dialogDescription}</DialogDescription>
        </DialogHeader>
        <ErrorAlert title={messages.failed} error={remove.error} />
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{t.common.cancel}</Button>
          </DialogClose>
          <Button variant="destructive" loading={remove.isPending} onClick={handleDelete}>
            {messages.confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
