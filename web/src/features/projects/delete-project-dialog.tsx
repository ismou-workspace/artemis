import type { Project } from '@ismou-workspace/artemis-contracts';
import { useDeleteProject } from '@ismou-workspace/artemis-contracts/client';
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

export interface DeleteProjectDialogProps {
  project: Project;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called once the project is deleted. */
  onDeleted: () => void;
}

/** Deletes a project and its files; its conversations stay, outside any project. */
export function DeleteProjectDialog({
  project,
  open,
  onOpenChange,
  onDeleted,
}: DeleteProjectDialogProps) {
  const t = useMessages();
  const remove = useDeleteProject();

  function handleOpenChange(nextOpen: boolean) {
    remove.reset();
    onOpenChange(nextOpen);
  }

  async function handleDelete() {
    try {
      await remove.mutateAsync(project.id);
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
          <DialogTitle>{t.projects.delete.title(project.name)}</DialogTitle>
          <DialogDescription>{t.projects.delete.description}</DialogDescription>
        </DialogHeader>
        <ErrorAlert title={t.projects.delete.failed} error={remove.error} />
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
