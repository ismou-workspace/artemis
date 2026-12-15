import type { Agent } from '@ismou-workspace/artemis-contracts';
import { useDeleteAgent } from '@ismou-workspace/artemis-contracts/client';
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

export interface DeleteAgentDialogProps {
  agent: Agent;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called once the agent is deleted. */
  onDeleted: () => void;
}

/** Deletes an agent, with its conversation and the files of it. */
export function DeleteAgentDialog({
  agent,
  open,
  onOpenChange,
  onDeleted,
}: DeleteAgentDialogProps) {
  const t = useMessages();
  const remove = useDeleteAgent();

  function handleOpenChange(nextOpen: boolean) {
    remove.reset();
    onOpenChange(nextOpen);
  }

  async function handleDelete() {
    try {
      await remove.mutateAsync(agent.id);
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
          <DialogTitle>{t.agents.delete.title(agent.name)}</DialogTitle>
          <DialogDescription>{t.agents.delete.description}</DialogDescription>
        </DialogHeader>
        <ErrorAlert title={t.agents.delete.failed} error={remove.error} />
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
