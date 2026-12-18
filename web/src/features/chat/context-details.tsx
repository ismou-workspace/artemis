import type { ConversationCompaction } from '@ismou-workspace/artemis-contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import {
  Button,
  Caption,
  DescriptionItem,
  DescriptionList,
  Inline,
  Progress,
  Stack,
  Text,
} from '@ismou-workspace/ui';
import { ListBulletsIcon } from '@phosphor-icons/react';
import { useMemo } from 'react';
import { useMessages } from '../../translations';

/** The parts of a prompt, each with its tone in the bar and its dot in the legend. */
const PART_TONES = {
  turns: 'bg-primary',
  memory: 'bg-primary/40',
  overhead: 'bg-foreground/20',
} as const;

type Part = keyof typeof PART_TONES;

/** Numbers as the locale writes them: `58.4K` for a count, `12%` or `4.8%` for a share. */
export function useNumbers() {
  const locale = useLocale();
  return useMemo(() => {
    const compact = new Intl.NumberFormat(locale, {
      notation: 'compact',
      maximumFractionDigits: 1,
    });
    const full = new Intl.NumberFormat(locale);
    const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 });
    const precise = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 });
    return {
      count: (value: number) => compact.format(value),
      full: (value: number) => full.format(value),
      percent: (ratio: number) => percent.format(ratio),
      precise: (ratio: number) => precise.format(ratio),
    };
  }, [locale]);
}

export interface ContextDetailsProps {
  compaction: ConversationCompaction;
  /** The count the provider gave for the last answer's prompt, once there is one. */
  measuredTokens: number | null;
  /** Opens the list of the compacted spans, when there is one to open. */
  onShowCompactions?: () => void;
}

/**
 * How the conversation's prompt stands against its next compaction: its size in tokens, how far it
 * is from the trigger, what the prompt is made of, and what compaction has done so far.
 */
export function ContextDetails({
  compaction,
  measuredTokens,
  onShowCompactions,
}: ContextDetailsProps) {
  const t = useMessages().chat.context;
  const numbers = useNumbers();
  const { status, budget, spans } = compaction;
  const ratio = budget.tokens / budget.triggerTokens;
  const parts: { part: Part; tokens: number; label: string; detail?: string }[] = [
    {
      part: 'turns',
      tokens: budget.turnTokens,
      label: t.segments.turns,
      detail: t.turnCount(budget.turns),
    },
    {
      part: 'memory',
      tokens: budget.summaryTokens,
      label: t.segments.memory,
      detail: t.spanCount(budget.summariesShown),
    },
    { part: 'overhead', tokens: budget.overheadTokens, label: t.segments.overhead },
  ];

  let next = t.waitingForTurns;
  if (status === 'compacting') next = t.status.compacting;
  else if (budget.tokens < budget.triggerTokens)
    next = t.toGo(numbers.count(budget.triggerTokens - budget.tokens));
  else if (budget.compactable) next = t.compactsAtAnswerEnd;

  return (
    <Stack gap="lg">
      <Stack gap="xs">
        <Inline gap="sm" justify="between">
          <Caption>{t.label}</Caption>
          <Caption>
            {t.ofWindow(
              numbers.precise(budget.tokens / budget.windowTokens),
              numbers.count(budget.windowTokens),
            )}
          </Caption>
        </Inline>
        <Text strong className="text-3xl tabular-nums">
          {numbers.count(budget.tokens)}
        </Text>
        <Caption>{t.beforeCompaction(numbers.count(budget.triggerTokens))}</Caption>
      </Stack>

      <Stack gap="xs">
        <Inline gap="sm" justify="between">
          <Caption>{next}</Caption>
          <Caption className="tabular-nums">{numbers.percent(ratio)}</Caption>
        </Inline>
        <Progress
          value={status === 'compacting' ? null : Math.min(100, ratio * 100)}
          tone={status === 'paused' ? 'danger' : 'primary'}
        />
      </Stack>

      <Stack gap="sm">
        <div
          role="img"
          aria-label={parts
            .map(({ label, tokens }) => `${label}: ${numbers.count(tokens)}`)
            .join(', ')}
          className="flex h-2 gap-0.5 overflow-hidden rounded-full"
        >
          {parts.map(({ part, tokens }) => (
            <div
              key={part}
              className={`${PART_TONES[part]} h-full rounded-full`}
              style={{ width: `${(tokens / budget.tokens) * 100}%` }}
            />
          ))}
        </div>
        <Stack gap="xs">
          {parts.map(({ part, tokens, label, detail }) => (
            <Inline key={part} gap="sm" justify="between">
              <Inline gap="sm">
                <span aria-hidden="true" className={`size-2 rounded-full ${PART_TONES[part]}`} />
                <Caption>{detail ? `${label} · ${detail}` : label}</Caption>
              </Inline>
              <Caption className="tabular-nums">{numbers.count(tokens)}</Caption>
            </Inline>
          ))}
        </Stack>
      </Stack>

      <DescriptionList>
        <DescriptionItem label={t.rows.compactions}>
          {spans.length === 0 ? t.none : t.spanCount(spans.length)}
        </DescriptionItem>
        <DescriptionItem label={t.rows.compactedTurns}>
          {budget.compactedTurns === 0 ? t.none : t.turnCount(budget.compactedTurns)}
        </DescriptionItem>
        <DescriptionItem label={t.rows.status}>{t.status[status]}</DescriptionItem>
      </DescriptionList>

      {onShowCompactions && spans.length > 0 && (
        <Button variant="outline" size="sm" onClick={onShowCompactions}>
          <ListBulletsIcon />
          {t.showCompactions}
        </Button>
      )}

      <Stack gap="xs">
        <Caption>{t.estimated}</Caption>
        {measuredTokens !== null && <Caption>{t.measured(numbers.full(measuredTokens))}</Caption>}
      </Stack>
    </Stack>
  );
}
