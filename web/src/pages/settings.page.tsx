import { useAppSession } from '@ismou-workspace/app-react';
import {
  Button,
  Caption,
  ErrorAlert,
  PageHeader,
  Panel,
  SectionLabel,
  SettingsSection,
  Skeleton,
  Stack,
} from '@ismou-workspace/ui';
import { useState } from 'react';
import { ForgetMemoriesDialog } from '../features/settings/forget-memories-dialog';
import { MemoryList } from '../features/settings/memory-list';
import { PreferencesForm } from '../features/settings/preferences-form';
import { ServiceForm } from '../features/settings/service-form';
import { useCapabilities } from '../features/settings/use-capabilities';
import { usePreferences } from '../features/settings/use-preferences';
import { useServices } from '../features/settings/use-services';
import { useMessages } from '../translations';

const formSkeleton = <Skeleton className="h-48 w-full rounded-lg" />;

/** The account's own: how Artemis answers it. */
function PreferencesSection() {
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
        formSkeleton
      )}
    </SettingsSection>
  );
}

/** What Artemis remembers about the account, and forgetting it. */
function MemorySections() {
  const t = useMessages().settings;
  const [forgetting, setForgetting] = useState(false);
  return (
    <>
      <SettingsSection title={t.memory.title} description={t.memory.description}>
        <MemoryList />
      </SettingsSection>
      <SettingsSection
        tone="danger"
        title={t.forgetAll.sectionTitle}
        description={t.forgetAll.sectionDescription}
      >
        <Button variant="outline" className="self-start" onClick={() => setForgetting(true)}>
          {t.forgetAll.open}
        </Button>
        <ForgetMemoriesDialog open={forgetting} onOpenChange={setForgetting} />
      </SettingsSection>
    </>
  );
}

/** The outside services, for administrators of the platform's apps. */
function ServicesSections() {
  const t = useMessages().settings.services;
  const services = useServices();
  if (services.isError) return <ErrorAlert title={t.loadFailed} error={services.error} />;
  if (!services.data) return formSkeleton;
  return services.data.map((setting) => (
    // Saved: the fields start again from what the server says.
    <ServiceForm key={`${setting.service}:${setting.updatedAt ?? 'none'}`} setting={setting} />
  ));
}

/**
 * Artemis's settings: the account's preferences and memory; for administrators of the
 * platform's apps, the outside services Artemis reaches.
 */
export function SettingsPage() {
  const t = useMessages().settings;
  const { administrator } = useAppSession();
  const memory = useCapabilities().data?.memory ?? false;

  return (
    <Panel scroll className="flex-1">
      <Stack gap="xl" className="max-w-3xl px-(--frame-gutter) pt-8 pb-16">
        <PageHeader title={t.title} description={t.description} />
        <PreferencesSection />
        {memory && <MemorySections />}
        {administrator && (
          <Stack gap="lg">
            <Stack gap="xs">
              <SectionLabel>{t.services.title}</SectionLabel>
              <Caption>{t.services.description}</Caption>
            </Stack>
            <ServicesSections />
          </Stack>
        )}
      </Stack>
    </Panel>
  );
}
