import {
  KEEP_ALIVE_INTERVAL_MS,
  TEMPORARY_MODES,
  type TemporaryMode,
} from '@ismou-workspace/artemis-contracts';
import {
  Badge,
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
import { useEffect } from 'react';
import { keepConversationAlive } from '../../api/conversations.api';
import { useMessages } from '../../translations';

const OFF = 'off';

export interface TemporaryChatSelectProps {
  /** How the new conversation is temporary; none for one kept. */
  mode: TemporaryMode | undefined;
  onModeChange: (mode: TemporaryMode | undefined) => void;
}

/** Makes the new conversation temporary, personalized or not, or kept (`off`). */
export function TemporaryChatSelect({ mode, onModeChange }: TemporaryChatSelectProps) {
  const t = useMessages().chat.temporary;
  const options = TEMPORARY_MODES.map((value) => ({
    value,
    label: t.modes[value],
    hint: t.hints[value],
    icon: <ClockCountdownIcon />,
  }));
  const chosen = options.find((option) => option.value === mode);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SelectButton label={t.title} active={chosen !== undefined} className="self-center">
          {chosen && <SelectValue option={chosen} />}
        </SelectButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center">
        <SelectOptions
          value={mode ?? OFF}
          options={options}
          emptyOption={{ value: OFF, label: t.modes.off }}
          onValueChange={(value) =>
            onModeChange(TEMPORARY_MODES.find((candidate) => candidate === value))
          }
        />
      </DropdownMenuContent>
    </DropdownMenu>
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
