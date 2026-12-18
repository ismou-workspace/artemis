import type { CompactionGroup } from '@ismou-workspace/artemis-contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import {
  Button,
  Caption,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  SectionLabel,
  SegmentedControl,
  Stack,
  Text,
} from '@ismou-workspace/ui';
import { useState } from 'react';
import { useMessages } from '../../translations';
import { CompactionBody } from './compaction-separator';

/** The views of one span: all of it, its short summary, or its detailed one. */
type View = 'compaction' | 'small' | 'detailed';

export interface CompactionsDialogProps {
  /** The conversation's compacted spans, oldest first. */
  spans: readonly CompactionGroup[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Developer mode: every compacted span of the conversation, in order. One is chosen at a time and
 * shown whole, or as its short or its detailed summary. The latest span is the one shown first.
 */
export function CompactionsDialog({ spans, open, onOpenChange }: CompactionsDialogProps) {
  const t = useMessages().chat.compactions;
  const tCompaction = useMessages().chat.compaction;
  const locale = useLocale();
  const [chosen, setChosen] = useState<string | undefined>(undefined);
  const [view, setView] = useState<View>('compaction');

  // The chosen span is kept while it exists; otherwise the latest one is shown.
  const current = spans.find((span) => span.id === chosen) ?? spans.at(-1);
  const created = (group: CompactionGroup) =>
    new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
      new Date(group.createdAt),
    );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t.title}</DialogTitle>
        </DialogHeader>
        {!current ? (
          <Caption>{t.none}</Caption>
        ) : (
          <Stack gap="md">
            <Stack gap="xs" role="group" aria-label={t.listLabel}>
              {spans.map((span) => (
                <Button
                  key={span.id}
                  variant="ghost"
                  size="sm"
                  aria-pressed={span.id === current.id}
                  onClick={() => setChosen(span.id)}
                  className="h-auto justify-start py-2 text-left"
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span>{tCompaction.separator(span.firstTurn, span.lastTurn)}</span>
                    {/* A span, not a Caption: a paragraph is not allowed inside a button. */}
                    <span className="text-muted-foreground text-xs leading-5">{`${span.id} · ${created(span)}`}</span>
                  </span>
                </Button>
              ))}
            </Stack>
            <SegmentedControl<View>
              label={t.viewLabel}
              value={view}
              onValueChange={setView}
              options={[
                { value: 'compaction', label: t.views.compaction },
                { value: 'small', label: t.views.small },
                { value: 'detailed', label: t.views.detailed },
              ]}
            />
            {view === 'compaction' && <CompactionBody group={current} />}
            {view === 'small' && (
              <Stack gap="xs">
                <SectionLabel>{tCompaction.small}</SectionLabel>
                <Text>{current.small}</Text>
              </Stack>
            )}
            {view === 'detailed' && (
              <Stack gap="xs">
                <SectionLabel>{tCompaction.detailed}</SectionLabel>
                <div className="max-h-96 overflow-y-auto whitespace-pre-wrap text-sm">
                  {current.detailed}
                </div>
              </Stack>
            )}
          </Stack>
        )}
      </DialogContent>
    </Dialog>
  );
}
