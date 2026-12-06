import { ErrorAlert, SettingsSection, Skeleton } from '@ismou-workspace/ui';
import { PreferencesForm } from '../features/settings/preferences-form';
import { useCapabilities } from '../features/settings/use-capabilities';
import { usePreferences } from '../features/settings/use-preferences';
import { useMessages } from '../translations';

/** The settings' first tab: the account's own preferences, how Artemis answers it. */
export function SettingsPage() {
  const t = useMessages().settings.preferences;
  const preferences = usePreferences();
  const memoryAvailable = useCapabilities().data?.memory ?? false;
  return (
    <SettingsSection title={t.title} description={t.description}>
      {preferences.isError ? (
        <ErrorAlert title={t.loadFailed} error={preferences.error} />
      ) : preferences.data ? (
        <PreferencesForm preferences={preferences.data} memoryAvailable={memoryAvailable} />
      ) : (
        <Skeleton className="h-48 w-full rounded-lg" />
      )}
    </SettingsSection>
  );
}
