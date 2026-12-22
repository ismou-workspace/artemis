import { useRawMessage } from '@ismou-workspace/artemis-contracts/client';
import {
  CopyableCodeBlock,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  ErrorAlert,
  Skeleton,
} from '@ismou-workspace/ui';
import { useMessages } from '../../translations';

export interface RawMessageDialogProps {
  conversationId: string;
  /** The message, or the steer, by its id. */
  messageId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** A person's message as the model is given it, tags and all ("See raw message", developer mode). */
export function RawMessageDialog({
  conversationId,
  messageId,
  open,
  onOpenChange,
}: RawMessageDialogProps) {
  const t = useMessages().chat;
  const raw = useRawMessage(conversationId, messageId, open);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t.rawTitle}</DialogTitle>
        </DialogHeader>
        {raw.error ? (
          <ErrorAlert title={t.rawFailed} error={raw.error} />
        ) : raw.data ? (
          <CopyableCodeBlock wrap value={raw.data.content} className="min-w-0" />
        ) : (
          <Skeleton className="h-48 w-full rounded-lg" />
        )}
      </DialogContent>
    </Dialog>
  );
}
