import type { Service } from '@ismou-workspace/artemis-contracts';
import { useRemoveService } from '@ismou-workspace/artemis-contracts/client';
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

export interface RemoveServiceDialogProps {
  service: Service;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Removes an outside service: what it adds stops until it is set again. */
export function RemoveServiceDialog({ service, open, onOpenChange }: RemoveServiceDialogProps) {
  const t = useMessages();
  const messages = t.settings.services;
  const remove = useRemoveService();

  function handleOpenChange(nextOpen: boolean) {
    remove.reset();
    onOpenChange(nextOpen);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{messages.removeTitle(messages.names[service])}</DialogTitle>
          <DialogDescription>{messages.removeDescriptions[service]}</DialogDescription>
        </DialogHeader>
        <ErrorAlert title={messages.removeFailed} error={remove.error} />
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{t.common.cancel}</Button>
          </DialogClose>
          <Button
            variant="destructive"
            loading={remove.isPending}
            onClick={() => remove.mutate(service, { onSuccess: () => handleOpenChange(false) })}
          >
            {t.common.remove}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
