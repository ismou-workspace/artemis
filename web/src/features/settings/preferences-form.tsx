import {
  type Effort,
  MAX_INSTRUCTIONS_LENGTH,
  type Preferences,
} from '@ismou-workspace/artemis-contracts';
import {
  Button,
  CheckboxField,
  ErrorAlert,
  FormField,
  Inline,
  Stack,
  Textarea,
  toast,
} from '@ismou-workspace/ui';
import { type FormEvent, useState } from 'react';
import { useMessages } from '../../translations';
import { EffortSelect } from '../chat/effort-select';
import { useSavePreferences } from './use-preferences';

export interface PreferencesFormProps {
  preferences: Preferences;
  /** Memory is set up: the account may let Artemis remember. */
  memoryAvailable: boolean;
}

/** How the account likes Artemis: what it should know, whether it remembers, how much Claude thinks. */
export function PreferencesForm({ preferences, memoryAvailable }: PreferencesFormProps) {
  const t = useMessages();
  const messages = t.settings.preferences;
  const save = useSavePreferences();
  const [instructions, setInstructions] = useState(preferences.instructions);
  const [memory, setMemory] = useState(preferences.memory);
  const [effort, setEffort] = useState<Effort>(preferences.effort);
  const tooLong = instructions.trim().length > MAX_INSTRUCTIONS_LENGTH;

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate(
      { instructions: instructions.trim(), memory, effort },
      { onSuccess: () => toast.success(messages.saved) },
    );
  }

  return (
    <form onSubmit={submit} className="contents">
      <Stack gap="md">
        <FormField
          label={messages.instructions}
          htmlFor="preferences-instructions"
          hint={messages.instructionsHint}
          error={tooLong ? messages.instructionsTooLong(MAX_INSTRUCTIONS_LENGTH) : undefined}
        >
          <Textarea
            id="preferences-instructions"
            rows={5}
            value={instructions}
            aria-invalid={tooLong || undefined}
            placeholder={messages.instructionsPlaceholder}
            onChange={(event) => setInstructions(event.target.value)}
          />
        </FormField>
        <FormField label={messages.effort} htmlFor="preferences-effort" hint={messages.effortHint}>
          <EffortSelect
            id="preferences-effort"
            effort={effort}
            onEffortChange={setEffort}
            className="self-start"
          />
        </FormField>
        <CheckboxField
          id="preferences-memory"
          label={messages.memory}
          description={memoryAvailable ? messages.memoryHint : messages.memoryUnavailable}
          checked={memory}
          disabled={!memoryAvailable}
          onCheckedChange={(checked) => setMemory(checked === true)}
        />
        <ErrorAlert title={messages.saveFailed} error={save.error} />
        <Inline justify="end">
          <Button type="submit" loading={save.isPending} disabled={tooLong}>
            {t.common.save}
          </Button>
        </Inline>
      </Stack>
    </form>
  );
}
