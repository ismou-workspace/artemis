import { useForgetAllMemories } from '@ismou-workspace/artemis-contracts/client';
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

export interface ForgetMemoriesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Forgets everything Artemis remembers about the account. */
export function ForgetMemoriesDialog({ open, onOpenChange }: ForgetMemoriesDialogProps) {
  const t = useMessages();
  const messages = t.settings.forgetAll;
  const forget = useForgetAllMemories();

  function handleOpenChange(nextOpen: boolean) {
    forget.reset();
    onOpenChange(nextOpen);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{messages.title}</DialogTitle>
          <DialogDescription>{messages.description}</DialogDescription>
        </DialogHeader>
        <ErrorAlert title={messages.failed} error={forget.error} />
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{t.common.cancel}</Button>
          </DialogClose>
          <Button
            variant="destructive"
            loading={forget.isPending}
            onClick={() => forget.mutate(undefined, { onSuccess: () => handleOpenChange(false) })}
          >
            {messages.confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
