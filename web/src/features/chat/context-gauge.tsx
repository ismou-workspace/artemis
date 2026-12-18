import type { ConversationCompaction } from '@ismou-workspace/artemis-contracts';
import { Popover, PopoverContent, PopoverTrigger, ProgressRing } from '@ismou-workspace/ui';
import { GaugeIcon } from '@phosphor-icons/react';
import { type PointerEvent, useEffect, useRef, useState } from 'react';
import { useMessages } from '../../translations';
import { CompactionsDialog } from './compactions-dialog';
import { ContextDetails, useNumbers } from './context-details';

/** How long the pointer may be away before the details close: the way to them stays open. */
const CLOSE_DELAY_MS = 150;

export interface ContextGaugeProps {
  /** The conversation's compaction; nothing is drawn until it is read. */
  compaction: ConversationCompaction | undefined;
  /** The count the provider gave for the last answer's prompt, once there is one. */
  measuredTokens: number | null;
}

/**
 * Developer mode's mark beside the composer: a ring for how far the conversation's prompt is from
 * its next compaction. Hovered (with a mouse) or clicked, it opens the details of the context.
 */
export function ContextGauge({ compaction, measuredTokens }: ContextGaugeProps) {
  const t = useMessages().chat.context;
  const numbers = useNumbers();
  const [open, setOpen] = useState(false);
  // The list of the compacted spans is a dialog of its own: it outlives the details closing.
  const [listing, setListing] = useState(false);
  const closing = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(closing.current), []);

  if (!compaction) return null;
  const { budget, status } = compaction;
  const percent = Math.min(100, (budget.tokens / budget.triggerTokens) * 100);
  const label = t.ringLabel(numbers.percent(budget.tokens / budget.triggerTokens));

  const openNow = () => {
    window.clearTimeout(closing.current);
    setOpen(true);
  };
  const closeNow = () => {
    window.clearTimeout(closing.current);
    setOpen(false);
  };
  const closeSoon = () => {
    window.clearTimeout(closing.current);
    closing.current = window.setTimeout(() => setOpen(false), CLOSE_DELAY_MS);
  };
  // A touch has no hover: its tap is a click, which opens the details. Only a mouse hovers.
  const onMouse = (action: () => void) => (event: PointerEvent) => {
    if (event.pointerType !== 'touch') action();
  };

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={label}
            onPointerEnter={onMouse(openNow)}
            onPointerLeave={onMouse(closeSoon)}
            // A click opens the details and keeps them open: the mark's own toggle would close them.
            onClick={(event) => {
              event.preventDefault();
              openNow();
            }}
            className="focus-ring flex size-7 shrink-0 items-center justify-center rounded-full outline-none transition-colors hover:bg-muted"
          >
            <span aria-hidden="true" className="flex">
              <ProgressRing
                value={percent}
                label={label}
                tone={status === 'paused' ? 'danger' : 'primary'}
              >
                <GaugeIcon />
              </ProgressRing>
            </span>
          </button>
        </PopoverTrigger>
        <PopoverContent
          side="top"
          align="end"
          className="w-80 p-4"
          // The details open over the composer, which keeps the focus: typing goes on.
          onOpenAutoFocus={(event) => event.preventDefault()}
          onPointerEnter={onMouse(openNow)}
          onPointerLeave={onMouse(closeSoon)}
        >
          <ContextDetails
            compaction={compaction}
            measuredTokens={measuredTokens}
            onShowCompactions={() => {
              closeNow();
              setListing(true);
            }}
          />
        </PopoverContent>
      </Popover>
      <CompactionsDialog spans={compaction.spans} open={listing} onOpenChange={setListing} />
    </>
  );
}
