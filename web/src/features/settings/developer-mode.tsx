import { useAppSession } from '@ismou-workspace/app-react';
import { usePreferences, useSavePreferences } from '@ismou-workspace/artemis-contracts/client';
import { ErrorAlert, SettingsSection, Skeleton, SwitchField } from '@ismou-workspace/ui';
import { useMessages } from '../../translations';

/**
 * Whether this account sees developer mode: an administrator of the platform's apps who turned it
 * on. Anyone else never sees the compacted spans.
 */
export function useDeveloperMode(): boolean {
  const { administrator } = useAppSession();
  const preferences = usePreferences();
  return administrator && preferences.data?.developerMode === true;
}

/**
 * Developer mode, in the administration tab: the account's own setting (the other accounts keep
 * theirs), saved at once with the rest of its preferences.
 */
export function DeveloperModeSection() {
  const t = useMessages().settings.developer;
  const preferences = usePreferences();
  const save = useSavePreferences();
  const current = preferences.data;

  return (
    <SettingsSection title={t.title} description={t.description}>
      {preferences.isError && <ErrorAlert title={t.loadFailed} error={preferences.error} />}
      {!current && !preferences.isError && <Skeleton className="h-12 w-full rounded-lg" />}
      {current && (
        <SwitchField
          id="developer-mode"
          label={t.label}
          description={t.hint}
          checked={current.developerMode}
          disabled={save.isPending}
          onCheckedChange={(developerMode) =>
            // The whole of the preferences is sent: only this one changes.
            save.mutate({
              instructions: current.instructions,
              memory: current.memory,
              developerMode,
            })
          }
        />
      )}
      <ErrorAlert title={t.saveFailed} error={save.error} />
    </SettingsSection>
  );
}
