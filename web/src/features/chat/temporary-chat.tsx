import {
  KEEP_ALIVE_INTERVAL_MS,
  TEMPORARY_MODES,
  type TemporaryMode,
} from '@ismou-workspace/artemis-contracts';
import {
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  Inline,
  InlineNote,
  SelectButton,
  SelectOptions,
  SelectValue,
  Stack,
  Text,
} from '@ismou-workspace/ui';
import { ClockCountdownIcon } from '@phosphor-icons/react';
import { useEffect, useState } from 'react';
import { keepConversationAlive } from '../../api/conversations.api';
import { useMessages } from '../../translations';

export interface TemporaryChatControlsProps {
  /** How the new conversation is temporary; none for one kept. */
  mode: TemporaryMode | undefined;
  onModeChange: (mode: TemporaryMode | undefined) => void;
}

/**
 * In the new conversation's top-right corner: the switch making it temporary, and once on, beside
 * it, whether Artemis still knows the person. Switching it off then on again keeps the last choice.
 */
export function TemporaryChatControls({ mode, onModeChange }: TemporaryChatControlsProps) {
  const t = useMessages().chat.temporary;
  const [lastMode, setLastMode] = useState<TemporaryMode>(mode ?? 'personalized');
  const options = TEMPORARY_MODES.map((value) => ({
    value,
    label: t.modes[value],
    hint: t.hints[value],
  }));
  const chosen = options.find((option) => option.value === mode);
  const choose = (next: TemporaryMode) => {
    setLastMode(next);
    onModeChange(next);
  };
  return (
    <>
      {chosen && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SelectButton>
              <SelectValue option={chosen} />
            </SelectButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <SelectOptions
              value={chosen.value}
              options={options}
              onValueChange={(value) => {
                const next = TEMPORARY_MODES.find((candidate) => candidate === value);
                if (next) choose(next);
              }}
            />
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <Button
        variant="ghost"
        size="icon"
        aria-label={t.title}
        title={t.title}
        aria-pressed={mode !== undefined}
        onClick={() => onModeChange(mode ? undefined : lastMode)}
      >
        <ClockCountdownIcon />
      </Button>
    </>
  );
}

/** Under the mascot of a new temporary conversation: what becomes of it. */
export function TemporaryChatIntro({ mode }: { mode: TemporaryMode }) {
  const t = useMessages().chat.temporary;
  return (
    <Stack gap="xs" className="items-center text-center">
      <Inline gap="sm">
        <Text strong icon={<ClockCountdownIcon />} asChild>
          <h1>{t.title}</h1>
        </Text>
        {mode === 'unpersonalized' && <Badge variant="subtle">{t.notPersonalized}</Badge>}
      </Inline>
      <Text muted>{mode === 'unpersonalized' ? `${t.notice} ${t.anonymous}` : t.notice}</Text>
    </Stack>
  );
}

/** Under the composer of a temporary conversation: that it won't stay. */
export function TemporaryChatNote({ mode }: { mode: TemporaryMode }) {
  const t = useMessages().chat.temporary;
  return (
    <InlineNote icon={<ClockCountdownIcon />}>
      {mode === 'unpersonalized' ? `${t.notice} ${t.anonymous}` : t.notice}
    </InlineNote>
  );
}

/**
 * Keeps a temporary conversation while its page is open: Artemis deletes one an hour after the
 * last page showing it said so. Silent when it fails: the next beat tries again.
 */
export function useKeepAlive(conversationId: string | undefined, temporary: boolean) {
  useEffect(() => {
    if (!conversationId || !temporary) return;
    const beat = () => {
      keepConversationAlive(conversationId).catch(() => undefined);
    };
    beat();
    const timer = setInterval(beat, KEEP_ALIVE_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [conversationId, temporary]);
}
