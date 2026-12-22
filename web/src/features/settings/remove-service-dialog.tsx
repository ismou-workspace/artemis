import type { Service } from '@ismou-workspace/artemis-contracts';
import { useRemoveService } from '@ismou-workspace/artemis-contracts/client';
import {
  Button,
  Caption,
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
  /** The keys the service has: all of them are removed. */
  keyCount: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Removes an outside service, with all its keys: what it adds stops until it is set again. */
export function RemoveServiceDialog({
  service,
  keyCount,
  open,
  onOpenChange,
}: RemoveServiceDialogProps) {
  const t = useMessages();
  const messages = t.settings.providers;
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
        {keyCount > 0 && <Caption>{messages.removeKeys(keyCount)}</Caption>}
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
