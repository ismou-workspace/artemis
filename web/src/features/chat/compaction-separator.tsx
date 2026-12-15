import type { CompactionGroup } from '@ismou-workspace/artemis-contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import {
  Caption,
  ContextMenu,
  type ContextMenuAction,
  DescriptionItem,
  DescriptionList,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Inline,
  SectionLabel,
  Separator,
  Stack,
  Text,
} from '@ismou-workspace/ui';
import { InfoIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { useMessages } from '../../translations';

export interface CompactionDetailsDialogProps {
  group: CompactionGroup;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** A compacted span in full: what its summaries say, and each tool call its turns made. */
function CompactionDetailsDialog({ group, open, onOpenChange }: CompactionDetailsDialogProps) {
  const t = useMessages().chat.compaction;
  const locale = useLocale();
  const created = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(group.createdAt));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t.detailsTitle}</DialogTitle>
        </DialogHeader>
        <Stack gap="md">
          <DescriptionList>
            <DescriptionItem label={t.id}>{group.id}</DescriptionItem>
            <DescriptionItem
              label={t.turns}
            >{`${group.firstTurn} – ${group.lastTurn}`}</DescriptionItem>
            <DescriptionItem label={t.model}>{group.model}</DescriptionItem>
            <DescriptionItem label={t.tokens}>
              {t.tokenCount(group.inputTokens, group.outputTokens)}
            </DescriptionItem>
            <DescriptionItem label={t.createdAt}>
              <time dateTime={group.createdAt}>{created}</time>
            </DescriptionItem>
            <DescriptionItem label={t.keywords}>{group.keywords.join(', ')}</DescriptionItem>
          </DescriptionList>
          <Stack gap="xs">
            <SectionLabel>{t.small}</SectionLabel>
            <Text>{group.small}</Text>
          </Stack>
          <Stack gap="xs">
            <SectionLabel>{t.detailed}</SectionLabel>
            <div className="max-h-96 overflow-y-auto whitespace-pre-wrap text-sm">
              {group.detailed}
            </div>
          </Stack>
          <Stack gap="xs">
            <SectionLabel>{t.ledger}</SectionLabel>
            {group.ledger.length === 0 ? (
              <Caption>{t.noLedger}</Caption>
            ) : (
              <DescriptionList>
                {group.ledger.map((entry, index) => (
                  <DescriptionItem
                    // The ledger is kept in order and never changes: its position is its key.
                    key={`${entry.turn}-${index}`}
                    label={`${entry.turn} · ${entry.tool}`}
                  >
                    {`${entry.input} → ${entry.outcome}`}
                  </DescriptionItem>
                ))}
              </DescriptionList>
            )}
          </Stack>
        </Stack>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The line between two compacted spans, in developer mode: the turns the span covers, and a
 * right-click menu with its details.
 */
export function CompactionSeparator({ group }: { group: CompactionGroup }) {
  const t = useMessages().chat.compaction;
  const [open, setOpen] = useState(false);
  const actions: ContextMenuAction[] = [
    {
      id: 'details',
      label: t.details,
      icon: <InfoIcon />,
      onSelect: () => setOpen(true),
    },
  ];

  return (
    <>
      <ContextMenu label={t.actions} actions={actions}>
        <Inline
          gap="sm"
          data-slot="compaction-separator"
          tabIndex={0}
          className="outline-none focus-ring"
        >
          <Separator className="flex-1" />
          <Caption>{t.separator(group.firstTurn, group.lastTurn)}</Caption>
          <Separator className="flex-1" />
        </Inline>
      </ContextMenu>
      <CompactionDetailsDialog group={group} open={open} onOpenChange={setOpen} />
    </>
  );
}
